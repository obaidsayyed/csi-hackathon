# Interpreting the coverage upgrade

Submit the original project again to collect current evidence. Prior history remains as recorded. The additional reference project is in `examples/catalogue/product-catalogue.zip`. Its contents were copied unchanged. Use the ZIP picker for static analysis. The original 07 and 08 examples remain available for Docker verification.

## How to read the results

Open **Details** in Studio or **Findings** in World. Filter unknown findings by their primary reason. Select a finding to see the expected operation, locations, evidence limits and next review step. Open **Source coverage** for totals and packages. Search by operation, advisory, parent, filename or setting.

A rule can exist even if a path is unknown. The original 13 mappings and 31 direct rules are joined by 24 positive-only rules in backend/r5/operation_rules.py. The new rules require an exact match to an existing Pillow OSV source and operation area in the offline supplement. They use the same version matcher and catalogue fingerprint as the existing direct rules. A new supplement or different snapshot may change which rules activate.

- For 21 image input mappings the worker requires one explicit input format at Image.open and a matching load or seek on that receiver. A filename, save, unrelated image or unrestricted open cannot meet that requirement. A match is evidence of a public API path. It cannot establish the file structure, native codec, configuration or runtime trigger.
- Two filtering mappings require a constructed RankFilter passed to an image's filter method. A morphology mapping requires an identified MorphOp and image argument.
- Coverage is intentionally partial. A miss on any positive-only rule stays unknown. A supported call never establishes exploitation. Advisory severity, contextual priority and the original reachability verdict remain distinct.
- The analyzer follows simple functions returned by a wrapper, transparent import-only re-exports, ordinary instance methods on plain classes with implicit constructors, and possible iterations of eager comprehensions. It skips deferred generators and unsupported dynamic calls. Descriptors, inheritance, plugins, complex control flow and library internals remain limits.
- Each package has a bounded sample of up to two imports, twelve calls and four settings. Recorded options include selected HTTP booleans, a recognised certifi bundle argument and some explicit format identifiers. URLs, arbitrary keyword strings and header values are excluded from this option evidence. A code sample is not a complete execution trace.
- Source totals distinguish included files, tests and setup files, incomplete parsing, files outside worker runs and ingestion omissions. Counts of graphs and limitations describe analysis activity. They cannot be used as a percentage of executable code covered.

## Parent evidence

Inventory roles continue to follow submitted manifests. The scanner labels a plain list of resolved packages as declared unless stronger project metadata is supplied. A submitted dependency edge takes precedence over a pip-compile via comment, followed by optional release metadata. Only unambiguous names in a single directory qualify for supporting links. Hints require pinned versions on both sides. Each inventory row shows up to twelve parents. A finding includes up to three parent links and four sampled parent calls with options when the parent also has call evidence in the scan. No version or package is synthesized.

For a stronger record, include a matching lock or pip-inspect.json with the application. Hints do not change the solver, trusted SBOM edges or reachability. For example, the observation that a request passes a certificate bundle path does not establish what certificate the service presented.

## Offline reference sources

Existing rule conditions and advisory references remain in backend/rules/operations.json and the SQLite supplement. Additional routes are keyed by the same individual OSV source IDs. API references for maintainers include [Pillow image operations](https://pillow.readthedocs.io/en/stable/reference/Image.html), [formats](https://pillow.readthedocs.io/en/stable/handbook/image-file-formats.html), [filters](https://pillow.readthedocs.io/en/stable/reference/ImageFilter.html) and [morphology](https://pillow.readthedocs.io/en/stable/reference/ImageMorph.html).

The two starter dependency profiles in backend/r5/relations.py cover [Requests 2.32.3](https://pypi.org/project/requests/2.32.3/) and [ReportLab 4.3.1](https://pypi.org/project/reportlab/4.3.1/). See the [packaged lock](https://sources.debian.org/src/mkdocs-print-site-plugin/2.8-2/uv.lock) and [distribution metadata](https://github.com/deepin-community/python-reportlab/blob/master/PKG-INFO). Profiles record possible parent names for these exact releases only. They do not resolve extras, environment markers, modified builds or actual installations. The app never fetches these references during analysis.
