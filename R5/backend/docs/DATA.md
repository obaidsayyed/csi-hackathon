# Local advisory data

The included SQLite database was built from the OSV PyPI ecosystem export on 19 December 2026 UTC. It contains 26,695 records for 13,893 normalised package names. The import excluded 648 withdrawn records. It is a dated snapshot and includes malicious-package records. An advisory ID can have more than one affected entry. Different advisory sources can reference the same issue. The original build details and source SHA-256 are in data/SNAPSHOT.json. After an update, /api/v1/health shows the active revision and dates.

The scanner evaluates explicit versions and PyPI ECOSYSTEM intervals using PEP 440 ordering, including introduced, fixed, last_affected and limit events. A record with only commit ranges and no comparable versions cannot be evaluated. No package files or proof-of-concept programs are distributed as part of this database.

## Refreshing data

Stop the server. Run commands from R5-Backend with the virtual environment active. Imports are explicit administrative actions. There is no scheduled connection or upload of project information.

To update offline, bring the PyPI all.zip from a trusted machine and run

    python -m r5.update --osv /path/to/all.zip

For an optional online refresh of the public PyPI export, run

    python -m r5.update --download

For an alternative catalog, pass --output followed by its path and set R5_CATALOG before starting the service. Imports build a new file before replacing the target. The CLI requires at least 1,000 usable OSV records to reduce accidental replacement with an incomplete export. Each rebuild replaces any optional overlays. Restart after updating.

## Optional local enrichment

The base distribution bundles OSV only. You can attach local data files on the same update command. The importer joins metadata to matching CVE aliases. These feeds do not create new package matches. Missing data is unknown. Use trustworthy local files and keep track of their publication dates.

    python -m r5.update --osv all.zip --kev kev.json --epss scores.csv.gz --nvd nvd-2025.json.gz

- NVD CVE API 2.0 JSON or a single yearly feed with a vulnerabilities array. Reads status and base scores. Repeat --nvd for additional files. Files are processed one at a time in memory.
- FIRST EPSS CSV with cve and epss columns. A leading comment is allowed.
- CISA KEV JSON with a vulnerabilities array and cveID field.

The optional loaders accept gzip files ending in .gz. The built catalog stores source hashes. Keep original feeds separately for reproducibility.

## Attribution

R5 redistributes selected, normalised version metadata and identifiers. It omits narrative details, converts severity vectors to labels when supported and groups aliases at scan time. Upstream authors do not endorse this project. Original records are linked in the JSON findings.

- [OSV data sources, licenses and download instructions](https://google.github.io/osv.dev/data/)
- [PyPI ecosystem archive](https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip)
- [GitHub Advisory Database](https://github.com/github/advisory-database), [PyPI Advisory Database](https://github.com/pypa/advisory-database) and [OSS-Fuzz](https://github.com/google/oss-fuzz) contributors. Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [OpenSSF Malicious Packages](https://github.com/ossf/malicious-packages) contributors. Modified data under Apache 2.0. License in data/APACHE-2.0.txt.
- [Swagger UI](https://github.com/swagger-api/swagger-ui) 5.36.0 from swagger-ui-dist. License, notices and third-party notices are in r5/swagger. Python distribution licenses accompany the unmodified wheels in wheels/cp312.
