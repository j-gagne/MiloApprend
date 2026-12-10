import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectProgramPayload } from '../src/content/program-input.ts';
import { loadSchoolProgram } from '../src/content/remote-program.ts';
import { createProgramCache, PROGRAM_CACHE_KEY } from '../src/services/program-cache.ts';
import { getCompleteWordChallenges } from '../src/game/complete-word-content.ts';
import { createContentService } from '../src/content/service.ts';
import { createContentRepository } from '../src/content/repository.ts';
import { validateSegmentation } from '../src/content/validation.ts';
import { schoolPayload } from './fixtures/school-payload.ts';

const respond = (value: unknown): typeof fetch => async () => Response.json(value);
function memory() {
  const values = new Map<string, string>();
  const cache = createProgramCache(() => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }));
  return { values, cache };
}
test('silent literal without note gives exact structured diagnostic; repaired fourteen weeks load', async () => {
  const payload = schoolPayload();
  const word = payload.weeks[13].words[0];
  delete (word.segmentations[0].segments[1] as { note?: string }).note;
  const checked = inspectProgramPayload(payload);
  assert.equal(checked.program, undefined);
  assert.ok(checked.issues.some(i => i.code === 'invalid-literal' && i.path === 'weeks[13].words[0].segmentations[0].segments[1].note'));
  const failed = await loadSchoolProgram({ fetcher: respond(payload) });
  assert.equal(failed.source, 'bundled');
  assert.match(failed.fallbackReason!, /segments\[1\].note/);
  const good = await loadSchoolProgram({ fetcher: respond(schoolPayload()) });
  assert.equal(good.source, 'remote');
  assert.equal(good.weeks.length, 14);
  assert.equal(good.program.defaults?.activeWeek, 14);
});
test('malformed nested JSON never reaches typed semantic validators', () => {
  for (const value of [null, 42, {}, { literal: 't' }, { unitId: 'a', literal: 'a' }, { literal: 't', note: 7 }, { separator: {} }]) {
    const payload = schoolPayload();
    Reflect.set(payload.weeks[13].words[0].segmentations[0].segments, 1, value);
    assert.ok(inspectProgramPayload(payload).issues.some(i => i.severity === 'error'));
  }
  for (const field of ['segmentations', 'completeWord', 'audioText', 'readingSequence', 'imageAsset']) {
    const payload = schoolPayload();
    Reflect.set(payload.weeks[13].words[0], field, 42);
    assert.equal(inspectProgramPayload(payload).program, undefined);
  }
  const image = schoolPayload();
  Reflect.set(image.weeks[13].words[0], 'imageAsset', { label: 'Invalid mixed image', src: '/image.svg', emoji: {} });
  assert.equal(inspectProgramPayload(image).program, undefined);
});
test('ambiguous shared IDs cannot become playable Reading targets or referenced segments', () => {
  const payload = schoolPayload();
  payload.weeks[13].words[0].id = 'word-1';
  const checked = inspectProgramPayload(payload);
  assert.ok(checked.issues.some(i => i.code === 'duplicate-id'));
  const catalog = createContentService(createContentRepository(checked.program!)).getReadingExercises();
  assert.ok(catalog.issues.some(i => i.code === 'invalid-reading-exercise'));
  assert.ok(!catalog.exercises.some(exercise => exercise.targetId === 'word-1'));
});
test('invalid silent answer and malformed literal cannot become playable', () => {
  const payload = schoolPayload();
  payload.weeks[13].words[0].completeWord[0].missingSegmentIndex = 1;
  const checked = inspectProgramPayload(payload);
  assert.ok(checked.issues.some(i => i.code === 'silent-answer'));
  const service = createContentService(createContentRepository(checked.program!));
  assert.ok(!getCompleteWordChallenges(service).challenges.some(c => c.id === 'word-14:initial'));
  const target = checked.program!.units.find(u => u.id === 'word-14');
  assert.ok(target?.type === 'word');
  Reflect.deleteProperty(target.segmentations[0].segments[1], 'note');
  assert.ok(validateSegmentation(checked.program!, target, target.segmentations[0], 14).some(i => i.code === 'invalid-literal'));
  assert.ok(!getCompleteWordChallenges(service).challenges.some(c => c.wordId === target.id));
});
test('last-good cache survives HTTP/JSON/structural failures without touching other data', async () => {
  const { values, cache } = memory();
  values.set('milo-apprend.parent.v1', 'parent'); values.set('milo-apprend.progress.v1', 'progress');
  const now = () => new Date('2026-12-10T12:00:00Z');
  const good = await loadSchoolProgram({ fetcher: respond(schoolPayload()), cache, now });
  for (const fetcher of [async () => new Response('', { status: 503 }), async () => new Response('{'), respond({})]) {
    const failed = await loadSchoolProgram({ fetcher, cache });
    assert.equal(failed.source, 'last-good'); assert.equal(failed.weeks.length, 14);
    assert.equal(failed.lastSuccessfulFetch, good.lastSuccessfulFetch);
    assert.equal(failed.fingerprint, good.fingerprint);
    assert.ok(failed.fallbackReason);
  }
  assert.equal(values.get('milo-apprend.parent.v1'), 'parent'); assert.equal(values.get('milo-apprend.progress.v1'), 'progress');
  values.set(PROGRAM_CACHE_KEY, '{}');
  assert.equal((await loadSchoolProgram({ fetcher: respond({}), cache })).source, 'bundled');
});
test('semantic errors never overwrite last-good; storage failure does not prevent online play', async () => {
  const { cache, values } = memory();
  await loadSchoolProgram({ fetcher: respond(schoolPayload()), cache });
  const before = values.get(PROGRAM_CACHE_KEY);
  const bad = schoolPayload(); bad.weeks[13].words[0].completeWord[0].missingSegmentIndex = 1;
  const result = await loadSchoolProgram({ fetcher: respond(bad), cache });
  assert.ok(result.issues.some(i => i.severity === 'error')); assert.equal(values.get(PROGRAM_CACHE_KEY), before);
  const unavailable = createProgramCache(() => { throw new Error('blocked'); });
  const online = await loadSchoolProgram({ fetcher: respond(schoolPayload()), cache: unavailable });
  assert.equal(online.source, 'remote'); assert.ok(online.cacheWarning);
});
test('late timed-out responses cannot overwrite last-good cache', async () => {
  const { cache, values } = memory();
  await loadSchoolProgram({ fetcher: respond(schoolPayload()), cache });
  const before = values.get(PROGRAM_CACHE_KEY);
  let finish!: (response: Response) => void;
  const failed = await loadSchoolProgram({ cache, timeoutMs: 2, fetcher: () => new Promise(resolve => { finish = resolve; }) });
  assert.equal(failed.source, 'last-good'); finish(Response.json(schoolPayload(15)));
  await new Promise(resolve => setTimeout(resolve, 10)); assert.equal(values.get(PROGRAM_CACHE_KEY), before);
});
