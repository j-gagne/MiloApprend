import { initialProgram } from './program.ts';
import { buildSeedProgram } from './seed-bank.ts';
import type { ContentIssue, LearningProgram } from './model.ts';
import { inspectProgramPayload } from './program-input.ts';
import type { ProgramCache } from '../services/program-cache.ts';

export const REMOTE_PROGRAM_URL = 'https://raw.githubusercontent.com/j-gagne/MiloApprend-Content/refs/heads/main/program.json';
export interface ProgramLoad {
  program: LearningProgram;
  source: 'remote' | 'last-good' | 'bundled';
  weeks: readonly number[];
  lastSuccessfulFetch?: string;
  revision?: string;
  fingerprint?: string;
  fallbackReason?: string;
  cacheWarning?: string;
  issues: readonly ContentIssue[];
}
export function bundledProgramLoad(program: LearningProgram = initialProgram): ProgramLoad {
  return { program, source: 'bundled', weeks: program.weeks.map(w => w.number), issues: [] };
}
export async function loadSchoolProgram(options: { fetcher?: typeof fetch; timeoutMs?: number;
  build?: typeof buildSeedProgram; cache?: ProgramCache; now?: () => Date } = {}): Promise<ProgramLoad> {
  const { fetcher = fetch, timeoutMs = 5000, build = buildSeedProgram, cache, now = () => new Date() } = options;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let issues: readonly ContentIssue[] = [];
  try {
    const remote = async () => {
      const response = await fetcher(REMOTE_PROGRAM_URL, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload: unknown = await response.json();
      const checked = inspectProgramPayload(payload, build);
      if (controller.signal.aborted) throw new Error('Chargement annulé.');
      issues = checked.issues;
      if (!checked.program || !checked.payload) throw new Error(issues.map(i => `${i.path} : ${i.message}`).join('\n'));
      // Non-security change marker, also works on HTTP LAN installs without SubtleCrypto.
      let hash = 0xcbf29ce484222325n;
      for (const byte of new TextEncoder().encode(JSON.stringify(payload))) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
      const fingerprint = hash.toString(16).padStart(16, '0');
      return { checked, fingerprint };
    };
    const { checked, fingerprint } = await Promise.race([remote(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Délai de chargement dépassé.')); }, timeoutMs);
    })]);
    const program = checked.program!;
    const lastSuccessfulFetch = now().toISOString();
    // Semantic diagnostics still reach the catalogs. Never cache a program with errors.
    const valid = !checked.issues.some(issue => issue.severity === 'error');
    const cached = !valid || !cache || cache.save({ payload: checked.payload!, fetchedAt: lastSuccessfulFetch, fingerprint });
    console.info('[Milo] Loaded remote program');
    return { program, source: 'remote', weeks: program.weeks.map(w => w.number), lastSuccessfulFetch,
      revision: checked.payload?.contentRevision, fingerprint, issues: checked.issues,
      cacheWarning: valid ? (cached ? undefined : 'La copie hors connexion n’a pas pu être enregistrée.')
        : 'Le programme contient des erreurs ; il ne remplace pas la dernière copie validée.' };
  } catch (error) {
    const fallbackReason = error instanceof Error ? error.message : 'Échec du chargement du programme.';
    const previous = cache?.load();
    if (previous) {
      const checked = inspectProgramPayload(previous.payload);
      if (checked.program) return { program: checked.program, source: 'last-good', weeks: checked.program.weeks.map(w => w.number),
        lastSuccessfulFetch: previous.fetchedAt, revision: previous.payload.contentRevision,
        fingerprint: previous.fingerprint, fallbackReason, issues: [...issues, ...checked.issues] };
    }
    console.info('[Milo] Using bundled program fallback');
    return { ...bundledProgramLoad(), fallbackReason, issues };
  } finally { clearTimeout(timer); }
}

/** Compatibility API for pure consumers/tests; browser startup opts into cache and diagnostics. */
export async function loadBaseProgram(fetcher: typeof fetch = fetch, timeoutMs = 5000,
  build: typeof buildSeedProgram = buildSeedProgram): Promise<LearningProgram> {
  return (await loadSchoolProgram({ fetcher, timeoutMs, build })).program;
}
