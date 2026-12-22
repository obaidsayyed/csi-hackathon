"""Local, bounded reuse of immutable analysis output. No source text or user answers."""

from collections import OrderedDict
from hashlib import sha256
import json
import sys
from threading import Lock

from . import analysis_runner, mappings


class EvidenceCache:
    """One cache per Store. Always decode fresh objects before adding context."""

    def __init__(self):
        self.lock = Lock()
        self.entries = OrderedDict()
        self.size = 0

    def get(self, key):
        with self.lock:
            raw = self.entries.get(key)
            if raw is None:
                return None
            self.entries.move_to_end(key)
        return json.loads(raw)

    def put(self, key, data):
        raw = json.dumps(data, separators=(",", ":")).encode()
        if len(raw) > 512 * 1024:
            return
        with self.lock:
            self.size -= len(self.entries.pop(key, b""))
            self.entries[key] = raw
            self.size += len(raw)
            while len(self.entries) > 1024 or self.size > 8 * 1024**2:
                self.size -= len(self.entries.popitem(last=False)[1])

    def clear(self):
        with self.lock:
            self.entries.clear()
            self.size = 0


def source_reports(requests, sources, check, cache):
    if not requests or cache is None:
        reports, state = analysis_runner.analyse(requests, sources, check)
        return reports, state, 0
    context = sha256(analysis_runner.WORKER.read_bytes())
    context.update(analysis_runner.RULES.read_bytes())
    context.update(str((mappings.REVISION, sys.version_info[:3])).encode())
    keys, saved, pending = {}, {}, []
    for request in requests:
        check()
        fingerprint = context.copy()
        fingerprint.update(json.dumps(request, sort_keys=True).encode())
        for name, _ in request["files"]:
            check()
            fingerprint.update(sha256(sources[name]).digest())
        scope = request["scope"]
        keys[scope] = ("source", fingerprint.digest())
        record = cache.get(keys[scope])
        if record is None:
            pending.append(request)
        else:
            saved[scope] = record
    count = len(saved)
    if pending:
        new, state = analysis_runner.analyse(pending, sources, check)
        for scope, data in new.items():
            check()
            if state == "completed":
                cache.put(keys[scope], data)
        saved.update(new)
    else:
        state = "completed"
    return dict(sorted(saved.items())), state, count
