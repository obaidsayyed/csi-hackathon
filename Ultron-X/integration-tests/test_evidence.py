"""Static acceptance cases. Application text is parsed, never imported or run."""
from contextlib import closing
import io
import json
from pathlib import Path
import zipfile

import pytest

from r5 import catalog, knowledge, mappings
from r5.engine import analyse
from r5.ingest import read_archive
from r5.review.evidence import Review
from r5.review.formats import render
from r5.store import Store


@pytest.fixture
def scan(tmp_path):
    store = Store(tmp_path)

    def run(source=None, pin='requests==2.32.4', extra=None):
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w') as archive:
            archive.writestr('requirements.txt', pin)
            if source is not None:
                archive.writestr('main.py', source)
            for name, value in (extra or {}).items():
                archive.writestr(name, value)
        data.seek(0)
        doc = analyse(read_archive(data, lambda: None), catalog.DEFAULT_DB, store, lambda: None, lambda *args: None)
        counts = doc['analysis']['usage_counts']
        assert sum(counts.values()) == len(doc['findings'])
        assert counts['reachable'] == doc['summary']['reachability']['reachable']
        return doc

    yield run
    store.engine.dispose()


def test_facts_and_rules_join_catalog():
    info = knowledge.status(catalog.metadata(catalog.DEFAULT_DB))
    assert info['catalogued_mappings'] == len(mappings.MAPPINGS) + knowledge.INFO['direct_rules']
    assert knowledge.INFO['status'] == 'ready'
    rules = Path(knowledge.PATH).parents[1] / 'rules'
    assert json.loads((rules / 'modules.json').read_bytes()) == knowledge.MODULES
    with closing(catalog.connect(catalog.DEFAULT_DB)) as db:
        keys = {(n, json.loads(data)['id']) for n, data in db.execute('select name,detail from advisories')}
    assert set(knowledge.FACTS) <= keys
    records = json.loads((rules / 'operations.json').read_bytes())
    assert len(records) == len(knowledge.CONDITIONS)
    for row in records:
        key = row['package'], row['source']
        assert key in knowledge.FACTS
        stored = knowledge.CONDITIONS[key]
        assert stored['condition'] == row['condition']
        assert stored.get('rule', {}).get('symbols') == row.get('symbols')
        for s in row.get('symbols', []):
            assert s.split('.')[0] in knowledge.MODULES[row['package']]


@pytest.mark.parametrize('source,level', [
    (None, 'unknown'),
    ('print("requests.get")', 'no_usage_observed'),
    ('import requests', 'imported_only'),
    ('import requests as r\ndef dormant():\n r.get("local")', 'imported_only'),
    ('from requests import get as fetch\nfetch("local")', 'package_used'),
    ('import requests as r\nwith r.Session() as s:\n s.trust_env=False\n s.get("local")', 'package_used'),
    ('def invalid(:', 'unknown'),
    ('from requests.utils import extract_zipped_paths as read\nread(input())', 'reachable'),
    ('import requests.utils\nrequests.utils.extract_zipped_paths(**params)', 'package_used'),
    ('from requests.utils import extract_zipped_paths as read\nread = print\nread(input())', 'imported_only'),
    ('import requests.utils\nrequests.utils.extract_zipped_paths = print\nrequests.utils.extract_zipped_paths("x")', 'imported_only'),
])
def test_distinct_evidence_levels(scan, source, level):
    f = scan(source)['findings'][0]
    a = f['assessment']
    assert a['usage']['level'] == level
    assert a['classification'] == ('reachable' if level == 'reachable' else 'unknown')
    if level == 'reachable':
        assert a['input_origin']['line'] == 2
        assert a['call_path'][-1]['symbol'] == 'requests.utils.extract_zipped_paths'
    else:
        assert not a['call_path']
        assert not a['questions']


def test_no_invented_version_or_alias():
    key = dict(package='requests', identifiers=['GHSA-gc5v-m9x4-r6x2'], sources=[knowledge.BASE + 'other'])
    assert knowledge.lookup(key)[1] is None
    assert knowledge.status({'source_sha256': 'different'})['catalogued_mappings'] == len(mappings.MAPPINGS)


def test_shadow_and_scope_boundaries(scan):
    doc = scan('import requests.utils\nrequests.utils.extract_zipped_paths(input())',
               extra={'requests.py': 'pass', 'sub/requirements.txt': 'requests==2.32.4',
                      'sub/app.py': 'print(1)', 'sub/tests/test_only.py': 'import requests'})
    items = {f['scope']: f['assessment']['usage']['level'] for f in doc['findings']}
    assert items == {'.': 'unknown', 'sub': 'no_usage_observed'}


def test_legacy_rule_survives_missing_supplement(scan, monkeypatch, tmp_path):
    broken = tmp_path / 'broken'
    broken.write_bytes(b'invalid')
    for path in (broken, tmp_path / 'missing'):
        assert knowledge.load(path)[0]['status'] == 'unavailable'
    monkeypatch.setattr(knowledge, 'INFO', {'status': 'unavailable'})
    doc = scan('import idna\nidna.encode(input())', 'idna==3.10')
    assert doc['summary']['reachability']['reachable'] == 1
    assert doc['analysis']['knowledge']['status'] == 'unavailable'


def test_copy_compression_is_not_decoder_use(scan):
    doc = scan('import brotli\nbrotli.compress(data)', 'Brotli==1.1.0',
               {'tests/test_roundtrip.py': 'import brotli\nbrotli.decompress(data)'})
    assert len(doc['findings']) == 2
    assert all(f['assessment']['usage']['level'] == 'package_used' for f in doc['findings'])
    assert doc['analysis']['scopes']['.']['excluded_tests_or_setup'] == 1


def test_decoder_alias_interprocedural_and_cache(scan):
    code = 'from reader import read\nread(input())'
    extra = {'reader.py': 'from brotli import decompress as decode\ndef read(data):\n return decode(data)'}
    doc = scan(code, 'brotli==1.1.0', extra)
    assert doc['summary']['reachability']['reachable'] == 2
    assert doc['findings'][0]['assessment']['call_path'][-1]['file'] == 'reader.py'
    assert doc['findings'][0]['assessment']['input_origin']['file'] == 'main.py'
    assert scan(code, 'brotli==1.1.0', extra)['findings'] == doc['findings']
    assert scan(code, 'brotli==1.1.0', {'reader.py': 'def read(x): return x'})['summary']['reachability']['reachable'] == 0


@pytest.mark.parametrize('source,expected', [
    ('im = Image.new("RGB", (1,1))\nim.save("art.png")', set()),
    ('im = Image.new("RGB", (1,1))\nim.save(dest, format=fmt)', set()),
    ('Image.open(src)', set()),
    ('Image.open(src, formats=["GIF","PNG"])', set()),
    ('Image.open(src, formats=["GIF"])', {'GHSA-74r2-7ff9-mjj2'}),
    ('Image.new("RGB",(1,1)).save(dest,format="JPEG")', {'GHSA-g7cr-3p24-7wf7'}),
    ('im = Image.new("RGB",(1,1))\nim.save(dest,"GIF")', {'GHSA-fc9g-5qg7-mf45'}),
    ('data.save(dest,format="GIF")', set()),
])
def test_exact_receiver_and_format(scan, source, expected):
    result = scan('from PIL import Image\n' + source, 'Pillow==11.1.0')
    actual = {f['assessment']['mapping']['rule_id'].split('/')[1] for f in result['findings']
              if f['assessment']['classification'] == 'reachable'}
    assert actual == expected
    assert result['summary']['reachability']['no_path_found'] == 0


def test_exports_distinguish_package_from_affected_api(scan):
    doc = scan('import certifi\ncertifi.where()', 'certifi==2025.1.31')
    timestamp = '2026-12-20T00:00:00Z'
    review = Review('abc', timestamp, timestamp, doc)
    brief = review.brief(review.findings[0])
    assert brief['usage']['calls'][0]['symbol'] == 'certifi.where'
    assert brief['knowledge']['facts'][0]['source'] == 'GHSA-6q48-6c7w-9gw2'
    finding = json.loads(render(review, 'sarif'))['runs'][0]['results'][0]
    assert 'codeFlows' not in finding
    assert finding['properties']['r5']['usage']['level'] == 'package_used'
    vex = json.loads(render(review, 'vex'))['vulnerabilities'][0]
    assert vex['analysis']['state'] == 'in_triage'
    assert 'certifi.where' in vex['analysis']['detail']
    assert render(review, 'pdf').startswith(b'%PDF')


def test_ambiguous_distribution_stays_unknown(scan):
    doc = scan('import jwt\njwt.decode(token)', 'PyJWT==2.13.0\njwt==1.3.1')
    result = next(f for f in doc['findings'] if f['package'] == 'pyjwt' and
                  'GHSA-8wjv-2p76-3863' in f['identifiers'])
    assert result['assessment']['classification'] == 'unknown'
    assert result['assessment']['usage']['level'] == 'unknown'


def test_all_extended_rules_against_shipped_versions(scan):
    # Inert syntax exercises entry selection and normal arguments without installing a project.
    pins = """Pillow==11.1.0
requests==2.32.3
Brotli==1.1.0
brotlicffi==1.1.0.0
orjson==3.13.0
PyJWT==2.13.0
python-multipart==0.0.29
Jinja2==3.1.2
aiohttp==3.7.3"""
    imports = """from PIL import BdfFontFile, PcfFontFile, GdImageFile, TarIO, Image
from requests import utils
import brotli, brotlicffi, orjson, jwt, python_multipart
from jinja2.filters import do_xmlattr
from aiohttp import web
"""
    calls = """BdfFontFile.BdfFontFile(source)
PcfFontFile.PcfFontFile(source)
GdImageFile.open(source)
TarIO.TarIO(source, name)
im = Image.open(source, formats=['GIF'])
Image.open(source, formats=['XBM'])
im.quantize()
im.crop(box)
im.transform(size, method)
im.save(output, format='JPEG')
im.save(output, format='GIF')
im.save(output, format='PDF')
im.save(output, format='TIFF')
im.save(output, format='TGA')
utils.get_netrc_auth(url)
utils.extract_zipped_paths(path)
brotli.Decompressor().process(data)
brotlicffi.decompress(data)
orjson.loads(data)
orjson.dumps(value)
jwt.decode(token)
python_multipart.parse_form(headers, stream, on_field, on_file)
do_xmlattr(context, attrs)
web.normalize_path_middleware()
"""
    expected = {name + '/' + src for (name, src), note in knowledge.CONDITIONS.items() if 'rule' in note}
    positive = scan(imports + calls, pins)
    matched = {f['assessment']['mapping']['rule_id'] for f in positive['findings']
               if f['assessment']['classification'] == 'reachable'}
    assert matched == expected
    for text, extra in [(imports + 'print(1)', {}), (imports + calls, {
            name + '.py': 'pass' for name in ('PIL','requests','brotli','brotlicffi','orjson',
                                               'jwt','python_multipart','jinja2','aiohttp')})]:
        negative = scan(text, pins, extra)
        assert all(f['assessment']['classification'] == 'unknown' for f in negative['findings'])
