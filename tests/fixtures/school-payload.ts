/** Explicit test-only data, never production content. */
export function schoolPayload(lastWeek = 14) {
  return { schemaVersion: 1 as const, programId: 'school-test', contentRevision: `test-${lastWeek}`,
    defaults: { activeWeek: lastWeek, exerciseScope: { mode: 'all' as const, selectedWeeks: [] as number[] } },
    weeks: Array.from({ length: lastWeek }, (_, i) => ({ number: i + 1, label: `Semaine ${i + 1}`,
      letters: i === 0 ? ['a', 'b'] : [], syllables: [], toolWords: [], sentences: [],
      words: [{ id: `word-${i + 1}`, display: 'at', readingMode: 'whole' as const,
        segmentations: [{ id: 'initial', segments: [{ unitId: 'letter-a' }, { literal: 't', silent: true as const, note: 'Lettre muette visible.' }] }],
        completeWord: [{ id: 'initial', segmentationId: 'initial', missingSegmentIndex: 0, distractorUnitIds: ['letter-b'], answerPosition: 0 }],
      }],
    })),
  };
}
