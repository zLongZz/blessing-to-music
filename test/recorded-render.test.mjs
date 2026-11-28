import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import wavEncoder from 'wav-encoder';
import { renderRecorded, supportsRecorded } from '../src/recorded-render.mjs';

const sampleRate = 12000;

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'recorded renderer '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = ['short-1', 'short-2', 'quiet', 'loud'];
  for (const [i, name] of files.entries()) {
    const samples = Float32Array.from({ length: sampleRate / 3 }, (_, f) =>
      .32 * Math.sin(f * 2 * Math.PI * (240 + i * 60) / sampleRate));
    const audio = { sampleRate, channelData: [samples] };
    await writeFile(join(dir, name + '.wav'), Buffer.from(await wavEncoder.encode(audio, {bitDepth: 16})));
  }
  const bankPath = join(dir, 'bank.json');
  const sample = (file, articulation, velocity, take) => ({
    file: file + '.wav', articulation, velocity, take, root: 60,
    loopStart: 801, loopEnd: 2801,
  });
  const instrument = { program: 42, name: 'Cello', kind: 'bowed', samples: [
    sample('short-1', 'short', 78, 1), sample('short-2', 'short', 78, 2),
    sample('quiet', 'sustain', 44, 1), sample('loud', 'sustain', 106, 1),
  ] };
  await writeFile(bankPath, JSON.stringify({ format: 'recorded-instruments-v1', instruments: [instrument] }));
  return bankPath;
}

function piece(notes, controls = {}, bends = []) {
  return { duration: 1.2, midi: { tracks: [{ name: 'cello', channel: 0, instrument: { number: 42 }, notes,
    controlChanges: controls, pitchBends: bends }] }, trackMix: { cello: { volume: 127, pan: 0, reverbSend: 0 } } };
}

function note(time, duration, velocity = .62, midi = 60) { return { time, duration, velocity, midi }; }

function readChannel(bytes, channel, startSeconds, seconds) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(24), 48000);
  assert.equal(bytes.readUInt16LE(34), 24);
  assert.equal(bytes.readUInt16LE(22), 2);
  const start = 44 + Math.round(startSeconds * 48000) * 6 + channel * 3;
  return Array.from({ length: Math.round(seconds * 48000) }, (_, i) =>
    bytes.readIntLE(start + i * 6, 3) / 8388608);
}

function rms(x) { return Math.sqrt(x.reduce((sum, sample) => sum + sample ** 2, 0) / x.length); }
function cycles(x) { return x.reduce((sum, sample, i) => sum + (i > 0 && x[i-1] <= 0 && sample > 0 ? 1 : 0), 0); }

test('recorded notes retain starts and use duration, velocity layers and independent take rotation', async t => {
  const bankPath = await fixture(t);
  const score = piece([note(.05, .05), note(.15, .05), note(.26, .05), note(.38, .45, .34), note(.43, .5, .88)]);
  const before = structuredClone(score);
  assert.equal(await supportsRecorded(score, {bankPath}), true);
  const audio = await renderRecorded(score, {bankPath});
  assert.deepEqual(score, before);
  assert.deepEqual(audio.instruments[0].samples.map(s => [s.file, s.count]), [
    ['short-1.wav', 2], ['short-2.wav', 1], ['quiet.wav', 1], ['loud.wav', 1],
  ]);
  assert.equal(audio.instruments[0].noteCount, 5);
  assert.equal(audio.wavBytes.length, 44 + 6 * 48000 * score.duration);
  assert.ok(audio.peak > 0 && audio.peak <= .87001);
  assert.equal(rms(readChannel(audio.wavBytes, 0, 0, .05)), 0);
  assert.ok(rms(readChannel(audio.wavBytes, 0, .0501, .025)) > .01);
  assert.deepEqual((await renderRecorded(score, {bankPath})).wavBytes, audio.wavBytes);
});

test('pedal extends held audio, controllers pan and mute it, and pitch wheel bends without retriggering', async t => {
  const bankPath = await fixture(t);
  const notes = [note(.05, .06)];
  const controls = {
    10: [{time: .4, value: 1}], 64: [{time: .08, value: 1}, {time: .75, value: 0}],
    11: [{time: .65, value: 0}, {time: .71, value: 1}],
    7: [{time: .72, value: .5}],
  };
  const bends = [{time: .51, value: 1}];
  const audio = await renderRecorded(piece(notes, controls, bends), {bankPath});
  const channel = (c, t, s) => readChannel(audio.wavBytes, c, t, s);
  assert.ok(rms(channel(0, .2, .08)) > .025);
  assert.equal(rms(channel(1, .2, .08)), 0);
  assert.ok(rms(channel(1, .42, .08)) > .025);
  assert.ok(rms(channel(0, .42, .08)) < .000001);
  assert.ok(cycles(channel(1, .52, .12)) > cycles(channel(1, .4, .12)));
  assert.equal(rms(channel(1, .66, .04)), 0);
  assert.ok(rms(channel(1, .73, .015)) < rms(channel(1, .42, .015)) * .65);
  assert.equal(rms(channel(1, .90, .04)), 0);
  const plain = await renderRecorded(piece(notes), {bankPath});
  assert.equal(rms(readChannel(plain.wavBytes, 0, .3, .04)), 0);
});

test('uncovered programs and drum channels cannot borrow a melodic preset', async t => {
  const bankPath = await fixture(t);
  const score = piece([note(.05, .06)]);
  for (const [program, channel] of [[0, 0], [42, 9]]) {
    score.midi.tracks[0].instrument.number = program;
    score.midi.tracks[0].channel = channel;
    assert.equal(await supportsRecorded(score, {bankPath}), false);
    await assert.rejects(renderRecorded(score, {bankPath}), /未覆盖/);
  }
});

test('stereo source channels stay separate and a shared room send can add a decay', async t => {
  const bankPath = await fixture(t);
  const left = new Float32Array(sampleRate / 3), right = new Float32Array(left.length);
  left[0] = .65;
  const source = await wavEncoder.encode({ sampleRate, channelData: [left, right] }, {bitDepth: 16});
  const path = join(dirname(bankPath), 'short-1.wav');
  await writeFile(path, Buffer.from(source));
  const dry = piece([note(.10, .02)], {10: [{time: 0, value: .5}]});
  const wet = structuredClone(dry);
  wet.midi.tracks[0].controlChanges[91] = [{time: 0, value: 1}];
  assert.equal(rms(readChannel((await renderRecorded(dry, {bankPath})).wavBytes, 1, .10, .11)), 0);
  const withRoom = await renderRecorded(wet, {bankPath});
  assert.ok(rms(readChannel(withRoom.wavBytes, 1, .12, .12)) > .00001);
});
