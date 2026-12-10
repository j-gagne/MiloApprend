import { test, expect, type Page } from '@playwright/test';
import { schoolPayload } from '../fixtures/school-payload';
import { emptyParentData } from '../../src/parent/model';
import { mockSpeech } from './speech-mock';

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
  await page.getByRole('button', { name: 'Réglages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Semaine 15', exact: true })).toHaveCount(0);
});
