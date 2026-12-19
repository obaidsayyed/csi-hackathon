"""Bounded Python source analysis worker. Reads a single JSON request on stdin.

Run in an isolated interpreter so parsing a malformed AST cannot take down
the API. Project files are data. Nothing here imports a project module.
"""

import ast
import base64
import json
import sys
import warnings
from collections import defaultdict
from dataclasses import dataclass
from pathlib import PurePosixPath

import networkx as nx

FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
ROUTES = {"route", "get", "post", "put", "delete", "patch", "options", "head"}
WEB = {"flask.Flask", "flask.Blueprint", "fastapi.FastAPI", "fastapi.APIRouter"}
REFLECTION = {
    "getattr", "setattr", "eval", "exec", "globals", "locals", "vars", "__import__",
    "importlib.import_module", "builtins.getattr", "builtins.__import__",
}
MAX_NODES = 200_000
MAX_STEPS = 160_000
MAX_CALLS = 5000
MAX_DEPTH = 16


class Budget(Exception):
    pass


@dataclass(frozen=True)
class Value:
    # Symbols are assigned only by known imports and local definitions.
    symbol: str = ""
    origin: dict | None = None


EMPTY = Value()


def combine(values):
    """A possible origin, never an inference that other inputs are trusted."""
    return Value(origin=next((v.origin for v in values if v.origin), None))


def module_name(path):
    parts = list(PurePosixPath(path).with_suffix("").parts)
    if parts[:1] == ["src"] and len(parts) > 1:
        parts = parts[1:]
    if parts[-1] == "__init__" and len(parts) > 1:
        parts.pop()
    return ".".join(parts)


def main_guard(node):
    if not isinstance(node, ast.If) or not isinstance(node.test, ast.Compare):
        return False
    t = node.test
    if len(t.ops) != 1 or not isinstance(t.ops[0], ast.Eq):
        return False
    a, b = t.left, t.comparators[0]
    if isinstance(b, ast.Name):
        a, b = b, a
    return (isinstance(a, ast.Name) and a.id == "__name__"
            and isinstance(b, ast.Constant) and b.value == "__main__")


def arguments(fn):
    return fn.args.posonlyargs + fn.args.args + fn.args.kwonlyargs


def stores(target):
    if isinstance(target, ast.Name):
        yield target.id
    if isinstance(target, (ast.Tuple, ast.List)):
        for item in target.elts:
            yield from stores(item)


def input_value(kind, file, line):
    return Value(origin={"kind": kind, "file": file, "line": line})


class Scope:
    def __init__(self, targets, rules):
        self.targets = set(targets)
        self.target_roots = {x.split(".")[0] for x in targets}
        self.rules = rules
        self.files = {}
        self.trees = {}
        self.functions = {}
        self.globals = {}
        self.issues = {}
        self.uncertain = set()
        self.mutated = set()
        self.generators = set()
        self.entries = []
        self.graph = nx.DiGraph()
        self.graph.add_node(0)
        self.hits = {}
        self.counts = defaultdict(int)
        self.steps = self.nodes = self.parsed = self.skipped = 0
        self.local_roots = set()
        self.stack = []

    def issue(self, code, file, line=None):
        self.issues.setdefault(code, {"code": code, "file": file, "line": line})

    def tick(self):
        self.steps += 1
        if self.steps > MAX_STEPS:
            raise Budget

    def parse(self, file, relative, raw):
        path = PurePosixPath(relative)
        if ({"test", "tests", "testing"} & set(path.parts[:-1])
                or path.name in {"setup.py", "conftest.py"}
                or path.name.startswith("test_") or path.name.endswith("_test.py")):
            self.skipped += 1
            return
        module = module_name(relative)
        self.local_roots.add(module.split(".")[0])
        if len(module) > 240 or module in self.trees:
            self.issue("ambiguous_module", file)
            return
        try:
            # Decode directly. Do not load codecs requested by project comments.
            text = base64.b64decode(raw).decode("utf-8-sig")
            tree = ast.parse(text)
        except (UnicodeError, SyntaxError, RecursionError, ValueError, OverflowError) as e:
            self.issue("unparsed_source", file, getattr(e, "lineno", None))
            return
        for node in ast.walk(tree):
            self.nodes += 1
            if self.nodes > MAX_NODES:
                raise Budget
            if isinstance(node, ast.Name) and len(node.id) > 240:
                raise Budget
        self.parsed += 1
        self.trees[module] = tree
        self.files[module] = file

    def bind_imports(self, node, mod, env):
        base = ""
        file = self.files[mod]
        if isinstance(node, ast.ImportFrom):
            base = node.module or ""
            if node.level:
                pkg = mod.split(".")
                if not file.endswith("/__init__.py") and file != "__init__.py":
                    pkg.pop()
                if len(pkg) < node.level:
                    self.issue("unresolved_relative_import", file, node.lineno)
                    return
                pkg = pkg[:len(pkg) - node.level + 1]
                base = ".".join(pkg + ([base] if base else []))
        for alias in node.names:
            if alias.name == "*":
                self.issue("wildcard_import", file, node.lineno)
                continue
            name = alias.asname or alias.name.split(".")[0]
            symbol = (base + "." + alias.name if base
                      else alias.name if alias.asname else name)
            root = symbol.split(".")[0]
            if root in self.local_roots and root in self.target_roots:
                self.uncertain.add(root)
            env[name] = Value(symbol)

    def resolve(self, node, env):
        if isinstance(node, ast.Name):
            return env.get(node.id, EMPTY).symbol
        if isinstance(node, ast.Attribute):
            base = self.resolve(node.value, env)
            if base:
                return base + "." + node.attr
        return ""

    def index(self):
        for mod, tree in self.trees.items():
            env = self.globals[mod] = {x: Value(x) for x in BUILTINS}
            file = self.files[mod]
            for node in tree.body:
                if isinstance(node, (ast.Import, ast.ImportFrom)):
                    self.bind_imports(node, mod, env)
                elif isinstance(node, FUNCTIONS):
                    symbol = mod + "." + node.name
                    if symbol in self.functions:
                        self.issue("redefined_function", file, node.lineno)
                        env[node.name] = EMPTY
                        continue
                    env[node.name] = Value(symbol)
                    self.functions[symbol] = (mod, node)
                    if any(isinstance(n, (ast.Yield, ast.YieldFrom)) for n in ast.walk(node)):
                        self.generators.add(symbol)
                    for dec in node.decorator_list:
                        if (isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute)
                                and dec.func.attr in ROUTES
                                and self.resolve(dec.func.value, env) == "@web"):
                            self.entries.append((mod, node, "route"))
                            break
                elif isinstance(node, ast.ClassDef):
                    env[node.name] = EMPTY
                elif isinstance(node, (ast.Assign, ast.AnnAssign)):
                    value = node.value
                    alias = self.resolve(value, env)
                    if isinstance(value, ast.Call) and self.resolve(value.func, env) in WEB:
                        alias = "@web"
                    for target in getattr(node, "targets", None) or [node.target]:
                        for name in stores(target):
                            env[name] = Value(alias)
            guard = any(main_guard(n) for n in tree.body)
            classic = mod.split(".")[-1] in {"main", "app", "__main__", "manage", "cli"}
            top_calls = any(
                isinstance(n, ast.Call) for item in tree.body
                if not isinstance(item, (*FUNCTIONS, ast.ClassDef))
                for n in ast.walk(item)
            )
            if guard or (top_calls and (classic or len(self.trees) == 1)):
                self.entries.append((mod, None, "script" if guard else "module"))

    def link(self, parent, **step):
        ident = len(self.graph)
        if ident > MAX_CALLS:
            raise Budget
        self.graph.add_edge(parent, ident, **step)
        return ident

    def record(self, parent, file, node, symbol, args, kwargs):
        if None in kwargs or any(isinstance(x, ast.Starred) for x in node.args):
            self.issue("argument_unpacking", file, node.lineno)
            return
        if symbol == "yaml.load":
            loader = args[1] if len(args) > 1 else kwargs.get("Loader", EMPTY)
            if loader.symbol != "yaml.FullLoader":
                if loader.symbol not in {"yaml.SafeLoader", "yaml.CSafeLoader", "yaml.BaseLoader"}:
                    self.uncertain.add("yaml")
                return
        # Track only the relevant argument, not unrelated options.
        if symbol == "werkzeug.security.safe_join":
            if not args and "directory" not in kwargs:
                self.issue("argument_binding", file, node.lineno)
                return
            data = combine(args[1:])
        else:
            key = {"idna": "s", "yaml": "stream", "django": "value"}[symbol.split(".")[0]]
            if symbol.endswith(".urlize"):
                key = "text"
            if not args and key not in kwargs:
                self.issue("argument_binding", file, node.lineno)
                return
            data = args[0] if args else kwargs[key]
        self.counts[symbol] += 1
        if symbol in self.hits and (self.hits[symbol]["input_origin"] or not data.origin):
            return
        end = self.link(parent, kind="affected_call", file=file, line=node.lineno, symbol=symbol)
        path = nx.shortest_path(self.graph, 0, end)
        self.hits[symbol] = {
            "call_path": [self.graph.edges[a, b] for a, b in zip(path, path[1:])],
            "input_origin": data.origin,
        }

    def invoke(self, mod, env, parent, node, *, awaited=False):
        file = self.files[mod]
        symbol = self.resolve(node.func, env)
        receiver = EMPTY
        if not symbol:
            receiver = self.expression(mod, env, parent, node.func)
        args = [self.expression(mod, env, parent, x) for x in node.args]
        kwargs = {kw.arg: self.expression(mod, env, parent, kw.value) for kw in node.keywords}
        if symbol in {"setattr", "builtins.setattr"} and args:
            self.mutated.add(args[0].symbol.split(".")[0])
        if not symbol or symbol in REFLECTION:
            if isinstance(node.func, ast.Attribute) and node.func.attr in {
                "strip", "lower", "upper", "casefold", "rstrip", "lstrip", "read", "decode",
            }:
                return Value(origin=receiver.origin)
            self.issue("dynamic_call", file, node.lineno)
            return EMPTY
        root = symbol.split(".")[0]
        if symbol in self.rules and root not in self.local_roots:
            return input_value(self.rules[symbol], file, node.lineno)
        if symbol in self.targets and root not in self.local_roots:
            if root in self.mutated:
                self.uncertain.add(root)
                return EMPTY
            self.record(parent, file, node, symbol, args, kwargs)
            return EMPTY
        if symbol in self.functions:
            target_mod, fn = self.functions[symbol]
            if symbol in self.generators or (isinstance(fn, ast.AsyncFunctionDef) and not awaited):
                self.issue("deferred_call", file, node.lineno)
                return EMPTY
            if symbol in self.stack or len(self.stack) >= MAX_DEPTH:
                self.issue("recursion_or_depth", file, node.lineno)
                return EMPTY
            if None in kwargs or any(isinstance(a, ast.Starred) for a in node.args):
                self.issue("argument_unpacking", file, node.lineno)
                return EMPTY
            if fn.decorator_list and not any(e[1] is fn for e in self.entries):
                self.issue("custom_decorator", file, node.lineno)
                return EMPTY
            scope = self.globals[target_mod].copy()
            pos = fn.args.posonlyargs + fn.args.args
            positional = {p.arg for p in pos[:len(args)]}
            keywords = {p.arg for p in fn.args.args + fn.args.kwonlyargs}
            required = {p.arg for p in pos[:len(pos) - len(fn.args.defaults)]}
            required.update(p.arg for p, d in zip(fn.args.kwonlyargs, fn.args.kw_defaults) if d is None)
            if (required - positional - kwargs.keys() or positional & kwargs.keys()
                    or (not fn.args.vararg and len(args) > len(pos))
                    or (not fn.args.kwarg and kwargs.keys() - keywords)):
                self.issue("argument_binding", file, node.lineno)
                return EMPTY
            for extra in (fn.args.vararg, fn.args.kwarg):
                if extra:
                    scope[extra.arg] = EMPTY
            for i, p in enumerate(arguments(fn)):
                scope[p.arg] = args[i] if i < min(len(pos), len(args)) else kwargs.get(p.arg, EMPTY)
            child = self.link(parent, kind="local_call", file=file, line=node.lineno,
                              symbol=symbol, defined_in=self.files[target_mod], definition_line=fn.lineno)
            self.stack.append(symbol)
            try:
                value, _ = self.block(target_mod, scope, child, fn.body)
                return value
            finally:
                self.stack.pop()
        if symbol in {"yaml.full_load_all", "yaml.load_all"}:
            self.uncertain.add("yaml")
        if symbol in {"werkzeug.utils.send_from_directory", "flask.send_from_directory"}:
            self.uncertain.add("werkzeug")
        if root in self.local_roots:
            self.issue("unresolved_local_call", file, node.lineno)
        if any(x.symbol in self.targets for x in [*args, *kwargs.values()]):
            self.issue("callback_not_resolved", file, node.lineno)
        return EMPTY

    def expression(self, mod, env, parent, node):
        if node is None:
            return EMPTY
        self.tick()
        if isinstance(node, ast.Call):
            return self.invoke(mod, env, parent, node)
        if isinstance(node, (ast.Name, ast.Attribute)):
            symbol = self.resolve(node, env)
            if symbol == "sys.argv" or symbol in {
                "flask.request.args", "flask.request.data", "flask.request.form",
                "flask.request.json", "flask.request.files", "flask.request.values",
            }:
                return input_value(symbol, self.files[mod], node.lineno)
            if isinstance(node, ast.Name):
                return env.get(node.id, EMPTY)
            base = self.expression(mod, env, parent, node.value)
            return Value(symbol, base.origin)
        if isinstance(node, ast.Subscript):
            value = self.expression(mod, env, parent, node.value)
            self.expression(mod, env, parent, node.slice)
            return Value(origin=value.origin)
        if isinstance(node, ast.NamedExpr):
            v = self.expression(mod, env, parent, node.value)
            env[node.target.id] = v
            return v
        if isinstance(node, (ast.Lambda, ast.GeneratorExp, ast.ListComp, ast.DictComp, ast.SetComp)):
            self.issue("deferred_or_comprehension", self.files[mod], node.lineno)
            return EMPTY
        if isinstance(node, ast.Await):
            if isinstance(node.value, ast.Call):
                return self.invoke(mod, env, parent, node.value, awaited=True)
            return self.expression(mod, env, parent, node.value)
        if isinstance(node, ast.BoolOp):
            options = []
            for part in node.values:
                options.append(self.expression(mod, env, parent, part))
                if isinstance(part, ast.Constant) and bool(part.value) == isinstance(node.op, ast.Or):
                    break
            return combine(options)
        if isinstance(node, ast.IfExp):
            self.expression(mod, env, parent, node.test)
            if isinstance(node.test, ast.Constant):
                return self.expression(mod, env, parent, node.body if node.test.value else node.orelse)
            return combine([self.expression(mod, env, parent, part) for part in (node.body, node.orelse)])
        values = [
            self.expression(mod, env, parent, child)
            for child in ast.iter_child_nodes(node) if isinstance(child, ast.expr)
        ]
        return combine(values) if isinstance(node, (ast.BinOp, ast.JoinedStr, ast.FormattedValue)) else EMPTY

    def block(self, mod, env, parent, body, *, module=False):
        returned = EMPTY
        file = self.files[mod]
        for node in body:
            self.tick()
            if isinstance(node, (ast.Import, ast.ImportFrom)):
                self.bind_imports(node, mod, env)
            elif isinstance(node, FUNCTIONS):
                if module and self.functions.get(mod + "." + node.name, (None, None))[1] is node:
                    env[node.name] = Value(mod + "." + node.name)
                else:
                    env[node.name] = EMPTY
                    self.issue("nested_definition", file, node.lineno)
            elif isinstance(node, ast.ClassDef):
                env[node.name] = EMPTY
            elif isinstance(node, (ast.Assign, ast.AnnAssign)):
                value = self.expression(mod, env, parent, node.value)
                for target in getattr(node, "targets", None) or [node.target]:
                    if isinstance(target, ast.Attribute):
                        root = self.resolve(target.value, env).split(".")[0]
                        if root in self.target_roots:
                            self.mutated.add(root)
                            self.uncertain.add(root)
                    for name in stores(target):
                        env[name] = value if isinstance(target, ast.Name) else EMPTY
            elif isinstance(node, ast.Expr):
                self.expression(mod, env, parent, node.value)
            elif isinstance(node, ast.Return):
                result = self.expression(mod, env, parent, node.value)
                return (returned if returned.origin else result), True
            elif isinstance(node, ast.Raise):
                self.expression(mod, env, parent, node.exc)
                return returned, True
            elif isinstance(node, ast.If):
                if main_guard(node) or isinstance(node.test, ast.Constant):
                    truth = main_guard(node) or bool(node.test.value)
                    result, done = self.block(mod, env, parent, node.body if truth else node.orelse)
                    if done:
                        return result, True
                    continue
                self.expression(mod, env, parent, node.test)
                left, right = env.copy(), env.copy()
                a, a_done = self.block(mod, left, parent, node.body)
                b, b_done = self.block(mod, right, parent, node.orelse)
                returned = combine([returned, a, b])
                if a_done and b_done:
                    return returned, True
                if a_done or b_done:
                    env.update(right if a_done else left)
                else:
                    for name in left.keys() | right.keys():
                        x, y = left.get(name, EMPTY), right.get(name, EMPTY)
                        env[name] = x if x == y else combine([x, y])
            elif isinstance(node, (ast.With, ast.AsyncWith)):
                for item in node.items:
                    value = self.expression(mod, env, parent, item.context_expr)
                    for name in stores(item.optional_vars):
                        env[name] = value
                result, done = self.block(mod, env, parent, node.body)
                if done:
                    return result, True
            elif isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
                inner = env.copy()
                if isinstance(node, ast.While):
                    if isinstance(node.test, ast.Constant) and not node.test.value:
                        self.block(mod, env, parent, node.orelse)
                        continue
                    self.expression(mod, env, parent, node.test)
                else:
                    seq = self.expression(mod, env, parent, node.iter)
                    for name in stores(node.target):
                        inner[name] = Value(origin=seq.origin)
                self.block(mod, inner, parent, node.body)
                self.block(mod, inner, parent, node.orelse)
                self.issue("loop_approximation", file, node.lineno)
            elif isinstance(node, (ast.Try, ast.TryStar)):
                for branch in [node.body, *[x.body for x in node.handlers], node.orelse, node.finalbody]:
                    self.block(mod, env.copy(), parent, branch)
                self.issue("exception_approximation", file, node.lineno)
            elif isinstance(node, (ast.Break, ast.Continue)):
                return returned, False
            elif not isinstance(node, ast.Pass):
                self.issue("unsupported_statement", file, node.lineno)
        return returned, False

    def visit(self):
        for mod, fn, kind in self.entries:
            file = self.files[mod]
            tree = self.trees[mod]
            if fn:
                symbol = mod + "." + fn.name
                env = self.globals[mod].copy()
                for arg in arguments(fn):
                    env[arg.arg] = input_value("possible_route_parameter", file, arg.lineno)
                root = self.link(0, kind=kind, symbol=symbol, file=file, line=fn.lineno)
                self.block(mod, env, root, fn.body)
            else:
                env = {k: Value(k) for k in BUILTINS}
                line = next((n.lineno for n in tree.body if main_guard(n)), 1)
                root = self.link(0, kind=kind, symbol=mod, file=file, line=line)
                self.block(mod, env, root, tree.body, module=True)

    def analyse(self, files):
        try:
            for file, relative, raw in files:
                self.parse(file, relative, raw)
            self.index()
            self.visit()
        except (Budget, RecursionError, OverflowError):
            self.issue("analysis_budget", None)
        # Bound exported evidence even when a repository has many paths.
        for symbol, result in self.hits.items():
            result["observations"] = self.counts[symbol]
        return {
            "files": len(files), "parsed": self.parsed, "excluded_tests_or_setup": self.skipped,
            "entries": len(self.entries), "call_edges": self.graph.number_of_edges(),
            "limitations": list(self.issues.values()), "uncertain_modules": sorted(self.uncertain),
            "hits": self.hits,
        }


BUILTINS = {
    "input", "print", "len", "str", "bytes", "int", "float", "bool", "dict",
    "set", "list", "tuple", "isinstance", "open", "range", "zip", "enumerate",
    "map", "filter", "sum", "max", "min", "sorted", "repr", "super", "type",
    "ValueError", "RuntimeError", "Exception", "SystemExit",
} | {x for x in REFLECTION if "." not in x}


def main():
    warnings.simplefilter("ignore")
    data = json.load(sys.stdin.buffer)
    reports = {}
    for request in data["scopes"]:
        scope = Scope(request["targets"], data["rules"])
        reports[request["scope"]] = scope.analyse(request["files"])
    sys.stdout.buffer.write(json.dumps(reports).encode("ascii"))


if __name__ == "__main__":
    main()
