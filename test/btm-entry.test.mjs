import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('public BtM entry renders the community duet from the bundled bank outside the repository', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const cwd = await mkdtemp(join(tmpdir(), 'btm-entry-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const example = join(root, 'examples', 'text-to-music');
  const out = join(cwd, 'result');
  execFileSync(process.execPath, [join(root, 'btm.mjs'), '--input', join(example, 'station.jsonl'),
    '--config', join(example, 'research-community.json'), '--stems', '--out', out], { cwd });
  const report = JSON.parse(await readFile(join(out, 'render.json'), 'utf8'));
  assert.equal(report.renderer, 'recorded-samples');
  assert.equal(report.duration, 15);
  assert.deepEqual((await readdir(join(out, 'stems'))).sort(), ['cello.wav', 'piano.wav']);
  assert.match(await readFile(join(out, 'notation', 'full.musicxml'), 'utf8'), /score-partwise/);
  assert.equal((await readFile(join(out, 'music.wav'))).toString('ascii', 0, 4), 'RIFF');
});
