# School program reliability — December 2026

## Phase 1 content audit

Source before repair: `MiloApprend-Content@3f85355f4b3aa68d06a09434fe36b7f903689d92`.
Comparison baseline: `85154e9968763bd650659ad505840f10fcc052c4`, immediately before weeks 12–14.

The repair adds exactly eleven `note` properties to existing silent literals. A parsed deep comparison after removing only those additions equals the original JSON. IDs, displays, construction blocks, silent markers, defaults and all other fields remain unchanged.

The complete repaired program passes the actual shared application validator with zero errors and 91 warnings. [The full audit](school-program-warning-audit.json) records every exact diagnostic, existing/new classification, target week, and number of playable completion variants with active week 14 and scope all.

| Warnings | Existing | New | Total |
| --- | ---: | ---: | ---: |
| Visible unconfirmed segments | 43 | 47 | 90 |
| Word without construction | 1 | 0 | 1 |

New segment warnings: week 12 = 5, week 13 = 13, week 14 = 29. Eleven of these are the now documented silent literals; the other 36 are existing visible unconfirmed pieces in the newly uploaded weeks. This repair adds explanatory metadata, not learned units. Twenty-seven diagnostics still exactly match the existing startup audit list; that list was not expanded. All warnings remain available through validation and Parent loading diagnostics.

Warnings concern 66 distinct words. Of those, 46 still have at least one playable completion variant: confirmed referenced blocks can be missing while literal blocks stay visible. Twenty have no playable completion with the current constructions: animal, pomme, mardi, dormir, feuille, couleur, dodu, château, marteau, courir, brun, cactus, queue, dent, blanc, flamant, serpent, dans, sentir, vent. `animal` is the unchanged word-without-construction warning. None of these warnings removes the week or the word from Parent. Whole-word Je lis pages remain independently available. A non-silent literal blocks automatic segmented audio; explicit whole-word reading is independent. Silent literals never become missing answers or distractors matching their text.

## Runtime policy

The shared `inspectProgramPayload` checks unknown nested JSON before building, then runs `validateProgram`. Structural failures return severity/code/path/message diagnostics. Semantic reading/exercise errors retain the existing runtime catalog filtering policy; publication CI rejects all errors. The last-good cache only accepts programs with zero errors (warnings are retained), revalidates on load, and never overwrites progress or Parent settings. A cache write failure is nonfatal and visible in Parent. Network/HTTP/JSON/structural failures use the validated local copy before the embedded fallback. No service worker is added.

`schemaVersion` remains 1. Optional `contentRevision` is a human-readable release label; an automatic non-security fingerprint is also displayed. The fetch date refers to the last successful remote fetch of the displayed copy. It is not a publication timestamp. Startup/retry use no-store and the existing timeout. Parent diagnostics expose actual source, loaded weeks, fetch date, revision/fingerprint, fallback reason, cache warnings and full diagnostics.

## Validation evidence

Phase 1: new loader/cache tests pass; browser tests cover missing-note fallback and repair/retry, offline cached reload, and a response arriving after entering a Parent editor. Typecheck and production build pass. Playwright Chromium/FFmpeg/headless dependencies were installed; browser tests use the repository's Chrome configuration at 390 × 844.

The full starting suite has 374 tests with 34 failures (340 pass), independently reproduced in an untouched worktree at `b692b05f4afb6e67c6ca94d25b0ed76e2633e4ed`. With Phase 1's six new unit tests, 346 of 380 pass; the same 34 test names fail, with no newly failing test. These old content-count/default assumptions are outside this change.

## Publication gate and live verification

[Content repair PR #1](https://github.com/j-gagne/MiloApprend-Content/pull/1) passed the required status before merging at `6a697329291a245c7d621c2c8d4c6b0116e1c4b6`. The canonical raw main URL was then fetched and validated again: 14 weeks, defaults 14/all, zero errors, 91 warnings. The original, unchanged application loader also accepted that response. Deep comparison with the original publication confirms exactly eleven added notes and no other content changes.

[Negative probe PR #2](https://github.com/j-gagne/MiloApprend-Content/pull/2) deliberately omitted one note. Its required status failed with `invalid-literal` at `weeks[12].words[7].segmentations[0].segments[2].note`; it was closed without merging.

Content `main` requires a pull request, an up-to-date branch, and `school-program-validation` from the GitHub Actions application. Enforcement includes administrators; force pushes and deletion are disabled. The workflow is loaded from the trusted base branch and fetches only the proposed JSON via the API. It never executes PR scripts. It downloads the immutable application validator archive, so no validator implementation is copied into the content repository.

Bootstrap notes: GitHub's public-repository event policy initially prevented `pull_request_target`; an allow policy now targets only `.github/workflows/validate-program.yml`. The first checkout also encountered the application's pre-existing `.tmp/silent-content` gitlink without a `.gitmodules` URL. The workflow was corrected to download the trusted source archive. Administrator enforcement was temporarily disabled only to install this workflow-only bootstrap repair, immediately restored, and verified before the content PR merged. No new program content was published during that maintenance interval.

## Phase 2 settings and safe refresh

Parent settings expose independent school/manual choices for active week and exercise scope. Absence of the existing optional field means follow school defaults; a present field remains a manual override. Selecting automatic deliberately removes only that override. Selecting manual snapshots the current effective value. Clicking an individual week or scope control also makes that choice manual. No migration or new Parent key is needed, and inherited defaults are never written on startup/refresh.

Refresh is permitted at Home and Parent Aperçu/Réglages when no editor is open or dirty. Programme, Exercices and Test audio are conservatively excluded, as are all game, reading, math, reward, Collection and character screens. Returning to a visible page or a persisted browser page requests refresh. Requests while busy wait for an idle screen. If a request already in flight finishes after an editor/session opens, its result waits until idle. The current selected session is never regenerated by refresh. A failed later fetch cannot downgrade a newer in-memory program to an older cache if a previous cache write failed.

The existing Parent merge remains authoritative. Custom weeks/units/exercises, math overrides, constructions, activations, pronunciations and reading configuration survive. Progress, reward cycles, completed session IDs and Collection remain in their original storage. No browser reset or PWA reinstall is required.

## Final checks and remaining limits

- Portable-validator review: all 44 targeted tests pass (including nine offline-package regressions), the ten browser update regressions pass again, and typecheck/build pass. The repaired content still validates with zero errors and 91 warnings. The package bundles the same application modules, with reporting/comparison code only; see [portable execution and regeneration instructions](portable-school-validator.md). Generated bundles, manifests, reports, ZIP files and local scratch checkouts are excluded from commits by scoped ignore rules.
- Typecheck and production build pass.
- Targeted loader/defaults/Reading tests: 35 passed.
- Ten browser update regressions pass on Chrome, 390 × 844. Coverage includes exact missing-note recovery, offline cache/date, late editor/session responses, visibility refresh, automatic/manual choices over weeks 14→15→16, unchanged Parent data and full reward/Collection progress, reading/math sessions, and unavailable cache writes.
- Full unit suite: 381 tests, 347 passed, the same 34 pre-existing failures; no new failing test names.
- Broader Parent browser check: 14/19 passed (including the initial three new loading cases). The five failures in old Parent drafts/reading-editor tests reproduce unchanged on the starting commit (11/16 pass there). These tests wait for obsolete `JOUER` navigation or expect Home after Parent draft restoration. They were not rewritten outside this task.
- The accidental `.tmp/silent-content` gitlink (introduced in `91d8a48` without a `.gitmodules` mapping) was removed from application tracking during the portable-validator review. The local checkout and its uncommitted content were preserved; `/.tmp/` is now ignored. This removes the invalid submodule reference from future checkouts. Application changes remain on the draft review branch; deployment was not triggered.
- Deployment impact was checked against the workflow and GitHub history: the Pages workflow uses checkout without recursive submodules, and the latest main run (`43427550416`, commit `b692b05`) completed successfully, including checkout and deployment. The gitlink was therefore not blocking that Pages workflow, but `git submodule status` failed locally and submodule-aware consumers could fail (as the earlier content CI bootstrap did). Removing the stray gitlink fixes that repository defect without changing deployment triggers.
- A first-ever offline visit has no validated remote cache and must use the bundled fallback. Browser storage refusal/quota prevents persistent last-good caching; the current in-memory program still remains usable. This is a content cache, not an offline app-shell/service-worker implementation.
- Explicit Parent overrides intentionally keep limiting future sessions until changed or switched to school defaults. Newly loaded weeks still appear in Parent. Refresh also respects deliberately disabled units/exercises.
- GitHub's raw-content CDN can briefly serve the preceding revision; `no-store` cannot force every upstream edge to update instantly. Verification of the repaired canonical URL succeeded after propagation. Physical installed-iPhone lifecycle/audio behavior remains a device check; browser tests simulate speech and visibility events.
