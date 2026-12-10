import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { schoolPayload } from './fixtures/school-payload.ts';
import { silentWeek } from './fixtures/silent-program.ts';
import { inspectProgramPayload } from '../src/content/program-input.ts';
import { createContentRepository } from '../src/content/repository.ts';
import { createContentService } from '../src/content/service.ts';
import { getCompleteWordChallenges } from '../src/game/complete-word-content.ts';
import { inspectForReport, compareRevisions, eligibilityReport } from '../scripts/school-program-report.mjs';

const root = resolve(import.meta.dirname, '..');
const networkGuard = 'data:text/javascript,' + encodeURIComponent(`
  import net from 'node:net'; import http from 'node:http'; import https from 'node:https';
  import tls from 'node:tls'; import dgram from 'node:dgram'; import dns from 'node:dns';
  import { syncBuiltinESMExports } from 'node:module';
  const denied = () => { throw new Error('NETWORK_DISABLED_FOR_OFFLINE_TEST'); };
  globalThis.fetch = denied; globalThis.WebSocket = denied;
  net.Socket.prototype.connect = denied; net.connect = denied; net.createConnection = denied;
  http.request = denied; http.get = denied; https.request = denied; https.get = denied;
  tls.connect = denied; dgram.createSocket = denied; dns.lookup = denied; dns.resolve = denied;
  syncBuiltinESMExports();
`);
let isolated;
before(() => {
  const built = spawnSync(process.execPath, ['scripts/build-school-validator.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  isolated = mkdtempSync(join(tmpdir(), 'milo-offline-validator-'));
  copyFileSync(join(root, 'artifacts/school-program-validator/milo-school-validator.mjs'), join(isolated, 'milo-school-validator.mjs'));
});
after(() => {
  // Only remove the exact newly-created temporary folder, never a repository/worktree.
  assert.ok(isolated.startsWith(join(tmpdir(), 'milo-offline-validator-')));
  rmSync(isolated, { recursive: true, force: true });
});
const original = issue => Object.fromEntries(Object.entries(issue).filter(([key]) => !['locations', 'locationPrecision'].includes(key)));
function run(payload, previous, extra = []) {
  writeFileSync(join(isolated, 'program.json'), typeof payload === 'string' ? payload : JSON.stringify(payload));
  if (previous !== undefined) writeFileSync(join(isolated, 'previous.json'), typeof previous === 'string' ? previous : JSON.stringify(previous));
  // The guard blocks network APIs; Node permissions separately deny processes/addons/writes.
  const result = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${isolated}`,
    '--import', networkGuard,
    'milo-school-validator.mjs', 'program.json', ...(previous === undefined ? [] : ['--previous', 'previous.json']), ...extra],
  { cwd: isolated, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' } });
  return { ...result, report: result.stdout ? JSON.parse(result.stdout) : undefined };
}

test('single-file execution in an isolated folder matches application diagnostics without installation or network', () => {
  const guardCheck = spawnSync(process.execPath, ['--import', networkGuard, '-e', "fetch('https://example.invalid')"], { encoding: 'utf8' });
  assert.notEqual(guardCheck.status, 0);
  assert.match(guardCheck.stderr, /NETWORK_DISABLED_FOR_OFFLINE_TEST/);
  const payload = schoolPayload();
  const result = run(payload);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.report.validation.issues.map(original), inspectProgramPayload(payload).issues);
  assert.equal(result.report.validation.warnings, 14);
  assert.equal(readdirSync(isolated).some(name => name === 'node_modules' || name === 'package.json'), false);
  assert.equal(result.report.validator.applicationCommit.length, 40);
  assert.ok(result.report.validator.sourceHashes['src/content/validation.ts']);
  const manifest = JSON.parse(readFileSync(join(root, 'artifacts/school-program-validator/manifest.json')));
  assert.ok(manifest.externalImports.every(name => name.startsWith('node:')));
  assert.equal(createHash('sha256').update(readFileSync(join(isolated, 'milo-school-validator.mjs'))).digest('hex'), manifest.bundleSha256);
});

test('eleven missing literal notes produce exact missing-property paths and no playable report', () => {
  const payload = schoolPayload();
  for (const week of payload.weeks.slice(3)) delete week.words[0].segmentations[0].segments[1].note;
  const { status, report } = run(payload);
  assert.equal(status, 1);
  assert.equal(report.validation.errors, 11);
  assert.equal(report.eligibility.status, 'unavailable');
  assert.equal(report.validation.issues[10].locations[0].jsonPath, '$.weeks[13].words[0].segmentations[0].segments[1].note');
  assert.equal(report.validation.issues[10].locations[0].exists, false);
  assert.deepEqual(report.validation.issues.map(original), inspectProgramPayload(payload).issues);
});

test('semantic source mapping supports dotted IDs and weekly/root flattened exercise definitions', () => {
  const payload = schoolPayload(1);
  payload.weeks[0].words[0].id = 'word.a/é~';
  payload.weeks[0].words[0].segmentations[0].id = 'main.dot';
  payload.weeks[0].words[0].completeWord[0].segmentationId = 'main.dot';
  payload.weeks[0].mathExercises = [{ id: 'math:weekly', type: 'HEAR_NUMBER', target: 9, distractors: [8] }];
  payload.mathExercises = [{ id: 'math:root', type: 'HEAR_NUMBER', target: 7, distractors: [6] }];
  const report = inspectForReport(payload).validation;
  assert.ok(report.issues.some(i => i.code === 'unconfirmed-segment' && i.locations[0].jsonPointer === '/weeks/0/words/0/segmentations/0/segments/1'));
  assert.ok(report.issues.some(i => i.path === 'mathExercises[0]' && i.locations[0].jsonPointer === '/weeks/0/mathExercises/0'));
  assert.ok(report.issues.some(i => i.path === 'mathExercises[1]' && i.locations[0].jsonPointer === '/mathExercises/0'));
});

test('comparison detects added warnings, removals, possible ID changes and exact modified fields', () => {
  const previous = schoolPayload(2), current = schoolPayload(3);
  current.weeks[0].words[0].audioText = 'prononciation';
  current.weeks[1].words[0].id = 'renamed-word';
  const comparison = compareRevisions(previous, current);
  assert.equal(comparison.warningComparison.unchangedCount, 1);
  assert.equal(comparison.warningComparison.introduced.length, 2);
  assert.equal(comparison.warningComparison.resolved.length, 1);
  assert.equal(comparison.removed.units[0].id, 'word-2');
  assert.ok(comparison.idChangeCandidates.some(i => i.oldId === 'word-2' && i.newId === 'renamed-word' && !i.confirmedRename));
  assert.equal(comparison.modified.units[0].changes[0].currentLocation.jsonPath, '$.weeks[0].words[0].audioText');
  assert.equal(comparison.modified.units[0].changes[0].previousLocation.exists, false);
  assert.equal(comparison.added.weeks[0].id, 3);
});

test('invalid previous structures do not imply resolved or introduced warnings', () => {
  const previous = schoolPayload(1);
  delete previous.weeks[0].words[0].segmentations[0].segments[1].note;
  assert.equal(compareRevisions(previous, schoolPayload(2)).warningComparison.status, 'unavailable');
});

test('catalog totals match actual application and selected scope while cumulative week projections use all', () => {
  const payload = schoolPayload(3);
  payload.defaults.exerciseScope = { mode: 'selected-weeks', selectedWeeks: [3] };
  const inspected = inspectProgramPayload(payload);
  const service = createContentService(createContentRepository(inspected.program));
  const report = eligibilityReport(payload);
  assert.equal(report.configured.completionExerciseCount,
    getCompleteWordChallenges(service).challenges.filter(i => i.introducedInWeek === 3).length);
  assert.equal(report.configured.wholeWordReadingTargetCount, service.getReadingExercises().exercises.length);
  assert.deepEqual(report.byActiveWeek.map(s => s.wholeWordReadingTargetCount), [1, 2, 3]);
  assert.ok(report.configured.catalogIssueIndexes.every(i => report.catalogIssues[i]));
  assert.ok(report.byActiveWeek.every(s => s.catalogIssueCounts));
});

test('segmented replacements are not reported as whole-word pages; semantic-invalid exercises stay excluded', () => {
  const payload = { schemaVersion: 1, programId: 'silent', weeks: [structuredClone(silentWeek)],
    defaults: { activeWeek: 1, exerciseScope: { mode: 'all', selectedWeeks: [] } } };
  const report = eligibilityReport(payload);
  const words = report.configured.byIntroductionWeek[0].wholeWordReading;
  assert.equal(words.find(w => w.unitId === 'word-rue').eligible, false);
  assert.equal(words.find(w => w.unitId === 'word-nid').eligible, true);
  const invalid = schoolPayload(1);
  invalid.weeks[0].words[0].completeWord[0].missingSegmentIndex = 1;
  const checked = run(invalid);
  assert.equal(checked.status, 1);
  assert.ok(!checked.report.eligibility.configured.byIntroductionWeek[0].completionExercises.some(e => e.id === 'word-1:initial'));
});

test('syntax errors, malformed nested content and usage failures have structured output and meaningful status', () => {
  const syntax = run('{');
  assert.equal(syntax.status, 1);
  assert.equal(syntax.report.validation.issues[0].code, 'invalid-json');
  for (const value of [null, 42, { literal: 't' }, { unitId: {} }]) {
    const payload = schoolPayload(1);
    payload.weeks[0].words[0].segmentations[0].segments[1] = value;
    const result = run(payload);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.report.validation.errors > 0);
  }
  const badPrevious = run(schoolPayload(1), '{');
  assert.equal(badPrevious.status, 1);
  assert.equal(badPrevious.report.comparison.status, 'unavailable');
  const usage = run(schoolPayload(1), undefined, ['--unknown']);
  assert.equal(usage.status, 2);
  assert.equal(JSON.parse(usage.stderr).failure.code, 'tool-error');
});

test('input files remain unchanged and output cannot alias an input', () => {
  const payload = schoolPayload(1);
  const serialized = JSON.stringify(payload);
  const blocked = run(payload, undefined, ['--output', './program.json']);
  assert.equal(blocked.status, 2);
  assert.equal(readFileSync(join(isolated, 'program.json'), 'utf8'), serialized);
  const result = spawnSync(process.execPath, ['milo-school-validator.mjs', 'program.json', '--output', 'report.json'], { cwd: isolated, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(isolated, 'program.json'), 'utf8'), serialized);
  assert.equal(JSON.parse(readFileSync(join(isolated, 'report.json'))).validation.valid, true);
});
