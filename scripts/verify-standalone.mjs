import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const source = resolve(process.argv[2] ?? 'wedding-music.mjs');
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'wedding-portability-')));
const program = join(scratch, 'wedding-music.mjs');
const home = join(scratch, 'home');
const temp = join(scratch, 'temp');
const cwd = join(scratch, '试用目录 with spaces');
const bin = join(scratch, 'empty-bin');
const result = join(cwd, 'output');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));

async function checkWave(folder, seconds, bitDepth) {
  const wave = await readFile(join(folder, 'music.wav'));
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wave.toString('ascii', 8, 12), 'WAVE');
  let data;
  let sampleRate;
  for (let offset = 12; offset + 8 <= wave.length;) {
    const chunk = wave.toString('ascii', offset, offset + 4);
    const length = wave.readUInt32LE(offset + 4);
    assert.ok(offset + 8 + length <= wave.length, 'truncated WAV chunk');
    if (chunk === 'fmt ') {
      assert.equal(wave.readUInt16LE(offset + 8), 1, 'expected integer PCM');
      assert.equal(wave.readUInt16LE(offset + 10), 2, 'expected stereo WAV');
      sampleRate = wave.readUInt32LE(offset + 12);
      assert.equal(wave.readUInt16LE(offset + 22), bitDepth);
    }
    if (chunk === 'data') data = wave.subarray(offset + 8, offset + 8 + length);
    offset += 8 + length + (length % 2);
  }
  assert.ok(data?.some(value => value !== 0), 'silent WAV');
  assert.equal(data.length, Math.round(sampleRate * seconds) * 2 * (bitDepth / 8));
  return sampleRate;
}

try {
  await Promise.all([home, temp, cwd, bin].map(path => mkdir(path)));
  await copyFile(source, program);
  // Keep the verification offline even on network-enabled CI runners.
  const offlineGuard = join(scratch, 'offline.cjs');
  await writeFile(offlineGuard, [
    "const { Socket } = require('node:net');",
    "Socket.prototype.connect = function () { throw Error('Network access during standalone verification'); };",
  ].join('\n'));
  const guardPath = offlineGuard.replaceAll('\\', '/');
  const env = {
    HOME: home, USERPROFILE: home, LOCALAPPDATA: home, APPDATA: home,
    TMPDIR: temp, TMP: temp, TEMP: temp, PATH: bin,
    HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1',
    NODE_OPTIONS: '--require ' + JSON.stringify(guardPath),
  };
  if (process.platform === 'win32') {
    env.SystemRoot = process.env.SystemRoot;
    env.ComSpec = process.env.ComSpec;
  }
  const cli = (...args) => execute(process.execPath, [program, ...args], {
    cwd, env, timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true,
  });
  await cli('--help');
  await cli('--demo', '--out', 'example');
  const demo = await readJson(join(cwd, 'example', 'series.json'));
  assert.ok(demo.rounds[0].selected > 0 && demo.rounds[0].seconds > 0);
  const text = '我起初有点紧张。后来我渐渐平静下来。';
  const guests = [
    {id: 'guest-one', text},
    {id: 'guest-two', text: '祝你们新婚快乐！'},
  ];
  const config = {
    scene: '婚礼', purpose: '祝福', selection: {mode: 'all'},
    arrangement: {title: '测试乐句', targetSeconds: 21, emotionSelection: true, emotionPerformance: true},
  };
  await writeFile(join(cwd, 'guests.json'), JSON.stringify(guests));
  await writeFile(join(cwd, 'config.json'), JSON.stringify(config));
  await cli('--input', 'guests.json', '--config', 'config.json', '--out', 'output', '--wav');
  const analysis = await readJson(join(result, 'analysis.json'));
  assert.deepEqual(analysis.selection.ids, guests.map(g => g.id));
  const plan = await readJson(join(result, 'song-plan.json'));
  const [turn] = plan.arrangement.emotionTurns;
  assert.equal(turn.sourceId, guests[0].id);
  for (const span of [turn.before, turn.after]) {
    assert.equal(text.slice(span.start, span.end), span.quote);
  }
  assert.ok(plan.arrangement.cues.some(cue => cue.applied && cue.sourceId === turn.sourceId));
  const midi = await readFile(join(result, 'music.mid'));
  assert.equal(midi.toString('ascii', 0, 4), 'MThd');
  assert.ok(midi.indexOf('MTrk') >= 14);
  const report = await readJson(join(result, 'render.json'));
  assert.equal(report.renderer, 'recorded-samples');
  assert.equal(report.bitDepth, 24);
  assert.equal(report.channels, 2);
  assert.equal(report.sampleRate, 48000);
  assert.equal(await checkWave(result, plan.timing.actualSeconds, 24), report.sampleRate);
  assert.deepEqual(report.instruments.map(track => track.program).sort((a, b) => a - b), [0, 42]);
  assert.ok(report.instruments.every(track => Number.isInteger(track.noteCount) && track.noteCount > 0));

  await cli('--analysis', 'output/analysis.json', '--config', 'config.json', '--out', 'replay', '--wav', '--renderer', 'preview');
  const replay = join(cwd, 'replay');
  assert.equal((await readJson(join(replay, 'render.json'))).renderer, 'procedural-preview');
  await checkWave(replay, plan.timing.actualSeconds, 16);
  assert.deepEqual(await readFile(join(replay, 'music.mid')), midi);
  assert.deepEqual(await readJson(join(replay, 'score.json')), await readJson(join(result, 'score.json')));

  // A request for recordings must identify an unsupported voice rather than silently synthesize it.
  const unsupported = structuredClone(config);
  unsupported.arrangement.tracks = {lead: [127, 98, 55, 20], companion: [42, 91, 73, 22]};
  await writeFile(join(cwd, 'unsupported.json'), JSON.stringify(unsupported));
  await assert.rejects(cli('--analysis', 'output/analysis.json', '--config', 'unsupported.json',
    '--out', 'unsupported', '--wav', '--renderer', 'recorded'), error => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /实录|采样|音色|sample|recorded/i);
    return true;
  });

  const fallback = await cli('--analysis', 'output/analysis.json', '--config', 'unsupported.json',
    '--out', 'fallback', '--wav');
  const fallbackReport = await readJson(join(cwd, 'fallback', 'render.json'));
  assert.equal(fallbackReport.renderer, 'procedural-preview');
  assert.ok(fallbackReport.previewReason && fallback.stderr.includes(fallbackReport.previewReason));

  // An incomplete recording batch must leave its editable text for recovery.
  const manifest = [{id: 'recording-one', path: 'absent.wav'}];
  await writeFile(join(cwd, 'recordings.json'), JSON.stringify(manifest));
  await assert.rejects(cli('--recordings', 'recordings.json', '--transcribe-only', '--out', 'review'));
  const transcripts = await readJson(join(cwd, 'review', 'transcripts.json'));
  assert.equal(transcripts.texts[0].id, 'recording-one');
  assert.ok(transcripts.texts[0].error);
  transcripts.texts[0].text = '祝你们新婚快乐！';
  await writeFile(join(cwd, 'corrected.json'), JSON.stringify(transcripts));
  await cli('--input', 'corrected.json', '--out', 'recovered');
  const recovered = await readJson(join(cwd, 'recovered', 'analysis.json'));
  assert.equal(recovered.items[0].text, transcripts.texts[0].text);
  assert.deepEqual(await readdir(temp), [], 'temporary runtime files remain after CLI exit');
  console.log('Verified offline standalone composition, recorded and preview WAVs, score replay and transcript recovery.');
} finally {
  await rm(scratch, {recursive: true, force: true});
}
