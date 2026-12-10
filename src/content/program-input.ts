import type { ContentIssue, LearningProgram } from './model.ts';
import { buildSeedProgram, type SeedWeek } from './seed-bank.ts';
import { record, text, shapeIssue, unitShape } from './input-shape.ts';
import { isReadingExerciseDefinition } from './reading-catalog.ts';
import { isMathExerciseDefinition } from './math-validation.ts';
import { validateMathematics } from './mathematics.ts';
import { validateProgram } from './validation.ts';

export interface ProgramPayload {
  schemaVersion: 1;
  programId: string;
  contentRevision?: string;
  weeks: SeedWeek[];
  defaults?: LearningProgram['defaults'];
  readingExercises?: LearningProgram['readingExercises'];
  mathExercises?: LearningProgram['mathExercises'];
}
export interface ProgramInspection { program?: LearningProgram; payload?: ProgramPayload; issues: ContentIssue[] }

/** Shared by runtime, last-good cache and publication CI. No fallback or storage here. */
export function inspectProgramPayload(value: unknown, build = buildSeedProgram): ProgramInspection {
  const issues: ContentIssue[] = [];
  const error = (path: string, message: string) => issues.push(shapeIssue(path, message));
  if (!record(value)) return { issues: [shapeIssue('$', 'Objet programme requis.')] };
  if (value.schemaVersion !== 1) error('schemaVersion', 'Version 1 requise.');
  if (!text(value.programId) || !value.programId.trim()) error('programId', 'Identifiant non vide requis.');
  if (value.contentRevision !== undefined && (!text(value.contentRevision) || !value.contentRevision.trim())) error('contentRevision', 'Révision non vide requise.');
  function exercises(object: Record<string, unknown>, path: string) {
    for (const key of ['readingExercises', 'mathExercises']) {
      const entries = object[key];
      if (entries === undefined) continue;
      if (!Array.isArray(entries)) { error(`${path}${key}`, 'Liste requise.'); continue; }
      entries.forEach((item: unknown, index: number) => {
        if (!(key === 'readingExercises' ? isReadingExerciseDefinition : isMathExerciseDefinition)(item)) error(`${path}${key}[${index}]`, 'Structure d’exercice invalide.');
      });
    }
  }
  exercises(value, '');
  if (!Array.isArray(value.weeks) || !value.weeks.length) error('weeks', 'Liste non vide de semaines requise.');
  else value.weeks.forEach((week: unknown, index: number) => {
    const path = `weeks[${index}]`;
    if (!record(week)) { error(path, 'Objet semaine requis.'); return; }
    if (typeof week.number !== 'number' || !Number.isSafeInteger(week.number) || week.number < 1) error(`${path}.number`, 'Entier positif requis.');
    if (!text(week.label)) error(`${path}.label`, 'Texte requis.');
    if (week.reviewedUnitIds !== undefined && (!Array.isArray(week.reviewedUnitIds) || !week.reviewedUnitIds.every(text))) error(`${path}.reviewedUnitIds`, 'Liste de références requise.');
    exercises(week, `${path}.`);
    for (const key of ['letters', 'graphemes', 'syllables', 'toolWords', 'words', 'sentences']) {
      const entries = week[key];
      if (key === 'graphemes' && entries === undefined) continue;
      if (!Array.isArray(entries)) { error(`${path}.${key}`, 'Liste requise (vide autorisée).'); continue; }
      entries.forEach((entry: unknown, at: number) => {
        if (key !== 'words' && key !== 'sentences' && text(entry)) return;
        issues.push(...unitShape(entry, `${path}.${key}[${at}]`));
      });
    }
  });
  if (issues.length) return { issues };
  // All dereferenced nested fields have been checked above. Semantic checks remain below.
  const payload = value as unknown as ProgramPayload;
  if (payload.defaults !== undefined) {
    const defaults: unknown = payload.defaults;
    const knownWeek = (n: unknown) => typeof n === 'number' && payload.weeks.some(w => w.number === n);
    if (!record(defaults) || !knownWeek(defaults.activeWeek) || !record(defaults.exerciseScope)
      || (defaults.exerciseScope.mode !== 'all' && defaults.exerciseScope.mode !== 'selected-weeks') || !Array.isArray(defaults.exerciseScope.selectedWeeks)
      || !defaults.exerciseScope.selectedWeeks.every(knownWeek)) error('defaults', 'Semaine active et périmètre doivent référencer des semaines du programme.');
  }
  issues.push(...validateMathematics(payload.weeks));
  if (issues.length) return { issues };
  const built = build(payload.programId, payload.weeks);
  const program: LearningProgram = { ...built,
    ...(payload.defaults === undefined ? {} : { defaults: payload.defaults }),
    ...(payload.readingExercises === undefined ? {} : { readingExercises: [...built.readingExercises ?? [], ...payload.readingExercises] }),
    ...(payload.mathExercises === undefined ? {} : { mathExercises: [...built.mathExercises ?? [], ...payload.mathExercises] }),
  };
  return { program, payload, issues: validateProgram(program) };
}
