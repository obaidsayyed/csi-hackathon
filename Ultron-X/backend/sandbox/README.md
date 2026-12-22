# Offline demonstration wheel cache

The four project wheels in wheels/ belong only to the disposable demonstration environments. Do not install the demonstration baseline into a host Python environment. Run the application through the verification API. The file worker.py is container-only code.

The upgraded idna 3.22 and certifi 2026.11.20 wheels are unchanged copies from the original Ultron X backend distribution. The older releases were repackaged from local installed distributions because upstream downloads were unavailable during this build. They are not claimed to be original PyPI wheel archives.

| Package | Source and modifications |
| --- | --- |
| idna 3.10 | Debian Python distribution of [idna](https://github.com/kjd/idna). Preserved the package source and distribution metadata, added the distribution copyright and license text and generated a new wheel RECORD. |
| certifi 2026.5.20 | Installed [certifi](https://github.com/certifi/python-certifi) distribution. Checked included files against the installed RECORD. Preserved the package source, bundle and license, and generated a new RECORD. |

Installation markers and bytecode caches were excluded. License and attribution files are inside the wheels. SHA256SUMS records the packaged bytes. Use your own independently verified wheel sources before making decisions on real projects. The static advisory comparison uses package names and versions. Distribution-specific patches can differ from the matching public records.
