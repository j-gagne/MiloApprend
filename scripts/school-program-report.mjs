// Reporting/provenance only. All content validity and playable catalogs come from the application.
import { inspectProgramPayload } from '../src/content/program-input.ts';
import { createContentRepository } from '../src/content/repository.ts';
import { createContentService } from '../src/content/service.ts';
import { getCompleteWordChallenges } from '../src/game/complete-word-content.ts';
import { wholeWordReadingId } from '../src/content/reading-model.ts';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const array = value => Array.isArray(value) ? value : [];
const kinds = { letters: 'letter', graphemes: 'grapheme', syllables: 'syllable', toolWords: 'tool-word', words: 'word', sentences: 'sentence' };
export const canonical = value => JSON.stringify(value, (_key, item) => object(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);

export function location(tokens, payload) {
  let value = payload, exists = true;
  for (const token of tokens) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, token)) { exists = false; break; }
    value = value[token];
  }
  return {
    jsonPath: '$' + tokens.map(token => typeof token === 'number' ? `[${token}]`
      : /^[A-Za-z_][A-Za-z0-9_]*$/.test(token) ? `.${token}` : `[${JSON.stringify(token)}]`).join(''),
    jsonPointer: tokens.map(token => '/' + String(token).replaceAll('~', '~0').replaceAll('/', '~1')).join(''),
    exists,
  };
}

/** Locate raw source entities without claiming malformed input is valid. */
export function indexPayload(payload) {
  const entities = { weeks: [], units: [], readingExercises: [], mathExercises: [], mathematicsNumbers: [], reviewedUnitReferences: [] };
  const aliases = new Map();
  const addAlias = (alias, tokens) => aliases.set(alias, [...aliases.get(alias) ?? [], tokens]);
  function definitions(owner, prefix) {
    for (const key of ['readingExercises', 'mathExercises']) for (const [index, value] of array(owner?.[key]).entries()) {
      if (!object(value) || typeof value.id !== 'string') continue;
      const tokens = [...prefix, key, index];
      entities[key].push({ id: value.id, tokens, value });
      addAlias(`${key}.${value.id}`, tokens);
    }
  }
  for (const [index, week] of array(payload?.weeks).entries()) {
    if (!object(week)) continue;
    const prefix = ['weeks', index];
    entities.weeks.push({ id: week.number, tokens: prefix, value: week });
    addAlias(`weeks.${week.number}.reviewedUnitIds`, [...prefix, 'reviewedUnitIds']);
    definitions(week, prefix);
    for (const [key, type] of Object.entries(kinds)) for (const [at, value] of array(week[key]).entries()) {
      // The documented string-entry identity convention is used only to locate builder output.
      const id = typeof value === 'string' ? `${type}-${value}` : value?.id;
      if (typeof id !== 'string') continue;
      const tokens = [...prefix, key, at];
      entities.units.push({ id, type, weekNumber: week.number, tokens, value });
      addAlias(id, tokens);
      for (const [si, construction] of array(value?.segmentations).entries()) {
        if (typeof construction?.id === 'string') addAlias(`${id}.segmentations.${construction.id}`, [...tokens, 'segmentations', si]);
      }
      for (const [vi, variant] of array(value?.completeWord).entries()) {
        if (typeof variant?.id !== 'string') continue;
        const source = [...tokens, 'completeWord', vi];
        const alias = `${id}.completeWord.${variant.id}`;
        addAlias(alias, source);
        addAlias(`activities.${id}:${variant.id}`, source);
        for (const [si, construction] of array(value.segmentations).entries()) if (construction?.id === variant.segmentationId) {
          addAlias(`${alias}.segmentation`, [...tokens, 'segmentations', si]);
          addAlias(`activities.${id}:${variant.id}.segmentation`, [...tokens, 'segmentations', si]);
        }
        // 'choices' is a projected application field, not a JSON property.
        addAlias(`${alias}.choices`, [...source, 'distractorUnitIds']);
        for (const [si, construction] of array(value.segmentations).entries()) if (construction?.id === variant.segmentationId)
          addAlias(`${alias}.choices`, [...tokens, 'segmentations', si, 'segments']);
      }
    }
    for (const [at, value] of array(week.mathematics?.numbers).entries()) entities.mathematicsNumbers.push({
      id: `${week.number}:${value}`, weekNumber: week.number, tokens: [...prefix, 'mathematics', 'numbers', at], value });
    for (const [at, value] of array(week.reviewedUnitIds).entries()) entities.reviewedUnitReferences.push({
      id: `${week.number}:${value}`, weekNumber: week.number, tokens: [...prefix, 'reviewedUnitIds', at], value });
  }
  // The builder concatenates weekly definitions before root definitions.
  definitions(payload, []);
  return { entities, aliases };
}

const pathTokens = path => {
  if (!/^(?:[A-Za-z_][A-Za-z0-9_-]*|\[\d+\])(?:\.[A-Za-z_][A-Za-z0-9_-]*|\[\d+\])*$/.test(path)) return null;
  return [...path.matchAll(/([A-Za-z_][A-Za-z0-9_-]*)|\[(\d+)\]/g)].map(match => match[1] ?? Number(match[2]));
};
function suffixTokens(suffix) { return suffix === '' ? [] : pathTokens(suffix.replace(/^\./, '')); }

export function mapDiagnostics(payload, inspection, issues, index = indexPayload(payload)) {
  // Before building, application diagnostics already use raw payload paths.
  const aliases = new Map(inspection.program ? index.aliases : []);
  if (inspection.program) {
    inspection.program.units.forEach((unit, i) => aliases.set(`units[${i}]`, index.aliases.get(unit.id) ?? []));
    for (const key of ['readingExercises', 'mathExercises']) index.entities[key].forEach((item, i) => aliases.set(`${key}[${i}]`, [item.tokens]));
    // Runtime-generated whole-word pages refer back to their source word.
    for (const unit of index.entities.units) if (unit.type === 'word') {
      const alias = `readingExercises.${wholeWordReadingId(unit.id)}`;
      if (!aliases.has(alias)) aliases.set(alias, [unit.tokens]);
    }
  }
  const sorted = [...aliases.keys()].sort((a, b) => b.length - a.length);
  return issues.map(issue => {
    let tokens = [], precision = 'exact';
    const alias = sorted.find(key => issue.path === key || issue.path.startsWith(key + '.') || issue.path.startsWith(key + '['));
    if (alias !== undefined) {
      const suffix = suffixTokens(issue.path.slice(alias.length));
      tokens = (aliases.get(alias) ?? []).map(path => [...path, ...suffix ?? []]);
      if (suffix === null || issue.path.endsWith('.choices')) precision = 'related-container';
    } else {
      const direct = pathTokens(issue.path);
      if (issue.path === '$') tokens = [[]];
      else if (direct && ['weeks', 'defaults', 'schemaVersion', 'programId', 'contentRevision', 'readingExercises', 'mathExercises'].includes(direct[0])) tokens = [direct];
      else if (issue.path === 'activeWeek') { tokens = [['defaults', 'activeWeek']]; precision = 'related-container'; }
      else precision = 'unresolved';
    }
    const locations = [...new Map(tokens.map(path => {
      const source = location(path, payload); return [source.jsonPointer, source];
    })).values()];
    // The original severity/code/path/message are preserved byte-for-byte for parity with CI.
    return { ...issue, locationPrecision: precision, locations };
  });
}

export function inspectForReport(payload) {
  const inspection = inspectProgramPayload(payload);
  const index = indexPayload(payload);
  return { inspection, index, validation: {
    valid: !!inspection.program && !inspection.issues.some(issue => issue.severity === 'error'),
    errors: inspection.issues.filter(issue => issue.severity === 'error').length,
    warnings: inspection.issues.filter(issue => issue.severity === 'warning').length,
    semanticValidationCompleted: !!inspection.program,
    issues: mapDiagnostics(payload, inspection, inspection.issues, index),
  } };
}

function entitySummary(item, payload) {
  return { id: item.id, ...(item.type ? { type: item.type } : {}),
    ...(item.weekNumber !== undefined ? { weekNumber: item.weekNumber } : {}),
    ...(typeof item.value === 'string' ? { display: item.value } : typeof item.value?.display === 'string' ? { display: item.value.display } : {}),
    location: location(item.tokens, payload), value: item.value };
}
function changes(before, after, beforeTokens, afterTokens, oldPayload, newPayload) {
  if (canonical(before) === canonical(after)) return [];
  if ((object(before) && object(after)) || (Array.isArray(before) && Array.isArray(after))) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return keys.flatMap(key => {
      const token = Array.isArray(after) ? Number(key) : key;
      return changes(before[key], after[key], [...beforeTokens, token], [...afterTokens, token], oldPayload, newPayload);
    });
  }
  return [{ operation: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
    before: before ?? null, after: after ?? null,
    previousLocation: location(beforeTokens, oldPayload), currentLocation: location(afterTokens, newPayload) }];
}

export function compareRevisions(previous, current, previousReport = inspectForReport(previous), currentReport = inspectForReport(current)) {
  const added = {}, removed = {}, modified = {}, ambiguousIds = {};
  for (const kind of Object.keys(currentReport.index.entities)) {
    const oldItems = previousReport.index.entities[kind], newItems = currentReport.index.entities[kind];
    const group = items => {
      const result = new Map();
      for (const item of items) result.set(item.id, [...result.get(item.id) ?? [], item]);
      return result;
    };
    const oldMap = group(oldItems), newMap = group(newItems);
    added[kind] = newItems.filter(item => !oldMap.has(item.id)).map(item => entitySummary(item, current));
    removed[kind] = oldItems.filter(item => !newMap.has(item.id)).map(item => entitySummary(item, previous));
    ambiguousIds[kind] = [...new Set([...oldMap.keys(), ...newMap.keys()])].filter(id => (oldMap.get(id)?.length ?? 0) > 1 || (newMap.get(id)?.length ?? 0) > 1);
    modified[kind] = [];
    for (const [id, items] of newMap) {
      if (items.length !== 1 || oldMap.get(id)?.length !== 1) continue;
      const before = oldMap.get(id)[0], after = items[0];
      // Week contents are compared by stable unit/exercise identity below, not by array positions.
      const weekMetadata = value => Object.fromEntries(Object.entries(value).filter(([key]) => ![...Object.keys(kinds), 'readingExercises', 'mathExercises', 'mathematics', 'reviewedUnitIds'].includes(key)));
      const difference = changes(kind === 'weeks' ? weekMetadata(before.value) : before.value,
        kind === 'weeks' ? weekMetadata(after.value) : after.value, before.tokens, after.tokens, previous, current);
      if (difference.length || before.weekNumber !== after.weekNumber || before.type !== after.type) modified[kind].push({
        id, previousLocation: location(before.tokens, previous), currentLocation: location(after.tokens, current),
        ...(before.weekNumber === after.weekNumber ? {} : { introducedInWeek: { before: before.weekNumber, after: after.weekNumber } }),
        ...(before.type === after.type ? {} : { unitType: { before: before.type, after: after.type } }), changes: difference,
      });
    }
  }
  const withoutId = value => object(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'id')) : { display: value };
  const idChangeCandidates = [];
  for (const kind of ['units', 'readingExercises', 'mathExercises']) for (const before of removed[kind]) {
    const candidates = added[kind].filter(after => before.type === after.type && (canonical(withoutId(before.value)) === canonical(withoutId(after.value))
      || (before.display !== undefined && before.display === after.display)));
    for (const after of candidates) idChangeCandidates.push({ kind, oldId: before.id, newId: after.id,
      previousLocation: before.location, currentLocation: after.location,
      basis: canonical(withoutId(before.value)) === canonical(withoutId(after.value)) ? 'same-definition-except-id' : 'same-unit-type-and-display',
      confirmedRename: false });
  }
  const oldWarnings = previousReport.validation.issues.filter(i => i.severity === 'warning');
  const newWarnings = currentReport.validation.issues.filter(i => i.severity === 'warning');
  const issueKey = i => canonical({ severity: i.severity, code: i.code, path: i.path, message: i.message });
  const oldKeys = new Set(oldWarnings.map(issueKey)), newKeys = new Set(newWarnings.map(issueKey));
  const complete = previousReport.validation.semanticValidationCompleted && currentReport.validation.semanticValidationCompleted;
  return { warningComparison: complete ? { status: 'complete',
    introduced: newWarnings.filter(i => !oldKeys.has(issueKey(i))), resolved: oldWarnings.filter(i => !newKeys.has(issueKey(i))),
    unchangedCount: newWarnings.filter(i => oldKeys.has(issueKey(i))).length }
    : { status: 'unavailable', reason: 'One revision could not complete semantic validation; missing warnings must not be classified as resolved or new.' },
    added, removed, modified, ambiguousIds, idChangeCandidates,
    idComparisonNote: 'IDs are compared exactly. Rename candidates are not proof and are never remapped. An ID and display changed together may appear only as a removal and an addition.',
    envelopeChanges: changes(Object.fromEntries(['schemaVersion', 'programId', 'contentRevision', 'defaults'].filter(key => previous?.[key] !== undefined).map(key => [key, previous[key]])),
      Object.fromEntries(['schemaVersion', 'programId', 'contentRevision', 'defaults'].filter(key => current?.[key] !== undefined).map(key => [key, current[key]])), [], [], previous, current),
  };
}

/** Catalog enumeration, not random session generation. No Parent storage or fallback service. */
export function eligibilityReport(payload, checked = inspectForReport(payload)) {
  const { program } = checked.inspection;
  if (!program) return { status: 'unavailable', reason: 'The application cannot build a structurally valid program.' };
  const repository = createContentRepository(program);
  const catalogIssues = [], issueIndexes = new Map();
  const issueReferences = issues => issues.map(issue => {
    const key = canonical(issue);
    if (!issueIndexes.has(key)) { issueIndexes.set(key, catalogIssues.length); catalogIssues.push(issue); }
    return issueIndexes.get(key);
  }).filter((value, index, values) => values.indexOf(value) === index);
  const sourceOf = id => checked.index.entities.units.filter(item => item.id === id).map(item => location(item.tokens, payload));
  function snapshot(service, compact = false) {
    const complete = getCompleteWordChallenges(service);
    const challenges = complete.challenges.filter(item => service.exerciseScope.mode === 'all' || service.exerciseScope.selectedWeeks.includes(item.introducedInWeek));
    const reading = service.getReadingExercises();
    const wholeWords = program.units.filter(unit => unit.type === 'word').map(unit => {
      const exerciseIds = reading.exercises.filter(exercise => {
        const definition = program.readingExercises?.find(item => item.id === exercise.id);
        const targetId = exercise.targetId ?? (definition?.displayedUnits?.length === 1 ? definition.displayedUnits[0].unitId : undefined);
        const displayed = exercise.displayedUnits;
        return targetId === unit.id && displayed.length === 1 && displayed[0].display === unit.display
          && displayed[0].segments.length === 1 && !displayed[0].segments[0].silent;
      }).map(exercise => exercise.id);
      return { unitId: unit.id, display: unit.display, introducedInWeek: unit.introducedInWeek,
        eligible: exerciseIds.length > 0, exerciseIds, locations: sourceOf(unit.id) };
    });
    const groups = program.weeks.map(week => compact ? {
      introducedInWeek: week.number,
      completionExerciseIds: challenges.filter(item => item.introducedInWeek === week.number).map(item => item.id),
      completionTargetIds: [...new Set(challenges.filter(item => item.introducedInWeek === week.number).map(item => item.wordId))],
      wholeWordReadingEligibleUnitIds: wholeWords.filter(unit => unit.introducedInWeek === week.number && unit.eligible).map(unit => unit.unitId),
      wholeWordReadingIneligibleUnitIds: wholeWords.filter(unit => unit.introducedInWeek === week.number && !unit.eligible).map(unit => unit.unitId),
    } : ({ introducedInWeek: week.number,
      completionExercises: challenges.filter(item => item.introducedInWeek === week.number).map(item => ({
        id: item.id, targetId: item.wordId, targetType: item.targetType, display: item.word,
        automatic: item.id.startsWith('generated:'), targetLocations: sourceOf(item.wordId) })),
      wholeWordReading: wholeWords.filter(unit => unit.introducedInWeek === week.number),
    }));
    return { activeWeek: service.activeWeek, exerciseScope: service.exerciseScope,
      completionExerciseCount: challenges.length, completionTargetCount: new Set(challenges.map(item => item.wordId)).size,
      wholeWordReadingTargetCount: wholeWords.filter(item => item.eligible).length, readingPageCount: reading.exercises.length,
      byIntroductionWeek: groups,
      ...(compact ? { catalogIssueCounts: [...complete.issues, ...reading.issues].reduce((counts, issue) => {
        const key = `${issue.severity}:${issue.code}`;
        counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      }, {}) } : { catalogIssueIndexes: issueReferences(mapDiagnostics(payload, checked.inspection, [...complete.issues, ...reading.issues], checked.index)) }),
    };
  }
  const configured = snapshot(createContentService(repository));
  const byActiveWeek = [...new Set(program.weeks.map(w => w.number))].sort((a, b) => a - b).map(week =>
    snapshot(createContentService(repository, week, { mode: 'all', selectedWeeks: [] }), true));
  return { status: 'available', provisional: !checked.validation.valid,
    assumptions: 'No Parent overrides. configured uses application default resolution and scope. byActiveWeek uses cumulative availability with scope all for each known active week. Counts are eligible catalog entries, not randomized session sizes. Whole-word eligibility requires an actual playable page with one displayed word and one non-silent segment; a segmented replacement of a canonical whole page is not counted.',
    configured, byActiveWeek, catalogIssues };
}
