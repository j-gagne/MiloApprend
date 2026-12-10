import { test, expect, type Page } from '@playwright/test';
import { schoolPayload } from '../fixtures/school-payload';
import { emptyParentData } from '../../src/parent/model';
import { mockSpeech } from './speech-mock';
import { parseParentData } from '../../src/services/parent-store';
import { createProgressStore } from '../../src/services/progress';

export async function parents(page: Page) {
  await page.getByRole('button', { name: 'Parents', exact: true }).click();
  const names = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
  const prompt = await page.getByTestId('gate-prompt').innerText();
  for (const [index, name] of prompt.split(' — ').entries()) await page.getByLabel(`Chiffre ${index + 1}`, { exact: true }).fill(String(names.indexOf(name) + 1));
  await page.getByRole('button', { name: 'Valider', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Sections parents' })).toBeVisible();
}
test('exact missing-note failure is visible; retry loads all weeks and keeps Parent data', async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload();
  delete (payload.weeks[13].words[0].segmentations[0].segments[1] as { note?: string }).note;
  await page.route('**/program.json', route => route.fulfill({ json: payload }));
  const data = { ...emptyParentData(), activeWeek: 9, exerciseScope: { mode: 'all', selectedWeeks: [] }, audioOverrides: { 'word-14': { audioText: 'at' } } };
  await page.addInitScript(value => localStorage.setItem('milo-apprend.parent.v1', JSON.stringify(value)), data);
  await page.goto('/'); await parents(page);
  const status = page.getByRole('region', { name: 'Chargement du programme' });
  await expect(status).toContainText('Programme de secours intégré');
  await expect(status).toContainText('segments[1].note');
  payload = schoolPayload();
  await status.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  await expect(status).toContainText('Programme de l’école en ligne');
  await expect(status).toContainText('13, 14');
  await page.getByRole('button', { name: 'Programme', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ouvrir la semaine 14', exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.parent.v1')!))).toEqual(data);
});
test('validated remote copy survives reload offline with fetch date and revision', async ({ page }) => {
  await mockSpeech(page);
  let offline = false;
  await page.route('**/program.json', route => offline ? route.abort() : route.fulfill({ json: schoolPayload() }));
  await page.goto('/'); await parents(page);
  const status = page.getByRole('region', { name: 'Chargement du programme' });
  await expect(status).toContainText('test-14');
  const date = await status.locator('dd').nth(2).innerText();
  offline = true; await page.reload();
  await expect(status).toContainText('Dernière copie validée');
  await expect(status).toContainText('13, 14');
  await expect(status.locator('dd').nth(2)).toHaveText(date);
});
test('retry response does not replace a program after opening a Parent editor', async ({ page }) => {
  await mockSpeech(page);
  let release: (() => void) | undefined;
  let calls = 0;
  await page.route('**/program.json', async route => {
    if (++calls === 1) return route.fulfill({ json: schoolPayload() });
    await new Promise<void>(resolve => { release = resolve; });
    await route.fulfill({ json: schoolPayload(15) });
  });
  await page.goto('/'); await parents(page);
  await page.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  await expect.poll(() => !!release).toBe(true);
  await page.getByRole('button', { name: 'Programme', exact: true }).click();
  await page.getByRole('button', { name: 'Ouvrir la semaine 14', exact: true }).click();
  release!();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.school-program.v1')!).payload.defaults.activeWeek)).toBe(15);
  await page.getByRole('button', { name: 'Toutes les semaines', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ouvrir la semaine 15', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toBeVisible();
});

test('automatic and manual week/scope modes survive reload and future updates without altering saved content', async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload();
  await page.route('**/program.json', route => route.fulfill({ json: payload }));
  const data = { ...emptyParentData(), activeWeek: 9, exerciseScope: { mode: 'selected-weeks', selectedWeeks: [9] },
    unitEnabled: { 'word-2': false }, activityEnabled: { 'word-3:initial': false },
    audioOverrides: { 'word-14': { audioText: 'Personnalisation conservée', readingMode: 'whole' } },
    customUnits: [{ id: 'parent-word-kept', type: 'word', display: 'ba', text: 'ba', audioText: 'ba', introducedInWeek: 1, enabled: true, tags: ['practice'], segmentations: [] }],
    customWeeks: [{ id: 'parent-week-kept', number: 20, label: 'Personnalisée' }],
    activities: [{ id: 'parent-activity-kept', type: 'complete-segments', targetId: 'word-1', segmentationId: 'initial', missingSegmentIndexes: [0], distractorUnitIds: ['letter-b'] }],
    readingExercises: [{ id: 'reading:parent-activity-kept', targetId: 'word-1' }],
    mathematicsOverrides: { 1: { numbers: [0, 1] } },
    mathExercises: [{ id: 'math:parent-activity-kept', type: 'HEAR_NUMBER', target: 0, distractors: [1] }],
    constructions: { 'word-1': [{ id: 'initial', segments: [{ unitId: 'letter-a' }, { literal: 't', note: 'Lettre visible.' }] }] },
  };
  expect(parseParentData(JSON.stringify(data))).toBeDefined();
  let stored: string | null = null;
  const progressStore = createProgressStore(() => ({ getItem: () => stored, setItem: (_key, value) => { stored = value; } }), () => 0);
  progressStore.save({ completedSessions: 12, playerName: 'Milo', selectedCharacterId: 'rabbit' });
  for (let i = 0; i < 5; i++) { progressStore.completeSession(`kept-session-${i}`); progressStore.acknowledgeEgg(`kept-session-${i}`); }
  const progress = progressStore.load();
  expect(progress.eggRewards?.hatches).toHaveLength(1);
  await page.addInitScript(({ data, progress }) => {
    if (!localStorage.getItem('milo-apprend.parent.v1')) localStorage.setItem('milo-apprend.parent.v1', JSON.stringify(data));
    if (!localStorage.getItem('milo-apprend.progress.v1')) localStorage.setItem('milo-apprend.progress.v1', JSON.stringify(progress));
  }, { data, progress });
  await page.goto('/'); await parents(page);
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Choisir la semaine manuellement', exact: true })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Semaine 9', exact: true })).toHaveAttribute('aria-pressed', 'true');
  payload = schoolPayload(15);
  await page.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Semaine 9', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.parent.v1')!))).toEqual(data);
  await page.getByRole('radio', { name: 'Suivre le programme scolaire pour la semaine active', exact: true }).check();
  await page.getByRole('radio', { name: 'Suivre le programme scolaire pour les exercices', exact: true }).check();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('radio', { name: 'Révision complète', exact: true })).toBeChecked();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Suivre le programme scolaire pour la semaine active', exact: true })).toBeChecked();
  payload = schoolPayload(16);
  await page.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  await expect(page.getByRole('button', { name: 'Semaine 16', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const { activeWeek: _week, exerciseScope: _scope, ...kept } = data;
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.parent.v1')!))).toEqual(kept);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.progress.v1')!))).toEqual(progress);
  await page.getByRole('radio', { name: 'Choisir la semaine manuellement', exact: true }).check();
  await page.getByRole('button', { name: 'Semaine 14', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Choisir la semaine manuellement', exact: true })).toBeChecked();
});

async function returnVisible(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
test('returning idle refreshes new weeks without materializing school defaults in Parent storage', async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload();
  await page.route('**/program.json', route => route.fulfill({ json: payload }));
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Parents', exact: true })).toBeVisible();
  payload = schoolPayload(15); await returnVisible(page);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.school-program.v1')!).payload.defaults.activeWeek)).toBe(15);
  await parents(page); await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('milo-apprend.parent.v1'))).toBeNull();
});
test('visibility refresh waits while editing, keeps draft text and applies only after leaving the editor', async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload(), calls = 0;
  await page.route('**/program.json', route => { calls++; return route.fulfill({ json: payload }); });
  await page.goto('/'); await parents(page);
  await page.getByRole('button', { name: 'Programme', exact: true }).click();
  await page.getByRole('button', { name: 'Ouvrir la semaine 14', exact: true }).click();
  await page.getByRole('button', { name: '+ Ajouter un mot', exact: true }).click();
  await page.getByLabel('Mot', { exact: true }).fill('Brouillon à conserver');
  payload = schoolPayload(15); await returnVisible(page);
  await expect(page.getByLabel('Mot', { exact: true })).toHaveValue('Brouillon à conserver');
  expect(calls).toBe(1);
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toBeVisible();
});
test('a refresh started before a session waits until the session is exited', async ({ page }) => {
  await mockSpeech(page);
  let release: (() => void) | undefined, calls = 0;
  await page.route('**/program.json', async route => {
    if (++calls === 1) return route.fulfill({ json: schoolPayload() });
    await new Promise<void>(resolve => { release = resolve; });
    await route.fulfill({ json: schoolPayload(15) });
  });
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Parents', exact: true })).toBeVisible();
  await returnVisible(page); await expect.poll(() => !!release).toBe(true);
  await page.getByRole('button', { name: 'COMPLÈTE', exact: true }).click();
  const board = page.getByRole('region', { name: 'Défi 1', exact: true });
  await expect(board).toBeVisible();
  const before = await board.innerText();
  const progress = await page.evaluate(() => localStorage.getItem('milo-apprend.progress.v1'));
  release!();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('milo-apprend.school-program.v1')!).payload.defaults.activeWeek)).toBe(15);
  await expect.poll(() => board.innerText()).toBe(before);
  expect(await page.evaluate(() => localStorage.getItem('milo-apprend.progress.v1'))).toBe(progress);
  await page.getByRole('button', { name: 'Milo apprend, accueil' }).click();
  await parents(page); await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toBeVisible();
});

for (const activity of ['reading', 'math'] as const) test(`returning during ${activity} defers the fetch until home`, async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload(), calls = 0;
  Object.assign(payload.weeks[0], { mathematics: { numbers: [0, 1, 2, 3, 4] } });
  await page.route('**/program.json', route => { calls++; return route.fulfill({ json: payload }); });
  await page.goto('/');
  if (activity === 'reading') await page.getByRole('button', { name: 'JE LIS', exact: true }).click();
  else {
    await page.getByRole('button', { name: 'MATHS', exact: true }).click();
    await page.getByRole('button', { name: 'JE RANGE', exact: true }).click();
  }
  const session = page.locator(activity === 'reading' ? '.reading-screen' : '.math-screen');
  await expect(session).toBeVisible();
  const before = await session.innerText();
  const progress = await page.evaluate(() => localStorage.getItem('milo-apprend.progress.v1'));
  payload = schoolPayload(15); await returnVisible(page);
  await expect.poll(() => session.innerText()).toBe(before);
  expect(calls).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('milo-apprend.progress.v1'))).toBe(progress);
  await page.getByRole('button', { name: 'Milo apprend, accueil' }).click();
  await expect.poll(() => calls).toBe(2);
  await parents(page); await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('cache write failure followed by offline retry never downgrades the current program', async ({ page }) => {
  await mockSpeech(page);
  let payload = schoolPayload(), offline = false;
  await page.route('**/program.json', route => offline ? route.abort() : route.fulfill({ json: payload }));
  await page.goto('/'); await parents(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'milo-apprend.school-program.v1') throw new Error('Storage unavailable');
      original.call(this, key, value);
    };
  });
  payload = schoolPayload(15);
  await page.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  const status = page.getByRole('region', { name: 'Chargement du programme' });
  await expect(status).toContainText('test-15');
  await expect(status).toContainText('n’a pas pu être enregistrée');
  offline = true;
  await page.getByRole('button', { name: 'Actualiser le programme scolaire' }).click();
  await expect(status).toContainText('Motif du repli');
  await expect(status).toContainText('test-15');
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
