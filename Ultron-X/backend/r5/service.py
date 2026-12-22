import logging
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from threading import Event, Lock
from time import monotonic
from uuid import uuid4

from .catalog import DEFAULT_DB, metadata
from .engine import analyse
from .ingest import Bundle, InputError, MiB, read_archive, read_folder
from .store import Store
from .remediation.plan import DEFAULT_WHEELS
from .remediation.workflow import verify

LOG = logging.getLogger("uvicorn.error")
ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Config:
    home: Path
    catalog: Path = DEFAULT_DB
    projects: Path | None = ROOT / "samples"
    upload_mb: int = 128
    workers: int = 2
    capacity: int = 8
    wheelhouse: Path = DEFAULT_WHEELS

    @classmethod
    def env(cls):
        base = os.getenv("R5_PROJECT_ROOT", str(ROOT / "samples"))
        return cls(
            Path(os.getenv("R5_DATA_DIR", str(ROOT / ".r5"))).resolve(),
            Path(os.getenv("R5_CATALOG", str(DEFAULT_DB))).resolve(),
            Path(base).resolve() if base else None,
            max(1, min(512, int(os.getenv("R5_UPLOAD_MB", "128")))),
            max(1, min(4, int(os.getenv("R5_WORKERS", "2")))),
            wheelhouse=Path(os.getenv("R5_WHEELHOUSE", str(DEFAULT_WHEELS))).resolve(),
        )


class Busy(Exception):
    pass


class Cancelled(Exception):
    pass


class Service:
    def __init__(self, config):
        self.config = config
        self.info = metadata(config.catalog)
        self.tmp = config.home / "pending"
        self.tmp.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.store = Store(config.home)
        for file in self.tmp.glob("*.upload"):
            if len(file.stem) == 32 and all(c in "0123456789abcdef" for c in file.stem):
                file.unlink(missing_ok=True)
        self.pool = ThreadPoolExecutor(
            max_workers=config.workers, thread_name_prefix="r5"
        )
        self.active = {}
        self.lock = Lock()

    def submit(self, name, kind, source, *, verification=None):
        sid = uuid4().hex
        with self.lock:
            if len(self.active) >= self.config.capacity:
                raise Busy
            cancel = self.active[sid] = Event()
        temp = None
        try:
            if kind != "folder":
                temp = self.tmp / (sid + ".upload")
                size = 0
                with temp.open("xb") as out:
                    while chunk := source.read(MiB):
                        size += len(chunk)
                        if size > self.config.upload_mb * MiB:
                            raise InputError("Upload limit exceeded.")
                        out.write(chunk)
                if size == 0:
                    raise InputError("Empty upload.")
                source = temp
            title = "Verify " + name if verification else name
            job = self.store.create(sid, title)
            self.pool.submit(self.run, sid, name, kind, source, cancel, verification)
            return job
        except BaseException:
            if temp:
                temp.unlink(missing_ok=True)
            with self.lock:
                self.active.pop(sid, None)
            raise

    def cancel(self, sid):
        with self.lock:
            if sid not in self.active:
                return False
            self.active[sid].set()
            return True

    def run(self, sid, name, kind, source, cancel, verification=None):
        start = monotonic()

        def check():
            if cancel.is_set():
                raise Cancelled

        def progress(stage, percent, summary=None):
            check()
            self.store.update(
                sid, status="running", stage=stage, percent=percent, summary=summary
            )

        end = {
            "status": "failed",
            "stage": "failed",
            "error": "Processing failed. Check the backend log.",
        }
        try:
            progress("reading", 5)
            if verification is not None:
                source_id, original, *options = verification
                result = verify(original, source_id, self.config, source, kind, check, progress, *options)
            else:
                if kind == "folder":
                    bundle = read_folder(source, check)
                elif kind == "archive":
                    bundle = read_archive(source, check)
                else:
                    bundle = Bundle()
                    if not bundle.select(name, source.stat().st_size):
                        raise InputError("Unsupported manifest.")
                    with source.open("rb") as stream:
                        bundle.add(name, stream)
                result = analyse(bundle, self.config.catalog, self.store, check, progress)
            end = dict(
                status="completed",
                stage="completed",
                percent=100,
                result=result,
                summary=result["summary"],
            )
        except Cancelled:
            cancel.set()
        except InputError as exc:
            end["error"] = str(exc)
        except OSError:
            end["error"] = "Cannot read project or local storage."
        except Exception as exc:
            LOG.error("Scan %s failed (%s)", sid, type(exc).__name__)
        finally:
            if kind != "folder":
                try:
                    source.unlink(missing_ok=True)
                except OSError:
                    LOG.error("Staging cleanup failed for %s", sid)
            with self.lock:
                if cancel.is_set():
                    end = dict(status="cancelled", stage="cancelled", result=None)
                try:
                    self.store.update(
                        sid, **end, duration_ms=round(1000 * (monotonic() - start))
                    )
                finally:
                    self.active.pop(sid, None)

    def close(self):
        with self.lock:
            for flag in self.active.values():
                flag.set()
        self.pool.shutdown(wait=True)
        self.store.engine.dispose()
