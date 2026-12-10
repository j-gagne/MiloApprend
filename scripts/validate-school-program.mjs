import { readFileSync } from 'node:fs';
import { inspectProgramPayload } from '../src/content/program-input.ts';

// Invoke with Node 22+ --experimental-strip-types; no npm install or duplicated rules.
try {
  const path = process.argv[2];
  if (!path) throw new Error('Usage: node --experimental-strip-types scripts/validate-school-program.mjs program.json');
  const result = inspectProgramPayload(JSON.parse(readFileSync(path, 'utf8')));
  for (const issue of result.issues) console.log(JSON.stringify(issue));
  const errors = result.issues.filter(issue => issue.severity === 'error').length;
  console.log(JSON.stringify({ weeks: result.program?.weeks.map(w => w.number) ?? [], errors,
    warnings: result.issues.filter(issue => issue.severity === 'warning').length }));
  process.exitCode = !result.program || errors ? 1 : 0;
} catch (error) {
  console.error(JSON.stringify({ severity: 'error', code: 'invalid-program-file', path: '$',
    message: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
}
