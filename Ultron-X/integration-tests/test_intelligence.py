"""Ranking policies, offline signals and rollback behaviour with isolated test inputs."""
from datetime import date
import json
import sqlite3
import pytest

from r5.intelligence import signals
from r5.risk import prioritise
from r5.remediation.decision import choose
from r5.update import refresh


@pytest.mark.parametrize('strategy,expected', [
    ('minimum','single'), ('balanced','pair'), ('coverage','three')])
def test_verified_plans_only(strategy, expected):
    def row(name, fixed, urgent, changed):
        return dict(id=name, status='verified', comparison={
            'high_priority_resolved': list(range(urgent)),
            'environment_changes': list(range(changed)),
            'change_cost': changed, 'resolved': list(range(fixed)), 'remaining': []})
    candidates = [row('single',1,1,1), row('pair',2,1,2), row('three',3,0,3),
                  dict(id='broken',status='rejected')]
    decision, _ = choose(candidates, strategy)
    assert decision['candidate_id'] == expected
    assert decision['strategy'] == strategy
    assert decision['policy']
    assert choose([candidates[-1]], strategy)[0] is None
    with pytest.raises(ValueError):
        choose(candidates, 'unsupported')


def test_missing_is_distinct_from_zero_and_not_listed():
    initial = dict(identifiers=['CVE-2025-1234'], context={})
    s = signals(initial, {}, date.today())
    assert s['epss'] is None and s['kev'] == 'unknown'
    initial['context']['CVE-2025-1234'] = {'epss': 0}
    s = signals(initial, {'feeds':[{'type':'kev'}]}, date.today())
    assert s['epss'] == 0 and s['kev'] == 'not_listed'
    assert not s['current_at_scan']
    initial['identifiers'] = ['GHSA-unmapped']
    assert signals(initial, {'feeds':[{'type':'kev'}]}, date.today())['kev'] == 'unknown'


@pytest.mark.parametrize('when,classification,answers,priority', [
    ('2026-01-01','reachable',{},'high'),
    ('2026-01-02','reachable',{},'medium'),
    ('2025-12-02','reachable',{},'medium'),
    ('2025-12-03','reachable',{},'high'),
    ('2026-01-01','reachable',{'platform':'no'},'low'),
    ('2026-01-01','unknown',{},'medium'),
    ('2026-01-01','no_path_found',{},'medium')])
def test_alias_and_freshness(when, classification, answers, priority):
    context = {'CVE-2025-1234': {'epss': .01}, 'CVE-2025-1235': {'epss': .1, 'percentile': .9}}
    finding = dict(identifiers=list(context), context=context, severity_labels=['medium'],
                   assessment=dict(classification=classification, answers=answers,
                                   input_origin=None, mapping={'platform':True}))
    finding['threat'] = signals(finding, {'feeds':[dict(type='epss', published=when)]},
                                date(2026,1,1))
    assert finding['threat']['epss_cve'] == 'CVE-2025-1235'
    assert finding['threat']['percentile'] == .9
    prioritise(finding)
    assert finding['assessment']['priority'] == priority


def test_local_refresh_and_failure_rollback(tmp_path):
    path = tmp_path/'snapshot.db'
    db = sqlite3.connect(path)
    db.executescript("""create table metadata(info text);
        insert into metadata values('{"feeds":[],"built_utc":"original"}');
        create table enrichment(cve text primary key,detail text);
        insert into enrichment values('CVE-2025-9999','{"epss":0.9}');
        insert into enrichment values('CVE-2025-1234','{"nvd":{"status":"retained"}}');""")
    db.close()
    kev = tmp_path/'kev.json'
    kev.write_text(json.dumps(dict(dateReleased='2026-01-01',count=1,
                    vulnerabilities=[dict(cveID='CVE-2025-1234')])))
    epss = tmp_path/'epss.csv'
    epss.write_text('#score_date:2026-01-01\ncve,epss,percentile\nCVE-2025-1234,0.1,0.77\n')
    info = refresh(path,kev,epss)
    assert info['built_utc'] == 'original' and len(info['feeds']) == 2
    db = sqlite3.connect(path)
    rows = db.execute('select detail from enrichment').fetchall()
    db.close()
    assert len(rows) == 1
    row = json.loads(rows[0][0])
    assert row['kev']['listed'] and row['epss'] == .1 and row['nvd']['status'] == 'retained'
    before = path.read_bytes()
    epss.write_text('#score_date:2026-01-01\ncve,epss\nCVE-2025-1234,1.1\n')
    with pytest.raises(ValueError):
        refresh(path,kev,epss)
    assert path.read_bytes() == before
