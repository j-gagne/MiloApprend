import type { ContentIssue } from './model.ts';
import { isReadingSequence } from './reading-sequence.ts';

export const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export const text = (value: unknown): value is string => typeof value === 'string';
const integer = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value);
const strings = (value: unknown) => Array.isArray(value) && value.every(text);
export const shapeIssue = (path: string, message: string): ContentIssue =>
  ({ severity: 'error', code: 'invalid-content-shape', path, message });

/** Checks unknown JSON before semantic validators dereference nested fields. */
export function segmentationShape(value: unknown, path: string): ContentIssue[] {
  if (!record(value)) return [shapeIssue(path, 'Une construction doit être un objet.')];
  const issues: ContentIssue[] = [];
  if (!text(value.id)) issues.push(shapeIssue(`${path}.id`, 'Identifiant requis.'));
  if (value.availableFromWeek !== undefined && !integer(value.availableFromWeek)) issues.push(shapeIssue(`${path}.availableFromWeek`, 'Entier requis.'));
  for (const key of ['gaps', 'surface']) if (value[key] !== undefined && !strings(value[key])) issues.push(shapeIssue(`${path}.${key}`, 'Liste de textes requise.'));
  if (!Array.isArray(value.segments)) return [...issues, shapeIssue(`${path}.segments`, 'Liste de blocs requise.')];
  value.segments.forEach((segment: unknown, index: number) => {
    const at = `${path}.segments[${index}]`;
    if (!record(segment)) { issues.push(shapeIssue(at, 'Un bloc doit être un objet.')); return; }
    if (['unitId', 'literal', 'separator'].filter(key => key in segment).length !== 1)
      issues.push(shapeIssue(at, 'Choisir exactement unitId, literal ou separator.'));
    for (const key of ['unitId', 'literal', 'separator']) if (key in segment && !text(segment[key])) issues.push(shapeIssue(`${at}.${key}`, 'Texte requis.'));
    if ('literal' in segment && (!text(segment.note) || !segment.note.trim()))
      issues.push({ severity: 'error', code: 'invalid-literal', path: `${at}.note`, message: 'Un bloc literal exige une note non vide, même avec silent: true.' });
    if (segment.silent !== undefined && segment.silent !== true)
      issues.push({ severity: 'error', code: 'invalid-silent', path: at, message: 'silent doit être true ou absent.' });
  });
  return issues;
}

export function completionShape(value: unknown, path: string): ContentIssue[] {
  if (!record(value)) return [shapeIssue(path, 'Un exercice doit être un objet.')];
  const issues: ContentIssue[] = [];
  for (const key of ['id', 'segmentationId']) if (!text(value[key])) issues.push(shapeIssue(`${path}.${key}`, 'Identifiant requis.'));
  if (!strings(value.distractorUnitIds)) issues.push(shapeIssue(`${path}.distractorUnitIds`, 'Liste de références requise.'));
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') issues.push(shapeIssue(`${path}.enabled`, 'Booléen requis.'));
  for (const key of ['missingSegmentIndex', 'answerPosition', 'availableFromWeek', 'order'])
    if (value[key] !== undefined && !integer(value[key])) issues.push({ ...shapeIssue(`${path}.${key}`, 'Entier requis.'),
      ...(key === 'missingSegmentIndex' ? { code: 'invalid-missing-index' } : {}) });
  if (value.missingSegmentIndexes !== undefined && (!Array.isArray(value.missingSegmentIndexes) || !value.missingSegmentIndexes.every(integer)))
    issues.push({ ...shapeIssue(`${path}.missingSegmentIndexes`, 'Liste d’index entiers requise.'), code: 'invalid-missing-index' });
  return issues;
}

export function unitShape(value: unknown, path: string): ContentIssue[] {
  if (!record(value)) return [shapeIssue(path, 'Une unité doit être un objet.')];
  const issues: ContentIssue[] = [];
  for (const key of ['id', 'display']) if (!text(value[key])) issues.push(shapeIssue(`${path}.${key}`, 'Texte requis.'));
  for (const key of ['audioText', 'text', 'grapheme', 'lowercase', 'uppercase'])
    if (value[key] !== undefined && !text(value[key])) issues.push(shapeIssue(`${path}.${key}`, 'Texte requis.'));
  if (value.audioAsset != null && !text(value.audioAsset)) issues.push(shapeIssue(`${path}.audioAsset`, 'Texte ou null requis.'));
  for (const key of ['tags', 'unitIds']) if (value[key] !== undefined && !strings(value[key])) issues.push(shapeIssue(`${path}.${key}`, 'Liste de textes requise.'));
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') issues.push(shapeIssue(`${path}.enabled`, 'Booléen requis.'));
  if (value.legacyOrder !== undefined && !integer(value.legacyOrder)) issues.push(shapeIssue(`${path}.legacyOrder`, 'Entier requis.'));
  if (value.readingMode !== undefined && value.readingMode !== 'whole' && value.readingMode !== 'segmented') issues.push(shapeIssue(`${path}.readingMode`, 'whole ou segmented requis.'));
  if (value.readingSequence !== undefined && !isReadingSequence(value.readingSequence)) issues.push(shapeIssue(`${path}.readingSequence`, 'Séquence audio invalide.'));
  if (value.imageAsset != null && (!record(value.imageAsset) || !text(value.imageAsset.label)
    || (!text(value.imageAsset.emoji) && !text(value.imageAsset.src))
    || (value.imageAsset.emoji !== undefined && !text(value.imageAsset.emoji))
    || (value.imageAsset.src !== undefined && !text(value.imageAsset.src)))) issues.push(shapeIssue(`${path}.imageAsset`, 'Illustration avec label et emoji ou src requis sous forme de textes.'));
  for (const key of ['segmentations', 'completeWord']) {
    const items = value[key];
    if (items === undefined) continue;
    if (!Array.isArray(items)) { issues.push(shapeIssue(`${path}.${key}`, 'Liste requise.')); continue; }
    items.forEach((item: unknown, index: number) => issues.push(...(key === 'segmentations' ? segmentationShape : completionShape)(item, `${path}.${key}[${index}]`)));
  }
  return issues;
}
