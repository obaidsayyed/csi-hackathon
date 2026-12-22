"""Single-process queue state and persistent scan history."""

import json
from datetime import datetime, timezone
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.dialects.sqlite import insert

from . import risk
from .reuse import EvidenceCache

schema = sa.MetaData()
jobs = sa.Table(
    "scans",
    schema,
    sa.Column("id", sa.String, primary_key=True),
    sa.Column("name", sa.String),
    sa.Column("created_utc", sa.String),
    sa.Column("updated_utc", sa.String),
    sa.Column("status", sa.String),
    sa.Column("stage", sa.String),
    sa.Column("percent", sa.Integer),
    sa.Column("summary", sa.JSON),
    sa.Column("error", sa.String),
    sa.Column("duration_ms", sa.Integer),
    sa.Column("result", sa.JSON),
)
events = sa.Table(
    "events",
    schema,
    sa.Column("seq", sa.Integer, primary_key=True),
    sa.Column("scan", sa.String, index=True),
    sa.Column("payload", sa.JSON),
)
cache = sa.Table(
    "manifest_cache",
    schema,
    sa.Column("key", sa.String, primary_key=True),
    sa.Column("parsed", sa.JSON),
    sa.Column("created", sa.String),
)
public = [c for c in jobs.c if c.name != "result"]
TERMINAL = {"completed", "failed", "cancelled"}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


class Store:
    def __init__(self, folder):
        self.evidence = EvidenceCache()
        self.engine = sa.create_engine(
            sa.URL.create("sqlite", database=str(Path(folder) / "history.sqlite3")),
            connect_args={"timeout": 15, "check_same_thread": False},
        )
        with self.engine.connect() as conn:
            conn.exec_driver_sql("PRAGMA journal_mode=WAL")
        schema.create_all(self.engine)
        with self.engine.begin() as conn:
            ids = list(
                conn.scalars(sa.select(jobs.c.id).where(jobs.c.status.not_in(TERMINAL)))
            )
        for sid in ids:
            self.update(
                sid,
                status="failed",
                stage="interrupted",
                error="Server restarted. Resubmit the project.",
            )

    def create(self, sid, name):
        t = now()
        data = dict(
            id=sid,
            name=name,
            status="queued",
            percent=0,
            stage="queued",
            created_utc=t,
            updated_utc=t,
        )
        with self.engine.begin() as conn:
            conn.execute(jobs.insert().values(**data))
            conn.execute(events.insert().values(scan=sid, payload=data))
        return data

    def update(self, sid, **fields):
        fields["updated_utc"] = now()
        with self.engine.begin() as conn:
            conn.execute(jobs.update().where(jobs.c.id == sid).values(**fields))
            conn.execute(
                events.insert().values(
                    scan=sid, payload={k: v for k, v in fields.items() if k != "result"}
                )
            )

    def list(self, limit, offset):
        with self.engine.connect() as conn:
            stmt = (
                sa.select(*public)
                .order_by(jobs.c.created_utc.desc())
                .limit(limit)
                .offset(offset)
            )
            return [dict(r) for r in conn.execute(stmt).mappings()]

    def get(self, sid, full=False):
        with self.engine.connect() as conn:
            row = (
                conn.execute(
                    sa.select(*([jobs] if full else public)).where(jobs.c.id == sid)
                )
                .mappings()
                .first()
            )
            return dict(row) if row else None

    def answer(self, sid, finding_id, answers):
        # Serialize read/modify/write so independent replies cannot erase one another.
        with self.engine.begin() as conn:
            conn.exec_driver_sql("BEGIN IMMEDIATE")
            row = conn.execute(
                sa.select(jobs.c.status, jobs.c.result).where(jobs.c.id == sid)
            ).first()
            if not row:
                raise KeyError(sid)
            if row.status != "completed" or "analysis" not in row.result:
                raise RuntimeError("A completed Phase 2 scan is required.")
            report, stamp = row.result, now()
            response = risk.answer(report, finding_id, answers, stamp)
            conn.execute(jobs.update().where(jobs.c.id == sid).values(
                result=report, updated_utc=stamp, summary=report["summary"],
            ))
            return response

    def changes(self, sid, after):
        with self.engine.connect() as conn:
            return conn.execute(
                sa.select(events.c.seq, events.c.payload)
                .where(events.c.scan == sid, events.c.seq > after)
                .order_by(events.c.seq)
            ).all()

    def delete(self, sid):
        with self.engine.begin() as conn:
            conn.execute(events.delete().where(events.c.scan == sid))
            conn.execute(jobs.delete().where(jobs.c.id == sid))

    def get_cache(self, key):
        with self.engine.connect() as conn:
            return conn.scalar(sa.select(cache.c.parsed).where(cache.c.key == key))

    def set_cache(self, key, parsed):
        if len(json.dumps(parsed)) > 2_000_000:
            return
        with self.engine.begin() as conn:
            conn.execute(
                insert(cache)
                .values(key=key, parsed=parsed, created=now())
                .on_conflict_do_nothing()
            )
            if conn.scalar(sa.select(sa.func.count()).select_from(cache)) > 512:
                old = sa.select(cache.c.key).order_by(cache.c.created).limit(50)
                conn.execute(cache.delete().where(cache.c.key.in_(old)))

    def clear(self):
        self.evidence.clear()
        with self.engine.begin() as conn:
            return conn.execute(cache.delete()).rowcount
