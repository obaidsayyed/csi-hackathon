"""Use disposable history and a real loopback server for browser acceptance."""
import os
import runpy
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

backend = Path(__file__).resolve().parents[1] / "backend"
os.chdir(backend)
sys.path.insert(0, str(backend))
with TemporaryDirectory(prefix="R5 browser ") as home:
    os.environ.update(R5_PORT="4199", R5_DATA_DIR=home, R5_NO_BROWSER="1",
                      R5_PROJECT_ROOT=str(backend / "samples"))
    runpy.run_path(str(backend / "launch.py"), run_name="__main__")
