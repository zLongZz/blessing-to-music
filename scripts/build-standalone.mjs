import {readFile, writeFile, rename, rm, readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
// Reproduce the archived wedding entry independently of the current BtM version.
const weddingVersion = '1.1.0';
// The explicit manifest keeps user inputs, generated outputs and machine settings out of the release.
const modules = [
  'arrangement', 'arrangement-baseline', 'arrangement-evidence', 'arrangement-performance',
  'arrangement-score', 'blessing-music-bridge', 'blessing-semantics', 'contextual-semantics',
  'discover-recordings', 'music-function-v2', 'portable-wave', 'recorded-render', 'recording-to-music', 'sampled-render',
  'semantic-evidence', 'speech-evidence', 'speech-transcriber', 'text-model-reader',
  'text-selection', 'text-to-music', 'text-to-music-cli'
];
const sourceFiles = [
  ...modules.map(name => 'src/' + name + '.mjs'),
  'scripts/transcribe-local-whisper.py', 'scripts/decode-iina-audio.py',
  'examples/blessings.jsonl', 'examples/config.json', 'examples/blessing-readings-v1.json',
  'examples/text-to-music/arrangement-v1.json', 'LICENSE',
  ...['tonejs-midi', 'midi-file', 'array-flatten', 'wav-encoder'].map(name => 'licenses/' + name + '.txt')
];
// Use only recordings listed in the distributed instrument bank.
const bank = JSON.parse(await readFile(join(root, 'samples/bank.json'), 'utf8'));
const recordings = new Set(bank.instruments.flatMap(instrument => instrument.samples.map(sample => sample.file)));
for (const file of recordings) {
  if (!file.split('/').every(part => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)) || !file.endsWith('.wav'))
    throw new Error('Invalid bundled sample name: ' + file);
  sourceFiles.push('samples/' + file);
}
sourceFiles.push('samples/bank.json', 'samples/SOURCES.md');
for (const name of await readdir(join(root, 'samples')))
  if (name.endsWith('.txt')) sourceFiles.push('samples/' + name);
const files = new Map(sourceFiles.map(file => [file, join(root, file)]));
// @tonejs/midi ships a self-contained UMD entry. Its nested MIT notices are included above.
for (const [pkg, expected, entries] of [
  ['@tonejs/midi', '2.0.28', ['package.json', 'build/Midi.js']],
  ['wav-encoder', '1.3.0', ['package.json', 'index.js']]
]) {
  const manifest = require.resolve(pkg + '/package.json');
  const resolvedPackage = JSON.parse(await readFile(manifest, 'utf8'));
  if (resolvedPackage.version !== expected) throw new Error('Unexpected build dependency ' + pkg + '@' + resolvedPackage.version);
  for (const entry of entries) {
    const source = join(dirname(manifest), entry);
    files.set('node_modules/' + pkg + '/' + entry, source);
  }
}
const contents = [];
for (const [name, path] of [...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
  contents.push([name, (await readFile(path)).toString('base64')]);
}
const blob = gzipSync(JSON.stringify(contents), {level: 9});
blob[9] = 255; // Standardize the gzip OS header across build hosts.
const data = blob.toString('base64').match(/.{1,1024}/g).join('\n');
const template = await readFile(join(root, 'scripts', 'standalone-wrapper.mjs.in'), 'utf8');
const entry = template.replace('__APP_VERSION__', JSON.stringify(weddingVersion)).replace('__BUNDLE_DATA__', data);
const dist = join(root, 'wedding-music.mjs');
const temp = dist + '.' + randomUUID() + '.tmp';
try {
  await writeFile(temp, entry, {flag: 'wx', mode: 0o755});
  await rename(temp, dist);
} finally { await rm(temp, {force: true}); }
console.log('wedding-music.mjs · ' + Buffer.byteLength(entry) + ' bytes');
