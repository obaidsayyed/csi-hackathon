# Local advisory data

The included SQLite database was built from the OSV PyPI ecosystem export on 19 December 2026 UTC. It contains 26,695 records for 13,893 normalised package names. The import excluded 648 withdrawn records. It is a dated snapshot and includes malicious-package records. An advisory ID can have more than one affected entry. Different advisory sources can reference the same issue. The original build details and source SHA-256 are in data/SNAPSHOT.json. After an update, /api/v1/health shows the active revision and dates.

The scanner evaluates explicit versions and PyPI ECOSYSTEM intervals using PEP 440 ordering, including introduced, fixed, last_affected and limit events. A record with only commit ranges and no comparable versions cannot be evaluated. No package files or proof-of-concept programs are distributed as part of this database.

## Refreshing data

Stop the server. Run commands from backend with the virtual environment active. Imports are explicit administrative actions. There is no scheduled connection or upload of project information.

To update offline, bring the PyPI all.zip from a trusted machine and run

    python -m r5.update --osv /path/to/all.zip

For an optional online refresh of the public PyPI export, run

    python -m r5.update --download

For an alternative catalog, pass --output followed by its path and set R5_CATALOG before starting the service. Imports build a new file before replacing the target. The CLI requires at least 1,000 usable OSV records to reduce accidental replacement with an incomplete export. Each rebuild replaces any optional overlays. Restart after updating.

## Optional local enrichment

This distribution includes OSV plus the CISA KEV catalog from 18 December 2026 and FIRST EPSS scores from 19 December 2026. The shipped snapshot holds 1,861 KEV records and 430,779 scores. These counts describe the entire imported feeds. A project only sees matching CVE aliases.

To refresh KEV and EPSS while retaining the existing OSV and NVD data, download the dated [CISA catalog JSON](https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json) and [FIRST EPSS gzip CSV](https://epss.cyentia.com/epss_scores-current.csv.gz) on a connected machine. Copy them into the backend directory under the filenames used below. Stop the server, open PowerShell in backend and run

    .\.venv\Scripts\python.exe -m r5.update --feeds-only --kev kev.json --epss epss.csv.gz

Keep both full snapshots and the EPSS metadata line. The updater replaces the feeds together after validation in a staged SQLite copy. The distributed data/SNAPSHOT.json records the shipped revision. The active database metadata appears in Settings after restarting. Rescan to use the new evidence. Existing results keep the recorded snapshot.

For an OSV rebuild including the overlays, pass both feed files on the same update command. The importer joins metadata to matching CVE aliases. These feeds do not create new package matches. Missing data is unknown. Use trustworthy local files and keep track of their publication dates.

    python -m r5.update --osv all.zip --kev kev.json --epss scores.csv.gz --nvd nvd-2025.json.gz

- NVD CVE API 2.0 JSON or a single yearly feed with a vulnerabilities array. Reads status and base scores. Repeat --nvd for additional files. Files are processed one at a time in memory.
- FIRST EPSS CSV with cve and epss columns. A leading comment is allowed.
- CISA KEV JSON with a vulnerabilities array and cveID field.

The optional loaders accept gzip files ending in .gz. The built catalog stores source hashes. Keep original feeds separately for reproducibility.

## Attribution

Ultron X redistributes selected, normalised version metadata and identifiers. It omits narrative details, converts severity vectors to labels when supported and groups aliases at scan time. Upstream authors do not endorse this project. Original records are linked in the JSON findings.

- [CISA Known Exploited Vulnerabilities Catalog](https://github.com/cisagov/kev-data), supplied through CISA’s mirror under [CC0](https://github.com/cisagov/kev-data/blob/develop/LICENSE). The importer keeps CVE, date added, action, product and ransomware status.
- Exploit Prediction Scoring System (EPSS), published by FIRST and the EPSS Special Interest Group. [Data and attribution](https://www.first.org/epss/data). Model v2026.06.15. The importer retains the CVE score and percentile and links them to advisory aliases. The priority rule and ranking policies are local Ultron X decisions.
- [OSV data sources, licenses and download instructions](https://google.github.io/osv.dev/data/)
- [PyPI ecosystem archive](https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip)
- [GitHub Advisory Database](https://github.com/github/advisory-database), [PyPI Advisory Database](https://github.com/pypa/advisory-database) and [OSS-Fuzz](https://github.com/google/oss-fuzz) contributors. Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [OpenSSF Malicious Packages](https://github.com/ossf/malicious-packages) contributors. Modified data under Apache 2.0. License in data/APACHE-2.0.txt.
- [Swagger UI](https://github.com/swagger-api/swagger-ui) 5.36.0 from swagger-ui-dist. License, notices and third-party notices are in r5/swagger. Python distribution licenses accompany the unmodified wheels in wheels/cp312.

## Offline source evidence supplement

The original advisory, KEV and EPSS database stays intact. The additional file `data/evidence.sqlite3` contains facts for 27,805 unique package and OSV source pairs covering the same 26,695 source IDs. Dates and CWE IDs, when reported, come from the [OSV PyPI export](https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip). The above attribution applies to the normalised fields. The supplement used a separate export for metadata. Its SHA-256 is `dfb08dad910d4e32770ab3b558a041416025f46bd2c9787c0a19c4b47adb66ca`. The original snapshot controls version matching. The supplement cannot create package findings.

The supplement also contains the 119 package import mappings from [modules.json](../rules/modules.json) and the local review notes and 31 direct-call rules from [operations.json](../rules/operations.json). A note references its public record by source ID. Follow the corresponding OSV link in a finding to review the published scope. These annotations cover selected advisories. No runtime observation or project-specific outcome is encoded.

Ordinary startup uses the packaged file. To rebuild after a catalogue update, keep the OSV archive, review the rule list against changed advisories, stop the application and run the following in the backend directory.

    .\.venv\Scripts\python.exe tools\build_evidence.py --osv all.zip

Use `--catalog` to match a custom advisory database. The builder verifies the name and source pairs, rejects stale reviews and replaces the output only after a successful build. Keep the data and rules from the same release. Restart and rescan. Verify the status, hashes and counts under `knowledge` in the health endpoint. If the supplement is absent, unreadable or bound to a different OSV snapshot, the original rules remain available and the scan records a warning. A KEV or EPSS refresh alone does not change the OSV binding.
