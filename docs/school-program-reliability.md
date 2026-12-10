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
