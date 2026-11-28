import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Set this to GeneralUser GS to exercise the optional FluidSynth installation.
const soundfontPath = process.env.BLESSING_TEST_SF2;
test('SF2 plays the five MIDI controls and reports the preset used', { skip: !soundfontPath }, async () => {
  const { renderSampled } = await import('../src/sampled-render.mjs');
  const notes = [0, 0.5].map(time => ({ time, duration: 0.25, midi: 65, velocity: 0.7 }));
  const render = (controlChanges, startSeconds = 0) =>
    renderSampled({ tracks: [{ name: 'piano', channel: 0, instrument: { number: 0 }, notes, controlChanges }] },
      1.9, { soundfontPath, startSeconds });
  const baseline = await render({});
  assert.equal(baseline.renderer, 'fluidsynth-sf2');
  assert.equal(baseline.sampleRate, 48000);
  assert.equal(baseline.soundfontSha256, createHash('sha256').update(await readFile(soundfontPath)).digest('hex'));
  const [piano] = baseline.instruments;
  assert.equal(piano.bank, 0);
  assert.equal(piano.program, 0);
  assert.ok(piano.presetName.trim());

  for (const [cc, value] of [[7, 0], [10, 1], [11, 0], [64, 1], [91, 1]]) {
    const changed = await render({ [cc]: [{ time: 0.4, value }] });
    const earlier = Math.floor(baseline.sampleRate * 0.35);
    const later = Math.floor(baseline.sampleRate * 0.5);
    for (const [i, channel] of changed.channels.entries()) {
      const original = baseline.channels[i];
      assert.ok(channel.subarray(0, earlier).every((x, n) => x === original[n]), 'CC' + cc + ' fired early');
      assert.ok(channel.subarray(later).some((x, n) => Math.abs(x - original[later + n]) > 0.00001),
        'CC' + cc + ' did not change the rendered samples');
    }
  }

  const offset = 0.45;
  const excerpt = await render({ 10: [{ time: 0.4, value: 0 }] }, offset);
  const same = await render({ 10: [{ time: offset, value: 0 }] }, offset);
  assert.equal(excerpt.instruments[0].pan, 0);
  assert.deepEqual(excerpt.channels, same.channels);
});
