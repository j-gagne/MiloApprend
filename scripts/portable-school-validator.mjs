import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inspectForReport, compareRevisions, eligibilityReport } from './school-program-report.mjs';

const validator = __VALIDATOR_METADATA__;
const help = `Milo school program validator ${validator.version}
node milo-school-validator.mjs program.json [--previous previous.json] [--output report.json]
node milo-school-validator.mjs --version
Offline; Node.js 22 or newer. No npm install. Input files are never modified.
Exit codes: 0 valid (warnings allowed), 1 invalid content/JSON, 2 usage/I/O/internal error.
GitHub CI remains the authoritative publication gate.`;
let output;
function emit(report) {
  const json = JSON.stringify(report, null, 2) + '\n';
  if (output) writeFileSync(output, json, 'utf8');
  else process.stdout.write(json);
}
function read(path) {
  const bytes = readFileSync(path);
  const input = { file: path, sha256: createHash('sha256').update(bytes).digest('hex') };
  try { return { input, payload: JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')) }; }
  catch (error) { return { input, parseError: { severity: 'error', code: 'invalid-json', path: '$',
    message: error.message, locationPrecision: 'related-container',
    locations: [{ jsonPath: '$', jsonPointer: '', exists: true }] } }; }
}
try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') process.stdout.write(help + '\n');
  else if (args.length === 1 && args[0] === '--version') emit({ validator });
  else {
    let file, previousFile;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--previous' || args[i] === '--output') {
        const option = args[i], value = args[++i];
        if (!value || value.startsWith('--')) throw new Error(`Missing value for ${option}`);
        if (option === '--previous') previousFile = value; else output = value;
      } else if (!args[i].startsWith('--') && !file) file = args[i];
      else throw new Error(`Unexpected argument: ${args[i]}`);
    }
    if (!file) throw new Error(help);
    // Refuse to overwrite either source, including relative aliases and symlinks.
    const { resolve } = await import('node:path');
    const { realpathSync, existsSync } = await import('node:fs');
    const actual = path => existsSync(path) ? realpathSync(path) : resolve(path);
    if (output && [file, previousFile].filter(Boolean).some(path => actual(path) === actual(output)))
      throw new Error('The output path must not overwrite an input file.');
    const current = read(file);
    const prior = previousFile ? read(previousFile) : undefined;
    const checked = current.parseError ? undefined : inspectForReport(current.payload);
    const previousChecked = prior && !prior.parseError ? inspectForReport(prior.payload) : undefined;
    const validation = checked?.validation ?? { valid: false, errors: 1, warnings: 0,
      semanticValidationCompleted: false, issues: [current.parseError] };
    const report = { reportVersion: 1, validator, input: current.input, validation,
      eligibility: checked ? eligibilityReport(current.payload, checked) : { status: 'unavailable', reason: 'Invalid JSON syntax.' },
      ...(prior ? { previous: { input: prior.input, validation: previousChecked?.validation ?? {
        valid: false, errors: 1, warnings: 0, semanticValidationCompleted: false, issues: [prior.parseError] } },
        comparison: checked && previousChecked ? compareRevisions(prior.payload, current.payload, previousChecked, checked)
          : { status: 'unavailable', reason: 'One revision has invalid JSON syntax.' } } : {}) };
    emit(report);
    process.exitCode = validation.valid && !prior?.parseError ? 0 : 1;
  }
} catch (error) {
  process.stderr.write(JSON.stringify({ validator, failure: { code: 'tool-error', message: error.message } }) + '\n');
  process.exitCode = 2;
}
