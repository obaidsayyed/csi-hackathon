"""Offline source metadata and narrowly scoped, positive-only call evidence."""
from collections import defaultdict
from contextlib import closing
from hashlib import sha256
import json
import sqlite3

from . import catalog, mappings, operation_rules

PATH = catalog.DEFAULT_DB.with_name('evidence.sqlite3')
BASE = 'https://osv.dev/vulnerability/'


def load(path):
    # Read once. A missing or mismatched supplement cannot block the original scanner.
    try:
        modules, conditions, facts = defaultdict(list), {}, {}
        with closing(catalog.connect(path)) as db:
            info = json.loads(db.execute('select info from metadata').fetchone()[0])
            if (info['schema'] != 1 or not isinstance(info['catalog_sha256'], str)
                    or len(info['catalog_sha256']) != 64):
                raise ValueError
            for package, root in db.execute('select package, root from module_mappings order by root'):
                modules[package].append(root)
            for name, src, area, note in db.execute('select * from vulnerability_conditions'):
                conditions[name, src] = dict(area=area, condition=note, reference=BASE + src)
            for name, src, raw in db.execute('select * from function_mappings'):
                rule = json.loads(raw)
                if (not rule['symbols'] or not all(x.split('.')[0] in modules[name] for x in rule['symbols'])
                        or rule['mode'] not in {'method','first','second','positional','open','save'}
                        or not isinstance(rule['argument'], str)
                        or (rule['mode'] in {'open','save'} and not rule.get('format'))):
                    raise ValueError
                conditions[name, src]['rule'] = rule
            for name, src, cwes, published, modified in db.execute('select * from advisory_facts'):
                facts[name, src] = dict(source=src, cwes=json.loads(cwes), published=published, modified=modified)
        if (not conditions.keys() <= facts.keys() or len(modules) != info['packages'] or len(facts) != info['fact_pairs']
                or len(conditions) != info['conditions']
                or sum('rule' in c for c in conditions.values()) != info['direct_rules']):
            raise ValueError
        info.update(revision=sha256(path.read_bytes()).hexdigest()[:16], status='ready')
        return info, dict(modules), conditions, facts
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return {'status': 'unavailable'}, {}, {}, {}


INFO, MODULES, CONDITIONS, FACTS = load(PATH)
EXTRA = operation_rules.supplement(INFO, CONDITIONS)


def status(snapshot):
    info = INFO
    if info['status'] == 'ready' and info['catalog_sha256'] != snapshot.get('source_sha256'):
        info = {'status': 'snapshot_mismatch'}
    revision = mappings.REVISION + '+' + info.get('revision', info['status'])
    return dict(knowledge=info.copy(), mapping_revision=revision,
                catalogued_mappings=len(mappings.MAPPINGS) + info.get('direct_rules', 0))


def lookup(f):
    # Only the source rows actually matched by the version engine qualify.
    keys = [(f['package'], url[len(BASE):]) for url in f['sources'] if url.startswith(BASE)]
    refs = [FACTS[k] for k in keys if k in FACTS]
    info = dict(facts=refs, cwes=sorted({c for row in refs for c in row['cwes']}))
    matches = [k for k in keys if k in CONDITIONS]
    if len(matches) != 1:
        return info, None
    key = matches[0]
    item = CONDITIONS[key]
    info.update({k: v for k, v in item.items() if k != 'rule'})
    rule = item.get('rule') or EXTRA.get(key)
    if not rule:
        return info, None
    return info, dict(package=key[0], advisory=f['advisory_id'], rule_id=key[0] + '/' + key[1],
                      versions='Matched OSV version range or release list', positive_only=True,
                      condition=item['condition'], reference=item['reference'], platform=None, **rule)


LEVELS = {
    'reachable': 'A supported path reaches the mapped API. Runtime conditions still need review.',
    'no_path_found': 'No path to the mapped API was found within supported entry points.',
    'package_used': 'A path calls this package. The affected operation has not been established.',
    'imported_only': 'An import was found. No package call was traced from a supported entry point.',
    'no_usage_observed': 'No direct import was seen in the analysed files. Indirect or dynamic use is possible.',
    'unknown': 'Application usage could not be established.',
}


def available_roots(modules, items):
    """A separately declared distribution can claim the same top-level import."""
    packages = defaultdict(set)
    for p in items:
        packages[p["scope"]].add(p["name"])
    conflicts = {"jwt": "jwt", "multipart": "multipart", "fitz": "fitz", "attr": "attr",
                 "jose": "jose", "socks": "socks", "yaml": "yaml", "PIL": "pil", "grpc": "grpc",
                 "psycopg2": "psycopg2-binary", "cv2": "opencv-python-headless"}
    return {(scope, pkg): [root for root in modules.get(pkg, [])
                           if conflicts.get(root) not in names]
            for scope, names in packages.items() for pkg in names}


def usage(f, report, omitted, roots, ambiguous, collision=False):
    state = f['assessment']['classification']
    imports, calls, settings = [], [], []
    level = 'unknown'
    if report and roots and not ambiguous:
        for root in roots:
            data = report.get('usage', {}).get(root, {})
            if not data.get('shadowed'):
                imports.extend(data.get('imports', []))
                calls.extend(data.get('calls', []))
                settings.extend(data.get('settings', []))
        if calls:
            level = 'package_used'
        elif imports:
            level = 'imported_only'
        elif (not collision and not omitted and report['parsed'] and not any(
                item['code'] in {'ambiguous_module', 'unparsed_source', 'analysis_budget', 'wildcard_import'}
                for item in report['limitations'])
              and f['relationship'] != 'transitive' and not set(roots).intersection(report['uncertain_modules'])
              and not any(report.get('usage', {}).get(root, {}).get('shadowed') for root in roots)):
            level = 'no_usage_observed'
    if state != 'unknown':
        level = state
    result = dict(level=level, detail=LEVELS[level], imports=imports[:2], calls=calls[:12])
    if settings:
        result["settings"] = settings[:4]
    return result
