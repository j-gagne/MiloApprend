import type { KeyValueStorage } from './parent-store.ts';
import { inspectProgramPayload } from '../content/program-input.ts';
import type { ProgramPayload } from '../content/program-input.ts';

export const PROGRAM_CACHE_KEY = 'milo-apprend.school-program.v1';
export interface CachedProgram { payload: ProgramPayload; fetchedAt: string; fingerprint: string }
/** A separate base-content cache: never owns Parent settings or child progress. */
export function createProgramCache(storage: () => KeyValueStorage) {
  return {
    load(): CachedProgram | undefined {
      try {
        const value: unknown = JSON.parse(storage().getItem(PROGRAM_CACHE_KEY) ?? 'null');
        if (!value || typeof value !== 'object' || !('payload' in value) || !('fetchedAt' in value)
          || typeof value.fetchedAt !== 'string' || !Number.isFinite(Date.parse(value.fetchedAt))
          || !('fingerprint' in value) || typeof value.fingerprint !== 'string') return;
        const checked = inspectProgramPayload(value.payload);
        if (!checked.payload || checked.issues.some(issue => issue.severity === 'error')) return;
        return { payload: checked.payload, fetchedAt: value.fetchedAt, fingerprint: value.fingerprint };
      } catch { return; }
    },
    save(value: CachedProgram): boolean {
      try { storage().setItem(PROGRAM_CACHE_KEY, JSON.stringify(value)); return true; } catch { return false; }
    },
  };
}
export type ProgramCache = ReturnType<typeof createProgramCache>;
export const programCache = createProgramCache(() => localStorage);
