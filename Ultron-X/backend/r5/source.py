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
    # A decoder is known only for a single explicitly restricted open call.
    decoder: str = ""
    created: tuple = ()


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


# Narrow receiver models. Do not guess an object's type from a method name.
FACTORIES = {
    "PIL.Image.open": "PIL.Image.Image", "PIL.Image.new": "PIL.Image.Image",
    "PIL.Image.fromarray": "PIL.Image.Image", "PIL.Image.frombytes": "PIL.Image.Image",
    "brotli.Decompressor": "brotli.Decompressor",
    "brotlicffi.Decompressor": "brotlicffi.Decompressor",
    "requests.Session": "requests.Session", "requests.sessions.Session": "requests.Session",
    "urllib3.PoolManager": "urllib3.PoolManager",
    "urllib3.ProxyManager": "urllib3.ProxyManager",
    "PIL.ImageDraw.Draw": "PIL.ImageDraw.ImageDraw",
    "PIL.ImageMorph.MorphOp": "PIL.ImageMorph.MorphOp",
    "PIL.ImageFilter.RankFilter": "PIL.ImageFilter.RankFilter",
    "PIL.ImageFont.truetype": "PIL.ImageFont.FreeTypeFont",
    **{prefix + verb: "requests.Response"
       for prefix in ("requests.", "requests.api.", "requests.Session.@instance.")
       for verb in ("get", "post", "put", "patch", "delete", "head", "options", "request")},
}
BOUND = ("PIL.Image.Image.", "PIL.ImageMorph.MorphOp.", "brotli.Decompressor.", "brotlicffi.Decompressor.")


def literal_option(node, index, name):
    if any(isinstance(a, ast.Starred) for a in node.args) or any(k.arg is None for k in node.keywords):
        return None
    options = [k.value for k in node.keywords if k.arg == name]
    if len(node.args) > index:
        options.append(node.args[index])
    return options[0] if len(options) == 1 else None


def image_format(node):
    fmt = literal_option(node, 2, "formats")
    if (not isinstance(fmt, (ast.List, ast.Tuple)) or len(fmt.elts) != 1
            or len(node.args) > 3 or literal_option(node, 0, "fp") is None
            or any(k.arg not in {"fp", "mode", "formats"} for k in node.keywords)):
        return ""
    mode = literal_option(node, 1, "mode")
    if len(node.args) > 1 and any(k.arg == "mode" for k in node.keywords):
        return ""
    if mode is not None and not (isinstance(mode, ast.Constant) and mode.value == "r"):
        return ""
    item = fmt.elts[0]
    if isinstance(item, ast.Constant) and isinstance(item.value, str) and len(item.value) <= 12:
        return item.value.upper()
    return ""


def options_for(public, node, kwargs):
    # Do not collect request strings, paths, identifiers, arbitrary values or headers.
    options = {}
    if public.startswith(("requests.", "urllib3.")):
        for kw in node.keywords:
            if kw.arg in {"allow_redirects", "stream", "decode_content", "verify", "redirect",
                          "preload_content", "retries"} and isinstance(kw.value, ast.Constant):
                if isinstance(kw.value.value, bool):
                    options[kw.arg] = kw.value.value
        if kwargs.get("verify", EMPTY).symbol == "@certifi_bundle":
            options["verify"] = "certifi.where()"
    elif public == "PIL.Image.open":
        fmt = image_format(node)
        if fmt in {"BMP", "TIFF", "PNG", "GIF", "JPEG", "JPEG2000", "MSP", "EPS", "PSD",
                   "FITS", "MCIDAS", "FPX", "SPIDER", "WMF", "XBM"}:
            options["formats"] = fmt
    elif public == "PIL.Image.Image.save":
        fmt = literal_option(node, 1, "format")
        if isinstance(fmt, ast.Constant) and isinstance(fmt.value, str) and len(fmt.value) <= 12:
            if fmt.value.upper() in {"GIF", "PNG", "JPEG", "PDF", "TGA", "TIFF", "BMP", "WEBP"}:
                options["format"] = fmt.value.upper()
    elif public == "PIL.ImageDraw.ImageDraw.text":
        for kw in node.keywords:
            if kw.arg == "stroke_width" and isinstance(kw.value, ast.Constant) and type(kw.value.value) is int:
                options["stroke_width"] = "nonzero" if kw.value.value else "zero"
    return options


def match_operation(rule, symbol, node, args, kwargs, receiver=EMPTY):
    """Return the relevant Value, or None if a bounded rule cannot establish the call."""
    if None in kwargs or any(isinstance(x, ast.Starred) for x in node.args):
        return None
    mode, keyword = rule["mode"], rule["argument"]
    if mode == "decoder":
        if receiver.decoder != rule["format"] or receiver.symbol != "PIL.Image.Image.@instance":
            return None
        if symbol.endswith(".seek"):
            if len(args) > 1 or set(kwargs) - {"frame"} or len(args) + len(kwargs) != 1:
                return None
        elif args or kwargs:
            return None
        return receiver
    if mode in {"rank_filter", "morph"}:
        if len(args) + len(kwargs) != 1 or set(kwargs) - {keyword}:
            return None
        value = args[0] if args else kwargs[keyword]
        if mode == "rank_filter":
            return receiver if value.symbol == "PIL.ImageFilter.RankFilter.@instance" else None
        return value if value.symbol == "PIL.Image.Image.@instance" else None
    if mode in {"open", "save"}:
        index, key = (2, "formats") if mode == "open" else (1, "format")
        if len(node.args) > index and key in kwargs:
            return None
        fmt = node.args[index] if len(node.args) > index else next(
            (kw.value for kw in node.keywords if kw.arg == key), None)
        if mode == "open":
            if not isinstance(fmt, (ast.Tuple, ast.List)) or len(fmt.elts) != 1:
                return None
            fmt = fmt.elts[0]
        if not isinstance(fmt, ast.Constant) or not isinstance(fmt.value, str) or fmt.value.upper() != rule["format"]:
            return None
        if mode == "save":
            return EMPTY if args or "fp" in kwargs else None
    if mode == "method":
        if symbol.endswith(".paste") and not args and "im" not in kwargs:
            return None
        return EMPTY
    if mode == "positional":
        return args[0] if args else None
    index = int(mode == "second")
    if len(args) > index and keyword in kwargs:
        return None
    if mode == "second" and not args and "eval_ctx" not in kwargs:
        return None
    if symbol.endswith(".transform") and len(args) < 2 and "method" not in kwargs:
        return None
    if symbol.endswith(".parse_form") and any(
            len(args) <= i and key not in kwargs for i, key in enumerate(("headers", "input_stream", "on_field", "on_file"))):
        return None
    if symbol == "PIL.TarIO.TarIO" and len(args) < 2 and "file" not in kwargs:
        return None
    return args[index] if len(args) > index else kwargs.get(keyword)


class Scope:
    def __init__(self, targets, rules, roots=(), operations=None):
        self.targets = set(targets)
        self.target_roots = {x.split(".")[0] for x in targets}
        self.roots = set(roots)
        self.operations = defaultdict(list)
        for key, rule in (operations or {}).items():
            for symbol in rule["symbols"]:
                self.operations[symbol].append((key, rule))
        self.target_roots.update(self.roots)
        self.usage = {}
        self.rules = rules
        self.files = {}
        self.trees = {}
        self.functions = {}
        self.classes = set()
        self.exports = {}
        self.assigned_attrs = set()
        self.ambiguous = set()
        self.return_choices = set()
        self.globals = {}
        self.issues = {}
        self.issue_counts = defaultdict(int)
        self.issue_sites = set()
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
        site = (code, file, line)
        if site not in self.issue_sites:
            self.issue_sites.add(site)
            self.issue_counts[code] += 1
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
            self.ambiguous.add(module)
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
            if isinstance(node, ast.Attribute) and isinstance(node.ctx, (ast.Store, ast.Del)):
                self.assigned_attrs.add(node.attr)
            if isinstance(node, ast.Import):
                for alias in node.names:
                    self.observe(alias.name, "imports", file, node.lineno)
            elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
                self.observe(node.module, "imports", file, node.lineno)
            if isinstance(node, ast.Name) and len(node.id) > 240:
                raise Budget
        self.parsed += 1
        self.trees[module] = tree
        self.files[module] = file

    def observe(self, symbol, kind, file, line, options=None):
        root = symbol.split(".")[0]
        if root not in self.roots or len(symbol) > 240:
            return
        usage = self.usage.setdefault(root, {"imports": [], "calls": []})
        rows = usage.setdefault(kind, [])
        point = {"symbol": symbol, "file": file, "line": line}
        if options:
            point["options"] = options
        if len(rows) < (2 if kind == "imports" else 12) and point not in rows:
            rows.append(point)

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

    def index_class(self, mod, node):
        # A plain class with implicit object construction only. No descriptors,
        # inheritance, custom constructors, method replacements or metaclasses.
        symbol = mod + "." + node.name
        body = [n for n in node.body if not isinstance(n, ast.Pass)
                and not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant))]
        if (node.bases or node.keywords or node.decorator_list or not body
                or any(not isinstance(n, FUNCTIONS) or n.decorator_list or n.name.startswith("__")
                       or n.name in self.assigned_attrs or not (n.args.args or n.args.posonlyargs)
                       for n in body)
                or len({n.name for n in body}) != len(body)
                or symbol in self.classes or mod in self.ambiguous):
            return EMPTY
        self.classes.add(symbol)
        for fn in body:
            name = symbol + ".@instance." + fn.name
            self.functions[name] = (mod, fn)
            if any(isinstance(n, (ast.Yield, ast.YieldFrom)) for n in ast.walk(fn)):
                self.generators.add(name)
        return Value(symbol)

    def index_exports(self):
        # Only transparently re-exported imports in modules with no executable
        # statements or rebinding. Never resolve star imports by guessing.
        for mod, tree in self.trees.items():
            if mod in self.ambiguous:
                continue
            names = set()
            for stmt in tree.body:
                if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant):
                    continue
                if not isinstance(stmt, (ast.Import, ast.ImportFrom)):
                    break
                aliases = [a.asname or a.name.split(".")[0] for a in stmt.names]
                if "*" in aliases or names.intersection(aliases) or len(set(aliases)) != len(aliases):
                    break
                names.update(aliases)
            else:
                for name in names:
                    target = self.globals[mod].get(name, EMPTY).symbol
                    if target and name not in self.assigned_attrs:
                        self.exports[mod + "." + name] = target

    def follow_export(self, symbol, file, line):
        seen = set()
        while symbol in self.exports:
            if symbol in seen or len(seen) >= MAX_DEPTH:
                self.issue("ambiguous_reexport", file, line)
                return ""
            seen.add(symbol)
            symbol = self.exports[symbol]
        return symbol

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
                    env[node.name] = self.index_class(mod, node)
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

        self.index_exports()
        for name, (_, fn) in self.functions.items():
            if sum(isinstance(n, ast.Return) for n in ast.walk(fn)) > 1:
                self.return_choices.add(name)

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
        self.hit(symbol, parent, file, node, symbol, data)

    def hit(self, key, parent, file, node, symbol, data):
        self.counts[key] += 1
        if key in self.hits and (self.hits[key]["input_origin"] or not data.origin):
            return
        end = self.link(parent, kind="affected_call", file=file, line=node.lineno, symbol=symbol)
        path = nx.shortest_path(self.graph, 0, end)
        self.hits[key] = {
            "call_path": [self.graph.edges[a, b] for a, b in zip(path, path[1:])],
            "input_origin": data.origin,
        }
        if data.created and data.decoder and symbol in {"PIL.Image.Image.load", "PIL.Image.Image.seek"}:
            self.hits[key]["receiver_evidence"] = dict(symbol="PIL.Image.open", format=data.decoder,
                                                       file=data.created[0], line=data.created[1])

    def invoke(self, mod, env, parent, node, *, awaited=False):
        file = self.files[mod]
        symbol = self.resolve(node.func, env)
        receiver = EMPTY
        if (isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name)):
            receiver = env.get(node.func.value.id, EMPTY)
        if not symbol:
            if isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Call):
                receiver = self.expression(mod, env, parent, node.func.value)
                if ".@instance" in receiver.symbol:
                    symbol = receiver.symbol + "." + node.func.attr
            else:
                receiver = self.expression(mod, env, parent, node.func)
                if isinstance(node.func, ast.Call):
                    symbol = receiver.symbol
        args = [self.expression(mod, env, parent, x) for x in node.args]
        kwargs = {kw.arg: self.expression(mod, env, parent, kw.value) for kw in node.keywords}
        symbol = self.follow_export(symbol, file, node.lineno)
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
        if root in self.roots and root not in self.local_roots and root not in self.mutated:
            bound = ".@instance." in symbol
            public = symbol.replace(".@instance.", ".")
            self.observe(public, "calls", file, node.lineno, options_for(public, node, kwargs))
            if bound or not public.startswith(BOUND):
                for key, rule in self.operations.get(public, ()):
                    data = match_operation(rule, public, node, args, kwargs, receiver)
                    if data is not None:
                        self.hit(key, parent, file, node, public, data)
            if symbol == "certifi.where" and not args and not kwargs:
                return Value("@certifi_bundle")
            if symbol in FACTORIES:
                result = FACTORIES[symbol] + ".@instance"
                if symbol == "PIL.Image.open":
                    fmt = image_format(node)
                    source = args[0] if args else kwargs.get("fp", EMPTY)
                    return Value(result, source.origin, fmt, (file, node.lineno) if fmt else ())
                if symbol == "PIL.ImageMorph.MorphOp" and not (args or set(kwargs) & {"lut", "op_name", "patterns"}):
                    return EMPTY
                if symbol == "PIL.ImageFilter.RankFilter" and (
                        len(args) + len(kwargs) != 2 or set(kwargs) - {"size", "rank"}
                        or set(kwargs).intersection(("size", "rank")[:len(args)])
                        or any(isinstance(x, ast.Starred) for x in node.args)):
                    return EMPTY
                return Value(result)
        if symbol in self.rules and root not in self.local_roots:
            return input_value(self.rules[symbol], file, node.lineno)
        if symbol in self.targets and root not in self.local_roots:
            if root in self.mutated:
                self.uncertain.add(root)
                return EMPTY
            self.record(parent, file, node, symbol, args, kwargs)
            return EMPTY
        if symbol in self.classes and root not in self.mutated and not args and not kwargs:
            return Value(symbol + ".@instance")
        if symbol in self.functions:
            target_mod, fn = self.functions[symbol]
            if ".@instance." in symbol:
                if root in self.mutated:
                    self.issue("unresolved_local_call", file, node.lineno)
                    return EMPTY
                args.insert(0, Value(symbol.rsplit(".", 1)[0]))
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
                              symbol=symbol.replace(".@instance.", "."), defined_in=self.files[target_mod], definition_line=fn.lineno)
            self.stack.append(symbol)
            try:
                value, _ = self.block(target_mod, scope, child, fn.body)
                if value.symbol and symbol in self.return_choices:
                    self.issue("ambiguous_return", file, node.lineno)
                    return Value(origin=value.origin)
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
        if isinstance(node, (ast.ListComp, ast.DictComp, ast.SetComp)):
            # Eager comprehensions have their own target bindings. Visit a
            # possible iteration, without evaluating uploaded iterators.
            if any(g.is_async for g in node.generators) or any(
                    isinstance(x, ast.NamedExpr) for x in ast.walk(node)):
                self.issue("deferred_or_comprehension", self.files[mod], node.lineno)
                return EMPTY
            scope = env.copy()
            for gen in node.generators:
                values = self.expression(mod, scope, parent, gen.iter)
                if ((isinstance(gen.iter, (ast.List, ast.Set, ast.Tuple)) and not gen.iter.elts)
                        or (isinstance(gen.iter, ast.Dict) and not gen.iter.keys)
                        or (isinstance(gen.iter, ast.Constant) and not gen.iter.value)):
                    return EMPTY
                names = list(stores(gen.target))
                if not names:
                    self.issue("unsupported_statement", self.files[mod], node.lineno)
                    return EMPTY
                for name in names:
                    scope[name] = Value(origin=values.origin)
                for condition in gen.ifs:
                    self.expression(mod, scope, parent, condition)
                    if isinstance(condition, ast.Constant) and not condition.value:
                        return EMPTY
            self.issue("loop_approximation", self.files[mod], node.lineno)
            if isinstance(node, ast.DictComp):
                self.expression(mod, scope, parent, node.key)
                return combine([self.expression(mod, scope, parent, node.value)])
            return combine([self.expression(mod, scope, parent, node.elt)])
        if isinstance(node, (ast.Lambda, ast.GeneratorExp)):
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
                name = mod + "." + node.name
                env[node.name] = Value(name) if module and name in self.classes else EMPTY
            elif isinstance(node, (ast.Assign, ast.AnnAssign)):
                value = self.expression(mod, env, parent, node.value)
                for target in getattr(node, "targets", None) or [node.target]:
                    if isinstance(target, ast.Attribute):
                        owner = self.resolve(target.value, env)
                        root = owner.split(".")[0]
                        if (owner == "requests.Session.@instance" and target.attr == "trust_env"
                                and isinstance(node.value, ast.Constant) and type(node.value.value) is bool):
                            self.observe("requests.Session.trust_env", "settings", file, node.lineno,
                                         {"trust_env": node.value.value})
                        # Instance options such as Session.trust_env are not module overrides.
                        if owner.endswith(".@instance") and owner.replace(".@instance", "") + "." + target.attr not in self.operations:
                            continue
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
        for root, usage in self.usage.items():
            if root in self.local_roots:
                usage["shadowed"] = True
            if root in self.mutated:
                self.uncertain.add(root)
                usage["calls"] = []
                usage.pop("settings", None)
        for symbol, rules in self.operations.items():
            if symbol.split(".")[0] in self.mutated:
                for key, _ in rules:
                    self.hits.pop(key, None)
        for symbol, result in self.hits.items():
            result["observations"] = self.counts[symbol]
        return {
            "files": len(files), "parsed": self.parsed, "excluded_tests_or_setup": self.skipped,
            "entries": len(self.entries), "call_edges": self.graph.number_of_edges(),
            "limitation_sites": dict(self.issue_counts),
            "limitations": list(self.issues.values()), "uncertain_modules": sorted(self.uncertain),
            "hits": self.hits, "usage": self.usage,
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
        scope = Scope(request["targets"], data["rules"], request.get("roots", ()), request.get("operations"))
        reports[request["scope"]] = scope.analyse(request["files"])
    sys.stdout.buffer.write(json.dumps(reports).encode("ascii"))


if __name__ == "__main__":
    main()
