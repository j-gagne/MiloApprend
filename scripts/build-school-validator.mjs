import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? 'artifacts/school-program-validator');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
// Provenance must describe the application code actually bundled, not an unrelated HEAD.
git('diff', '--exit-code', 'HEAD', '--', 'src');
if (git('ls-files', '--others', '--exclude-standard', 'src')) throw new Error('Untracked application source: commit before packaging.');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const options = { absWorkingDir: root, entryPoints: ['scripts/portable-school-validator.mjs'], bundle: true,
  platform: 'node', format: 'esm', target: 'node22', write: false, metafile: true,
  legalComments: 'inline', define: { __VALIDATOR_METADATA__: '{}' } };
const discovery = await build(options);
const sourceFiles = Object.keys(discovery.metafile.inputs).filter(file => !file.startsWith('<')).sort();
const sourceHashes = Object.fromEntries(sourceFiles.map(file => [file.replaceAll('\\', '/'), hash(readFileSync(resolve(root, file)))]));
const metadata = { name: 'milo-school-validator', version: '1.0.0', applicationCommit: git('rev-parse', 'HEAD'),
  minimumNodeVersion: '22', sourceFingerprint: hash(JSON.stringify(sourceHashes)), sourceHashes };
const result = await build({ ...options, define: { __VALIDATOR_METADATA__: JSON.stringify(metadata) } });
const externalImports = [...new Set(Object.values(result.metafile.outputs).flatMap(value => value.imports.filter(i => i.external).map(i => i.path)))];
if (externalImports.some(name => !name.startsWith('node:'))) throw new Error(`Non-builtin dependency: ${externalImports}`);
mkdirSync(out, { recursive: true });
const bytes = result.outputFiles[0].contents;
writeFileSync(resolve(out, 'milo-school-validator.mjs'), bytes);
copyFileSync(resolve(root, 'docs/portable-school-validator.md'), resolve(out, 'README.md'));
copyFileSync(resolve(root, 'docs/school-program-authoring.md'), resolve(out, 'school-program-authoring.md'));
writeFileSync(resolve(out, 'manifest.json'), JSON.stringify({ ...metadata, externalImports,
  bundleSha256: hash(bytes), authoringSpecificationSha256: hash(readFileSync(resolve(out, 'school-program-authoring.md'))) }, null, 2) + '\n');
process.stdout.write(`Built ${relative(root, out)} (${bytes.length} bytes); application ${metadata.applicationCommit}\n`);
