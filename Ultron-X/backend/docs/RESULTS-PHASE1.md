# Build verification for Ultron X 0.1.0

Checked on 19 December 2026 using Linux x86-64 and CPython 3.12.16. The results below apply to this build environment and the included OSV data revision beginning 7a12332fc4c6. All numbers are measured unless described as limits.

## Checks completed

| Check | Result |
| --- | --- |
| ZIP integrity | Passed CRC checks and extracted into a fresh directory |
| Offline installation | A new virtual environment installed the bundled packages with --no-index. pip check found no broken requirements. |
| Automated backend tests | 42 passed, 0 failed in 0.98 seconds in the extracted release |
| Live HTTP checks | Four multipart uploads completed. Event replay, JSON, component inventories and history deletion passed. |
| Local Swagger | Headless Chromium submitted the pinned ZIP and received HTTP 202. The browser observed no page errors or external requests. |
| Snapshot | Imported local OSV data and separately tested an explicit online refresh into another file. Both produced the same source digest and revision. |
| Optional enrichment | NVD, EPSS and KEV join logic tested on small synthetic fixtures. Actual full enrichment files are not bundled. |
| Archive protection | Tests cover traversal, links, duplicate paths, compressed manifest limits, invalid ZIPs and excessive upload size. |
| State management | Cancellation, queue saturation, restart recovery, persistent history, unchanged files and changed versions tested. |
| Windows wheel set | Windows x64 CPython 3.12 package resolution passed pip's offline cross-platform dry run. All 29 packaged wheels across both platforms passed checksum validation. |

## Sample API results

Worker times exclude file upload and queue wait. They include the initial input read, manifest parsing, data lookup and progress updates. The final SQLite result write and HTTP transfer are excluded.

| Sample | Worker time | Package entries | Version matches |
| --- | ---: | ---: | ---: |
| 01-pinned | 16 ms | 1 | 3 |
| 02-transitive | 22 ms | 5 | 15 |
| 03-unresolved | 9 ms | 3 | 0 |
| 04-alternate | 12 ms | 1 | 1 |

The third project had no exact versions, so all three entries were unresolved. [Example JSON](example-result.json) is an actual local scan of the second ZIP. The application does not read this file.

## Volume check

The synthetic size test used a 12,877,873-byte ZIP with 100,000 entries. One entry was a dependency manifest and 99,999 were small source placeholders. The measured times were 1,492.0 ms, 1,253.6 ms and 1,289.2 ms, for a median of 1,289.2 ms. This checks ZIP selection and package lookup only. It is not evidence of deep source analysis speed.

## Still to verify

- Native Windows setup, launch scripts, browser behaviour and performance on the presentation laptop.
- Multi-gigabyte ZIP64 projects, many real-world lockfiles, sustained parallel load and independent security review.
- Full-size optional enrichment imports. Run the included examples again if the advisory snapshot changes.

Function reachability, risk assessment, testing users' applications, remediation comparisons, AI explanations and the product UI belong to later milestones. This release does not implement those stages.
