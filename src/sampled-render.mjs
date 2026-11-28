import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import wavEncoder from 'wav-encoder';

// A single-file installation resolves the optional package in the user's working directory.
const projectRequire = createRequire(import.meta.url);
const localRequire = createRequire(resolve('package.json'));
let synthEntry;
for (const candidate of [localRequire, projectRequire]) {
  try {
    synthEntry = candidate.resolve('js-synthesizer');
    break;
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
}
if (!synthEntry)
  throw new Error('采样渲染需要在当前目录安装 js-synthesizer。运行 npm install --no-save js-synthesizer@1.13.0 后重试。');
const synthRequire = createRequire(synthEntry);
const JSSynth = synthRequire(synthEntry);
JSSynth.Synthesizer.initializeWithFluidSynthModule(synthRequire('js-synthesizer/libfluidsynth'));
export const SAMPLE_RATE = 48000;

function mixSettings(track) {
  if (track.name.includes('French horn')) return { volume: 98, pan: 46 };
  if (track.name.includes('trumpet')) return { volume: 88, pan: 72 };
  if (track.name.startsWith('Main theme piano')) return { volume: 112, pan: 61 };
  if (track.name.startsWith('Main theme flute')) return { volume: 112, pan: 84 };
  if (track.name.startsWith('Main theme strings')) return { volume: 67, pan: 40 };
  if (track.name.startsWith('Countermelody')) return { volume: 70, pan: 86 };
  if (track.name.startsWith('Guest ')) return { volume: 97, pan: 66 };
  if (track.name === 'Foundation strings') return { volume: 66, pan: 44 };
  if (track.name === 'Foundation bass') return { volume: 83, pan: 59 };
  return { volume: 78, pan: 57 };
}

export async function renderSampled(midi, durationSeconds, { soundfontPath, startSeconds = 0, trackMix = {}, allowPercussion = false } = {}) {
  if (!soundfontPath) throw new Error('A sampled SoundFont file is required; no synthetic fallback');
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 300) throw new Error('Invalid render duration');
  if (!Number.isFinite(startSeconds) || startSeconds < 0) throw new Error('Invalid render start');
  await JSSynth.waitForReady();
  const bytes = await readFile(soundfontPath);
  const synth = new JSSynth.Synthesizer();
  const settings = { initialGain: 0.55, polyphony: 256, reverbActive: true, chorusActive: false,
    reverbRoomSize: 0.55, reverbDamp: 0.4, reverbWidth: 0.8, reverbLevel: 0.35 };
  synth.init(SAMPLE_RATE, settings);
  try {
    synth.setInterpolation(7);
    const bank = await synth.loadSFont(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const events = [];
    const instrumentReport = [];
    const channels = new Set();
    for (const track of midi.tracks.filter(track => track.notes.length)) {
      if (channels.has(track.channel)) throw new Error('Sampled renderer requires independent track channels');
      channels.add(track.channel);
      if (track.channel === 9 && !allowPercussion) throw new Error('Percussion channel is not used in this arrangement');
      const presetBank = track.channel === 9 ? 128 : 0;
      const mix = { ...mixSettings(track), ...trackMix[track.name] };
      for (const key of ['volume', 'pan']) {
        if (!Number.isInteger(mix[key]) || mix[key] < 0 || mix[key] > 127) throw new Error(`Invalid track mix ${key}`);
      }
      const reverbSend = mix.reverbSend ?? (track.instrument.number === 0 ? 24 : 36);
      if (!Number.isInteger(reverbSend) || reverbSend < 0 || reverbSend > 127) throw new Error('Invalid reverb send');
      const preset = synth.getSFontObject(bank)?.getPreset(presetBank, track.instrument.number);
      if (!preset) throw new Error(`Missing sampled preset: ${track.instrument.number}`);
      synth.midiProgramSelect(track.channel, bank, preset.bankNum, preset.num);
      let initialBend;
      for (const bend of track.pitchBends ?? []) {
        if (!Number.isFinite(bend.value) || Math.abs(bend.value) > 1) throw new Error('Invalid normalized MIDI pitch bend');
        const value = Math.min(16383, Math.round(8192 + bend.value * 8192));
        if (bend.time < startSeconds) initialBend = value;
        else if (bend.time < startSeconds + durationSeconds) {
          events.push({ frame: Math.round((bend.time - startSeconds) * SAMPLE_RATE), bend: value, channel: track.channel });
        }
      }
      if (initialBend !== undefined) synth.midiPitchBend(track.channel, initialBend);
      const initialControls = new Map([[7, mix.volume], [10, mix.pan], [11, 112], [64, 0], [91, reverbSend]]);
      for (const controller of initialControls.keys()) {
        const controls = [...(track.controlChanges?.[controller] ?? [])].sort((a, b) => a.time - b.time);
        for (const control of controls) {
          if (!Number.isFinite(control.time) || !Number.isFinite(control.value) || control.value < 0 || control.value > 1)
            throw new Error('Invalid MIDI control event');
          const value = Math.round(control.value * 127);
          if (control.time <= startSeconds) {
            initialControls.set(controller, value);
            continue;
          }
          const frame = Math.round((control.time - startSeconds) * SAMPLE_RATE);
          if (frame < durationSeconds * SAMPLE_RATE) events.push({ frame, controller, value, channel: track.channel });
        }
        synth.midiControl(track.channel, controller, initialControls.get(controller));
      }
      instrumentReport.push({ track: track.name, channel: track.channel, bank: preset.bankNum, program: preset.num,
        presetName: preset.name, notes: track.notes.length, volume: initialControls.get(7),
        pan: initialControls.get(10), reverbSend: initialControls.get(91) });
      for (const n of track.notes) {
        const start = Math.max(0, Math.round((n.time - startSeconds) * SAMPLE_RATE));
        const end = Math.round((n.time + n.duration - startSeconds) * SAMPLE_RATE);
        if (end <= 0 || start >= durationSeconds * SAMPLE_RATE) continue;
        events.push({ frame: start, on: true, channel: track.channel, pitch: n.midi, velocity: Math.round(n.velocity * 127) });
        events.push({ frame: end, on: false, channel: track.channel, pitch: n.midi });
      }
    }
    const priority = event => event.controller !== undefined || event.bend !== undefined ? 1 : event.on ? 2 : 0;
    events.sort((a, b) => a.frame - b.frame || priority(a) - priority(b));
    const frames = Math.round(durationSeconds * SAMPLE_RATE);
    const channelsOut = [new Float32Array(frames), new Float32Array(frames)];
    let cursor = 0;
    let next = 0;
    while (cursor < frames) {
      while (next < events.length && events[next].frame <= cursor) {
        const event = events[next++];
        if (event.bend !== undefined) synth.midiPitchBend(event.channel, event.bend);
        else if (event.controller !== undefined) synth.midiControl(event.channel, event.controller, event.value);
        else if (event.on) synth.midiNoteOn(event.channel, event.pitch, event.velocity);
        else synth.midiNoteOff(event.channel, event.pitch);
      }
      const end = Math.min(frames, cursor + 4096, next < events.length ? events[next].frame : frames);
      if (end <= cursor) throw new Error('MIDI event cursor did not advance');
      synth.render(channelsOut.map(channel => channel.subarray(cursor, end)));
      cursor = end;
    }
    const fadeFrames = Math.min(frames, Math.round(1.2 * SAMPLE_RATE));
    for (const channel of channelsOut) {
      for (let i = 0; i < fadeFrames; i++) channel[frames - 1 - i] *= i / fadeFrames;
    }
    return { renderer: 'fluidsynth-sf2', channels: channelsOut, sampleRate: SAMPLE_RATE, settings, instruments: instrumentReport,
      soundfontSha256: createHash('sha256').update(bytes).digest('hex') };
  } finally { synth.close(); }
}

export function masterSampled(channels) {
  let rawPeak = 0;
  for (const channel of channels) for (const sample of channel) {
    if (!Number.isFinite(sample)) throw new Error('Non-finite sampled audio');
    rawPeak = Math.max(rawPeak, Math.abs(sample));
  }
  if (rawPeak < 1e-5) throw new Error('Sampled render is silent');
  const gain = Math.min(4, 0.79 / rawPeak);
  const output = channels.map(channel => channel.map(sample => sample * gain));
  const channelStats = output.map(channel => {
    let squares = 0;
    let peak = 0;
    for (const value of channel) { peak = Math.max(peak, Math.abs(value)); squares += value * value; }
    return { peak, rms: Math.sqrt(squares / channel.length) };
  });
  return { channels: output, rawPeak, gain, channelStats };
}

export async function encodeSampled(channels) {
  return Buffer.from(await wavEncoder.encode({ sampleRate: SAMPLE_RATE, channelData: channels }, { bitDepth: 24 }));
}
