"""Build a local supplement to an existing catalog. No network access."""
import argparse
from contextlib import closing
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from packaging.utils import canonicalize_name

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open("rb") as f:
        h = sha256()
        for block in iter(lambda: f.read(1048576), b""):
            h.update(block)
        return h.hexdigest()


def day(value):
    return date.fromisoformat(value[:10]).isoformat() if value else None


def build(db, archive, catalog, rules):
    with closing(sqlite3.connect(catalog.resolve().as_uri() + '?mode=ro', uri=True)) as primary:
        snapshot = json.loads(primary.execute('select info from metadata').fetchone()[0])
        keys = {(name, json.loads(raw)['id']) for name, raw in primary.execute('select name,detail from advisories')}
    modules = json.loads((rules / 'modules.json').read_bytes())
    reviews = json.loads((rules / 'operations.json').read_bytes())
    db.executescript("""
        CREATE TABLE metadata(info TEXT NOT NULL);
        CREATE TABLE module_mappings(package TEXT, root TEXT, PRIMARY KEY(package, root));
        CREATE TABLE advisory_facts(package TEXT, source TEXT, cwes TEXT, published TEXT, modified TEXT,
          PRIMARY KEY(package, source));
        CREATE TABLE vulnerability_conditions(package TEXT, source TEXT, area TEXT, note TEXT,
          PRIMARY KEY(package, source));
        CREATE TABLE function_mappings(package TEXT, source TEXT, rule TEXT, PRIMARY KEY(package, source));
    """)
    for package, names in sorted(modules.items()):
        if package != canonicalize_name(package) or not names or not all(n.isidentifier() for n in names):
            raise ValueError(package)
        db.executemany('INSERT INTO module_mappings VALUES(?,?)', [(package, n) for n in names])
    seen = set()
    with ZipFile(archive) as z:
        for item in sorted(z.infolist(), key=lambda f: f.filename):
            if not item.filename.endswith('.json'):
                continue
            doc = json.loads(z.read(item))
            if doc.get('withdrawn'):
                continue
            source = doc['id']
            cwes = sorted({c for c in doc.get('database_specific', {}).get('cwe_ids', [])
                           if re.fullmatch(r'CWE-[0-9]{1,6}', c)})
            for row in doc.get('affected', []):
                pkg = row.get('package', {})
                if pkg.get('ecosystem') != 'PyPI':
                    continue
                key = canonicalize_name(pkg['name']), source
                if key in keys and key not in seen:
                    db.execute('INSERT INTO advisory_facts VALUES(?,?,?,?,?)',
                               (*key, json.dumps(cwes), day(doc.get('published')), day(doc.get('modified'))))
                    seen.add(key)
    direct = 0
    for record in reviews:
        name, source = record['package'], record['source']
        if (name, source) not in seen:
            raise ValueError(f'Unmatched or withdrawn review for {name} {source}')
        db.execute('INSERT INTO vulnerability_conditions VALUES(?,?,?,?)',
                   (name, source, record['area'], record['condition']))
        if record.get('symbols'):
            if (record['mode'] not in {'first', 'second', 'method', 'positional', 'open', 'save'}
                    or any(s.split('.')[0] not in modules[name] for s in record['symbols'])
                    or (record['mode'] in {'open', 'save'} and not record.get('format'))):
                raise ValueError(source)
            rule = {k: record[k] for k in ('mode','symbols','argument','format') if k in record}
            db.execute('INSERT INTO function_mappings VALUES(?,?,?)', (name, source, json.dumps(rule)))
            direct += 1
    info = dict(schema=1, catalog_sha256=snapshot['source_sha256'], osv_sha256=digest(archive),
                rules_sha256=sha256(json.dumps([modules, reviews], sort_keys=True).encode()).hexdigest(),
                packages=len(modules), conditions=len(reviews), direct_rules=direct, fact_pairs=len(seen),
                advisories=len({s for _, s in seen}))
    db.execute('INSERT INTO metadata VALUES(?)', (json.dumps(info),))
    print(json.dumps(info, indent=2))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--osv', required=True, type=Path, help='OSV PyPI all.zip')
    cli.add_argument('--catalog', type=Path, default=ROOT / 'data/advisories.sqlite3')
    cli.add_argument('--out', type=Path, default=ROOT / 'data/evidence.sqlite3')
    args = cli.parse_args()
    if args.out.resolve() in (args.osv.resolve(), args.catalog.resolve()):
        cli.error('Choose a new path for the supplement.')
    with TemporaryDirectory(dir=args.out.parent) as tmp:
        out = Path(tmp) / 'evidence.sqlite3'
        with closing(sqlite3.connect(out)) as db, db:
            build(db, args.osv, args.catalog, ROOT / 'rules')
        out.replace(args.out)
