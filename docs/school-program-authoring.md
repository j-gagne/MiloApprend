# School program authoring contract (schemaVersion 1)

Give this specification and the existing `program.json` to a content author or ChatGPT. Preserve school spelling, accents, punctuation, IDs and explicit segmentation. Do not invent taught units, infer syllables, silently fix school text, or convert a phrase to an artificial word. An authoring specification is not semantic approval: run the application validator before publishing.

## Publication and shared validation

Use a branch and pull request in `j-gagne/MiloApprend-Content`. Do not upload directly to `main`. The required `school-program-validation` status runs this application's pinned validator against the proposed JSON. Errors and exceptions block publication. Warnings are printed individually for review, never silently accepted as new taught content. The workflow executes trusted application code, never scripts from the content PR.

Local equivalent (Node 22+):

```sh
node --experimental-strip-types /path/to/MiloApprend/scripts/validate-school-program.mjs /path/to/program.json
```

The CLI and browser both call `inspectProgramPayload()` → `buildSeedProgram()` → `validateProgram()`. When rules change, update the content workflow's application commit pin through a reviewed PR. Do not copy validators into the content repository.

## Envelope and weeks

- Required: `schemaVersion: 1`, nonempty stable `programId`, nonempty `weeks` array.
- Optional `contentRevision`: nonempty author-assigned release identifier, e.g. `2026-12-10.1`. Change when publishing content; it is not a schema version. The app also computes a content fingerprint, so unchanged/missing revision labels do not hide updates.
- Optional `defaults`: both `activeWeek` and `exerciseScope: { "mode": "all" | "selected-weeks", "selectedWeeks": [] }` are required. All week references must exist. `selectedWeeks` is required even in `all` mode. Parent choices take precedence.
- Each week requires a unique positive integer `number`, string `label`, and arrays `letters`, `syllables`, `toolWords`, `words`, `sentences`. Empty arrays are valid. `graphemes` is optional.
- Introduce each unit once. Reviews reference existing IDs using optional `reviewedUnitIds`; never duplicate introductions or create new IDs for the same existing unit merely to review it.
- No fixed maximum week. Add actual school content and update defaults intentionally; do not auto-populate weeks or numbers.

## Units and references

`letters`, `graphemes`, `syllables`, `toolWords` accept strings or objects with required string `id` and `display`. String IDs are `<type>-<display>` (e.g. `letter-a`, `tool-word-il`). `words` and `sentences` require objects with `id` and `display`.

Optional properties include `audioText` (pronunciation, defaults to display), `enabled` (boolean), `tags` (string array), and `audioAsset` (string or null). Words/sentences may have `imageAsset` with `label` plus `emoji` or `src`. Words may have `readingMode`, `readingSequence`, `segmentations`, `completeWord`; sentences may have `segmentations` and explicit `unitIds`. Words get `text` equal to display by default. If provided, `text` must match display.

IDs are globally unique and stable. `unitId`, `targetId`, reviewed IDs and distractors reference IDs, never audio text. Availability follows the introduction week and enabled status. A known word can contain untaught letters; preserve those as visible literal blocks. Multi-character graphemes are not Spell letters.

## Constructions: required nested fields

Each construction has required `id` and `segments` array. IDs are unique within its target. Optional `availableFromWeek` must exist and cannot precede the target's introduction. Each segment has **exactly one** of:

```json
{ "unitId": "syllable-ma" }
{ "separator": " " }
{ "literal": "t", "note": "Lettre visible non proposée comme réponse." }
{ "literal": "t", "note": "Lettre muette visible non proposée comme réponse.", "silent": true }
```

`note` is a **required nonempty string for every literal, including silent literals**. `silent` is optional and, if present, must equal `true`, never false/null or a string. It marks an occurrence, not the underlying unit. Referenced blocks may also carry `silent: true`.

- `unitId` must refer to a unique, enabled, available letter/grapheme/syllable/word/tool-word.
- Separators contain only whitespace/punctuation and can never be answers.
- Literals remain visible; their warning does not make them learned units or answer choices. A silent block can never be a missing answer.
- Ordered blocks must reconstruct the displayed text according to the application's validation. Preserve phrase spacing and punctuation. Optional `gaps` is a string array of whitespace of length segments + 1; `surface` is a string array of length segments matching the corresponding block graphies. Do not guess either.
- Empty/no construction does not create a completion exercise. A reading page can still use the word.

## Completion variants and distractors

`word.completeWord` is optional. Each entry requires `id`, `segmentationId`, `distractorUnitIds` (string array), and **one** of `missingSegmentIndex` (zero-based integer) or `missingSegmentIndexes` (nonempty array of unique zero-based integers). Do not provide both.

Missing positions must be existing, non-silent `unitId` blocks. At least one available, distinct distractor is required. Distractors must be eligible answer units, must not duplicate an answer's displayed text or one another, and must not match silent block text. No future/disabled/unknown references. Optional `answerPosition` is an integer from zero through distractor count; optional `availableFromWeek` must be valid; `enabled` is boolean; `order` integer. Repeated answers have separate occurrences in the game, not duplicate distractor definitions.

The application derives standard automatic variants from valid constructions. Do not persist those automatic entries. An invalid explicit configuration is not permission to invent replacement content.

## Audio sequence versus construction

These are independent. `readingMode: "whole"` reads the whole word slowly. `"segmented"` without `readingSequence` attempts the complete valid construction. A non-silent non-punctuation literal prevents this automatic segmented audio. An explicit `readingSequence` is a nonempty array of `{ "text": "..." }` or `{ "unitId": "..." }`, optionally with `silent: true`; choose exactly one field per step and use nonempty text/IDs. References must exist and be available. Invalid explicit sequences are not silently replaced with construction audio.

## Je lis definitions

Optional `readingExercises` arrays at root and in weeks concatenate. IDs must be unique and start `reading:` or `reading-`. Each definition has an `id`, optional boolean `enabled`, and a `targetId` or nonempty `displayedUnits`. Each displayed unit requires `unitId`; optional `range: [start, end]` uses Unicode character offsets into a Sentence. Optional nonempty `segmentUnitIds` consists of ID strings or `{ "unitId": "...", "silent": true }` references. Pieces must match the displayed text; their grouping belongs to the exercise, not the shared word's construction/audio sequence. All targets must be available in the session scope.

## Mathematics

Optional week `mathematics: { "numbers": [...] }`: unique nonnegative safe integers, each introduced in exactly one week globally. Never infer intervening numbers. Reading arrays remain required even for math-only weeks.

Optional `mathExercises` at root/in weeks concatenate. Unique stable `math:` IDs; optional boolean `enabled`:

- `ORDER_NUMBERS`: explicit `sequence`, at least two consecutive increasing integers.
- `MISSING_NUMBER`: explicit `sequence`, at least three consecutive increasing integers, valid zero-based `missingIndex`, and `distractors`.
- `HEAR_NUMBER`: `target` and `distractors`.

Distractors must be nonempty, distinct, and exclude the correct answer. Every number, including fixed members and distractors, must have been introduced and be within effective active-week/scope rules. A definition's placement in a week grants no additional eligibility.

## Before proposing an update

1. Preserve existing IDs/content; add only school-sourced units and explicit blocks.
2. Run the shared CLI against the **entire** resulting JSON, not just new weeks.
3. Fix errors without suppressing diagnostics or inventing pedagogy. Review every new warning against the previous revision.
4. Open a PR and wait for the required validation status. Merge only the checked revision. Existing user progress and Parent overrides are not part of this file.
