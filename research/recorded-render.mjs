import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freemem } from 'node:os';
import wavEncoder from 'wav-encoder';

const rate = 48000;
const releaseSeconds = { piano: .23, pluck: .19, bowed: .13, wind: .10, percussion: .45 };
const shortSeconds = { piano: .28, pluck: .28, bowed: .38, wind: .32, percussion: .30 };
const isByte = n => Number.isInteger(n) && n >= 0 && n <= 127;
const toFrame = seconds => Math.round(seconds * rate);

async function openBank(bankPath) {
  if (!bankPath) throw new Error('实录渲染须指定采样库清单');
  const path = bankPath instanceof URL ? fileURLToPath(bankPath) : resolve(bankPath);
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  if (manifest.format !== 'recorded-instruments-v1' || !Array.isArray(manifest.instruments))
    throw new Error('录音库应为 recorded-instruments-v1 格式');
  const programs = new Map();
  for (const instrument of manifest.instruments) {
    const { program, name, kind, samples } = instrument;
    if (!isByte(program) || !name || !Object.hasOwn(releaseSeconds, kind) || !Array.isArray(samples) || !samples.length)
      throw new Error('录音库的乐器缺少名称、音色编号或采样');
    const key = kind === 'percussion' ? 'kit-' + program : program;
    if (programs.has(key)) throw new Error('录音库含重复的音色编号 ' + key);
    const groups = new Map();
    for (const s of samples) {
      if (typeof s.file !== 'string' || !s.file || /^(?:[a-zA-Z]:|[/\\])/.test(s.file) ||
          s.file.split(/[/\\]/).some(part => part === '..' || !part) ||
          !isByte(s.root) || !['short', 'sustain'].includes(s.articulation) ||
          !isByte(s.velocity) || s.velocity === 0 || !Number.isInteger(s.take) || s.take < 1 ||
          (s.attackOffsetSeconds !== undefined && (!Number.isFinite(s.attackOffsetSeconds) || s.attackOffsetSeconds < 0)))
        throw new Error('录音库中的采样路径、音高、奏法、力度或演奏编号无效');
      const layer = [s.root, s.articulation, s.velocity].join('/');
      const group = groups.get(layer) ?? { layer, root: s.root, articulation: s.articulation, velocity: s.velocity, takes: [] };
      if (group.takes.some(t => t.take === s.take)) throw new Error('同一层中出现重复的演奏编号 ' + layer);
      group.takes.push(s);
      groups.set(layer, group);
    }
    for (const group of groups.values()) group.takes.sort((a, b) => a.take - b.take);
    programs.set(key, { program, name, kind, groups: [...groups.values()] });
  }
  return { programs, directory: dirname(path) };
}

export async function recordedPrograms(bankPath) {
  const {programs} = await openBank(bankPath);
  return [...programs.keys()].filter(Number.isInteger);
}

function instrumentFor(track, bank) {
  const program = track.instrument.number;
  if (track.channel !== 9) return bank.programs.get(program);
  const kit = bank.programs.get('kit-' + program);
  if (kit && track.notes.every(note => kit.groups.some(group => group.root === note.midi))) return kit;
}

// Accept ordinary PCM WAV with optional metadata chunks on either side of "data".
function decodeWave(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('采样必须是 PCM16 WAV 文件');
  let format, data;
  for (let p = 12; p + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', p, p + 4);
    const size = bytes.readUInt32LE(p + 4);
    const start = p + 8;
    if (start + size > bytes.length) throw new Error('WAV 文件不完整');
    if (type === 'fmt ' && size >= 16) {
      format = { code: bytes.readUInt16LE(start), channels: bytes.readUInt16LE(start + 2),
        sampleRate: bytes.readUInt32LE(start + 4), bits: bytes.readUInt16LE(start + 14) };
    } else if (type === 'data') data = bytes.subarray(start, start + size);
    p = start + size + (size % 2);
  }
  if (format?.code !== 1 || format.bits !== 16 || ![1, 2].includes(format.channels) ||
      format.sampleRate < 1 || format.sampleRate > 384000 || !data?.length || data.length % (2 * format.channels))
    throw new Error('采样需要使用单声道或立体声的 16 位 PCM WAV');
  const frames = data.length / (2 * format.channels);
  if (frames < 2) throw new Error('WAV 采样过短');
  const left = new Float32Array(frames + 1);
  const right = format.channels === 1 ? left : new Float32Array(frames + 1);
  for (let i = 0, p = 0; i < frames; i++, p += format.channels * 2) {
    left[i] = data.readInt16LE(p) / 32768;
    if (format.channels === 2) right[i] = data.readInt16LE(p + 2) / 32768;
  }
  return { left, right, frames, sampleRate: format.sampleRate };
}

// Pairwise comparisons must opt in on both sides. This index depends only on
// absolute onset, never on the number of preceding notes. Stagger reuse on
// several grids so repeated notes on regular subdivisions still vary.
function stableTakePosition(note, ppq) {
  const beat = Number.isFinite(note.ticks) && ppq>0 ? note.ticks/ppq : note.time;
  return Math.floor(beat/4) + Math.floor(beat) + Math.floor(beat*2) + Math.floor(beat*4);
}

function pickTake(instrument, note, rotations, maxPitchShift, position) {
  const detached = instrument.kind !== 'piano' && note.duration < shortSeconds[instrument.kind];
  const desired = note.articulation ?? (detached ? 'short' : 'sustain');
  const velocity = Math.round(note.velocity * 127);
  let best, distance = Infinity;
  for (const group of instrument.groups) {
    if (instrument.kind === 'percussion' && group.root !== note.midi) continue;
    if (maxPitchShift !== undefined && Math.abs(note.midi-group.root) > maxPitchShift) continue;
    // Prefer an available articulation near this pitch; avoid shifting a remote take by octaves.
    const cost = Math.abs(note.midi - group.root) + .065 * Math.abs(velocity - group.velocity) +
      (group.articulation === desired ? 0 : 5);
    if (cost < distance) { distance = cost; best = group; }
  }
  if (!best) return null;
  if (position !== undefined) return {take:best.takes[position % best.takes.length],desired};
  const rotationKey = note.midi + '/' + best.layer;
  const index = rotations.get(rotationKey) ?? 0;
  rotations.set(rotationKey, (index + 1) % best.takes.length);
  return {take:best.takes[index], desired};
}

function upperBound(events, frame) {
  let start = 0, end = events.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (events[middle].frame <= frame) start = middle + 1;
    else end = middle;
  }
  return start;
}

function trackControls(track, mix) {
  const cc = track.controlChanges ?? {};
  const settings = { 7: (mix.volume ?? 100) / 127, 10: (mix.pan ?? 64) / 127,
    11: 1, 91: (mix.reverbSend ?? 24) / 127, bend: 0 };
  const events = [];
  for (const key of [7, 10, 11, 91, 'bend']) {
    const source = key === 'bend' ? track.pitchBends : cc[key];
    for (const item of source ?? []) {
      if (!Number.isFinite(item.time) || !Number.isFinite(item.value) || item.value > 1 ||
          item.value < (key === 'bend' ? -1 : 0)) throw new Error('MIDI 演奏控制值无效');
      events.push({ frame: Math.max(0, toFrame(item.time)), key, value: item.value });
    }
  }
  events.sort((a, b) => a.frame - b.frame);
  const changes = [];
  function snapshot(frame) {
    const gain = settings[7] * settings[11], angle = settings[10] * Math.PI * .5;
    return { frame, left: Math.cos(angle) * gain, right: Math.sin(angle) * gain,
      room: gain * settings[91] * .5, pitch: 2 ** (settings.bend / 6) };
  }
  changes.push(snapshot(0));
  for (const event of events) {
    settings[event.key] = event.value;
    if (changes.at(-1).frame === event.frame) changes.pop();
    changes.push(snapshot(event.frame));
  }
  const pedal = (cc[64] ?? []).map(e => ({ frame: toFrame(e.time), value: e.value })).sort((a, b) => a.frame - b.frame);
  return { changes, pedal };
}

function releaseFrame(note, pedal, frames) {
  const off = toFrame(note.time + note.duration);
  const after = upperBound(pedal, off);
  if (!after || pedal[after - 1].value < .5) return off;
  for (let i = after; i < pedal.length; i++) if (pedal[i].value < .5) return pedal[i].frame;
  return frames;
}

function addNote(bus, automation, instrument, note, take, sound) {
  const { loopStart, loopEnd } = take;
  const loop = loopStart !== undefined || loopEnd !== undefined;
  if (loop && (!Number.isInteger(loopStart) || !Number.isInteger(loopEnd) ||
      loopStart < 0 || loopEnd > sound.frames || loopEnd - loopStart < 8)) throw new Error('无效的采样循环区间 ' + take.file);
  const blend = loop ? Math.min(Math.round(sound.sampleRate * .006), Math.floor((loopEnd - loopStart) / 4)) : 0;
  const start = Math.max(0, toFrame(note.time - (take.attackOffsetSeconds ?? 0)));
  const off = releaseFrame(note, automation.pedal, bus.left.length);
  const release = toFrame(releaseSeconds[instrument.kind]);
  const stop = Math.min(bus.left.length, off + release);
  const baseStep = sound.sampleRate / rate * 2 ** ((note.midi - take.root) / 12);
  const volume = Math.pow(note.velocity, 1.25);
  let pos = 0, next = upperBound(automation.changes, start), i = start;
  while (i < stop) {
    const state = automation.changes[next - 1];
    const end = Math.min(stop, automation.changes[next]?.frame ?? stop);
    const step = baseStep * state.pitch;
    for (; i < end; i++, pos += step) {
      if (loop && pos >= loopEnd) pos = loopStart + blend + (pos - loopEnd) % (loopEnd - loopStart - blend);
      if (pos >= sound.frames) return;
      const n = Math.floor(pos), t = pos - n;
      let l = sound.left[n] + (sound.left[n + 1] - sound.left[n]) * t;
      let r = sound.right[n] + (sound.right[n + 1] - sound.right[n]) * t;
      if (loop && blend > 0 && pos >= loopEnd - blend) {
        const offset = pos - (loopEnd - blend), head = loopStart + Math.floor(offset);
        const a = offset / blend;
        l += (sound.left[head] + (sound.left[head + 1] - sound.left[head]) * t - l) * a;
        r += (sound.right[head] + (sound.right[head + 1] - sound.right[head]) * t - r) * a;
      }
      const tail = i < off ? 1 : 1 - (i - off) / release;
      const endFade = loop ? 1 : Math.min(1, (sound.frames - pos) / Math.max(1, .004 * sound.sampleRate));
      const gain = volume * tail * tail * endFade;
      bus.left[i] += gain * state.left * l;
      bus.right[i] += gain * state.right * r;
      bus.room[i] += gain * state.room * (l + r);
    }
    next++;
  }
}

function finishMix({ left, right, room }, sharedGain) {
  // All tracks share the same early reflections and short diffuse stereo tail.
  const delays = [[941, 'left', .21], [1283, 'right', .22], [1847, 'right', .12], [2237, 'left', .13]];
  for (const [delay, side, level] of delays) {
    const output = side === 'left' ? left : right;
    let damped = 0;
    const line = new Float32Array(delay);
    let cursor = 0;
    for (let i = 0; i < output.length; i++) {
      const reflection = line[cursor];
      damped += .49 * (reflection - damped);
      line[cursor] = room[i] + .53 * damped;
      output[i] += level * damped;
      if (++cursor === delay) cursor = 0;
    }
  }
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = sharedGain ?? (peak > .87 ? .87 / peak : 1);
  const fade = Math.min(left.length, toFrame(.014));
  for (let i = 0; i < left.length; i++) {
    const level = gain * Math.min(1, (left.length - 1 - i) / fade);
    left[i] *= level;
    right[i] *= level;
  }
  return {peak:peak * gain,gain};
}

export async function renderRecorded(piece, {bankPath, writeStem, maxPitchShift, stableSamples=false} = {}) {
  if (typeof stableSamples !== 'boolean') throw new TypeError('stableSamples 须为布尔值');
  if (!Number.isFinite(piece.duration) || piece.duration <= 0 ||
      (maxPitchShift !== undefined && (!Number.isInteger(maxPitchShift) || maxPitchShift < 0)))
    throw new RangeError('实录时长或采样移调上限无效');
  const frames = toFrame(piece.duration);
  if (frames < 1 || frames*6+128 >= 2**32 || frames*(writeStem ? 42 : 30) > freemem()*.7)
    throw new RangeError('当前时长超过可用渲染内存或单个 WAV 容量');
  const bank = await openBank(bankPath);
  const tracks = piece.midi.tracks.filter(track => track.notes.length);
  const parts = tracks.map(track => {
    const instrument = instrumentFor(track, bank);
    if (!instrument) throw new Error('录音库未覆盖声部 ' + track.name + '（MIDI 音色 ' + track.instrument.number + '）');
    return {track,instrument};
  });
  const newBus = () => ({left:new Float32Array(frames), right:new Float32Array(frames), room:new Float32Array(frames)});
  const bus = newBus();
  const instruments = [], cache = new Map(), prepared = [];
  for (const {track,instrument} of parts) {
    const automation = trackControls(track, piece.trackMix?.[track.name] ?? {});
    const rotations = new Map(), counts = new Map(), notes = [];
    for (const note of track.notes) {
      if (!isByte(note.midi) || !Number.isFinite(note.time) || note.time < 0 ||
          !Number.isFinite(note.duration) || note.duration <= 0 || !Number.isFinite(note.velocity) ||
          note.velocity < 0 || note.velocity > 1) throw new Error('MIDI 音符参数无效');
      const position = stableSamples ? stableTakePosition(note,piece.midi.header?.ppq) : undefined;
      const match = pickTake(instrument,note,rotations,maxPitchShift,position);
      if (!match) throw new Error('没有满足移调限制的采样：' + track.name + ' · MIDI ' + note.midi);
      const {take,desired} = match;
      const shift = note.midi - take.root;
      if (!cache.has(take.file)) cache.set(take.file, decodeWave(await readFile(resolve(bank.directory, take.file))));
      addNote(bus,automation,instrument,note,take,cache.get(take.file));
      counts.set(take,(counts.get(take) ?? 0)+1);
      notes.push({note,take,desired,shift});
    }
    instruments.push({track:track.name,program:track.instrument.number,name:instrument.name,noteCount:track.notes.length,
      articulationFallbacks:notes.filter(row => row.desired !== row.take.articulation).length,
      maxPitchShift:notes.reduce((max,row) => Math.max(max,Math.abs(row.shift)),0),
      events:notes.map(({note,take,desired,shift}) => ({pitch:note.midi,time:note.time,duration:note.duration,
        desired,actual:take.articulation,shift,file:take.file,take:take.take,
        attackOffsetSeconds:Math.min(note.time,take.attackOffsetSeconds ?? 0)})),
      samples:[...counts].map(([take,count]) => ({file:take.file,root:take.root,articulation:take.articulation,
        velocity:take.velocity,take:take.take,count}))});
    if (writeStem) prepared.push({track,instrument,automation,notes});
  }
  const {peak,gain} = finishMix(bus);
  const encode = output => wavEncoder.encode({sampleRate:rate,channelData:[output.left,output.right]}, {bitDepth:24});
  const bytes = await encode(bus);
  if (writeStem) {
    const stem = newBus();
    for (const {track,instrument,automation,notes} of prepared) {
      for (const channel of Object.values(stem)) channel.fill(0);
      for (const {note,take} of notes) addNote(stem,automation,instrument,note,take,cache.get(take.file));
      finishMix(stem,gain);
      await writeStem(track.name,Buffer.from(await encode(stem)));
    }
  }
  return {wavBytes:Buffer.from(bytes),duration:frames/rate,sampleRate:rate,renderer:'recorded-samples',peak,gain,instruments,...(stableSamples ? {stableSamples:true} : {})};
}
