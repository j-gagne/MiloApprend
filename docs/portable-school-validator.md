# Portable school program validator

Requires **Node.js 22 or newer**. The single `milo-school-validator.mjs` file contains the application's actual validation, builder and playable-catalog modules. No network, npm installation, TypeScript loader, browser or other files are needed at execution time. Inputs are read only; the tool does not publish anything.

```sh
node milo-school-validator.mjs program.json --output report.json
node milo-school-validator.mjs program.json --previous previous-program.json --output report.json
node milo-school-validator.mjs --version
```

Omit `--output` to print JSON to stdout. Exit status: **0** valid (warnings permitted), **1** invalid content or JSON, **2** usage, file-access or internal failure. A previous revision's semantic errors appear separately and do not change whether the candidate passes. Invalid previous JSON returns 1 because comparison could not run. Never interpret missing/incomplete comparison as proof of compatibility.

Upload the bundled file, current `program.json`, and `school-program-authoring.md` to ChatGPT. Ask it to retain the original JSON as `previous-program.json`, run this tool on its proposed update with `--previous`, inspect errors, newly introduced warnings and compatibility changes, and return the validated JSON plus report. A runtime with Node.js and file execution is required; uploading alone does not execute validation.

## Reading the report

- `validation` preserves the application's severity, code, path and message unchanged. `locations` adds exact JSONPath and RFC 6901 JSON Pointer source addresses. `exists: false` identifies a missing property. `locationPrecision: related-container` means the application diagnosed a derived property or a whole structure; the location identifies the relevant source container, not an invented offending leaf. `unresolved` explicitly means no reliable source mapping was possible. Duplicate identities may have multiple locations. JSON syntax errors identify the document root and retain Node's parse message.
- `comparison.warningComparison` distinguishes introduced/resolved/unchanged warnings by the exact application diagnostic tuple. It is unavailable if either revision cannot complete semantic validation. Diagnostics using array indexes may change when definitions are reordered; inspect their source locations before treating these as pedagogical changes.
- `comparison.added`, `removed` and `modified` compare weeks, units, explicit reading/math exercises, math numbers and review references. Modified units include field-level before/after values and source locations. Duplicate identities are reported as ambiguous rather than paired arbitrarily. ID rename candidates are suggestions, never proof or automatic remapping; an ID and display changed together can appear only as removal/addition. No content is rewritten.
- `eligibility.configured` uses the actual application defaults and exercise scope, with no Parent overrides. `byActiveWeek` shows cumulative eligibility at each known week with scope `all`. Each snapshot groups playable completion exercises and whole-word reading eligibility by introduction week. Counts enumerate catalogs, not randomized session sizes. Whole-word reading means an actual playable page displaying one word with one non-silent segment. Reading and completion are independent: an unconfirmed construction may prevent completion while allowing whole-word reading. Semantic-invalid programs have provisional eligibility reports; structurally invalid programs have no eligibility report.
- `validator` identifies the application commit, package version and bundled source SHA-256 hashes. `manifest.json` also hashes the executable and authoring specification. These hashes provide provenance/integrity checks, not a digital signature.

Warnings are not suppressed or automatically corrected. Review new warnings and intended removals/changes with the school's source content. Existing warnings do not authorize inventing segmentation or changing silent markers.

Configured catalog diagnostics are deduplicated in `eligibility.catalogIssues`; `configured.catalogIssueIndexes` references that list (zero-based). Per-week projections summarize catalog exclusions as `catalogIssueCounts` by severity/code, including expected exclusions of future content at earlier weeks. These must not be confused with publication errors in `validation`, which are always reported in full. Compact per-week entries list exercise and target IDs; the configured snapshot retains details and source locations. To obtain detailed catalog exclusions for a particular active week, validate a separate copy with that week in `defaults.activeWeek`.

**GitHub CI remains the authoritative publication gate.** This package is an immutable snapshot, not an automatically updated validator. Regenerate it whenever the application validator changes; compare its application commit with the content repository's pinned validator revision before authoring. Local success cannot bypass protected-branch checks.

## Maintainer build and tests

In the application checkout with its normal development dependencies installed:

```sh
node scripts/build-school-validator.mjs
node --experimental-strip-types --test tests/portable-school-validator.test.mjs
```

Output: `artifacts/school-program-validator/`. The builder uses esbuild already installed with Vite, bundles the application modules unchanged, rejects dirty/untracked application source, and verifies that remaining imports are Node built-ins only. Reporting, comparison and source-location mapping are separate tooling, not a second implementation of validation rules. The generated `.mjs` can be distributed alone; the folder also contains these instructions, the authoring specification and a provenance manifest.
