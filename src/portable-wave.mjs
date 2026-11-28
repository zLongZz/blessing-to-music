// Small deterministic preview synthesizer. Each GM family uses a generated wavetable.
const rate = 48000;
const size = 2048, mask = size - 1;
const tau = 2 * Math.PI;

const piano = { partials: [1,.38,.2,.08,.045,.025], attack: .006, decay: .85, release: .20 };
const mallet = { partials: [1,.15,.32,.04,.12], attack: .003, decay: 2.5, release: .22 };
const organ = { partials: [1,.48,.50,.13,.12,.07], attack: .014, decay: .06, release: .08 };
const pluck = { partials: [1,.46,.22,.13,.08,.06], attack: .006, decay: 1.65, release: .14 };
const bass = { partials: [1,.51,.19,.07,.04], attack: .012, decay: .65, release: .12 };
const bowed = { partials: [1,.45,.32,.23,.19,.16,.12,.075,.05], attack: .076, decay: .09, release: .16, vibrato: .0024 };
const brass = { partials: [1,.58,.46,.28,.18,.11,.06], attack: .042, decay: .11, release: .105, vibrato: .0017 };
const reed = { partials: [1,.17,.48,.09,.28,.045,.14], attack: .035, decay: .14, release: .11, vibrato: .0019 };
const flute = { partials: [1,.075,.105,.035], attack: .041, decay: .1, release: .10, vibrato: .002 };
const families = [piano, mallet, organ, pluck, bass, bowed, bowed, brass, reed, flute, reed, bowed, mallet, pluck, mallet, piano];
const tableCache = new Map();
const sine = Float32Array.from({ length:size + 1 }, (_, i) => Math.sin(i * tau / size));

function waveAt(table, phase) {
  const whole = Math.floor(phase), i = whole & mask;
  return table[i] + (phase - whole) * (table[i + 1] - table[i]);
}

function noteTable(profile, freq) {
  // Leave room for the two-semitone pitch wheel when dropping harmonics near Nyquist.
  const count = Math.min(profile.partials.length, Math.floor(rate / (2 * freq * 1.125)));
  const key = families.indexOf(profile) + ':' + count;
  let table = tableCache.get(key);
  if (table) return table;
  table = new Float32Array(size + 1);
  for (let i = 0; i <= size; i++) {
    for (let h = 1; h <= count; h++)
      table[i] += profile.partials[h - 1] * Math.sin(i * tau * h / size);
  }
  tableCache.set(key, table);
  return table;
}

function events(values = []) {
  return values.map(e => ({frame: Math.round(e.time * rate), value: e.value}))
    .sort((a,b) => a.frame - b.frame);
}

// Index of the first event strictly after the frame.
function nextEvent(list, frame) {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].frame <= frame) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function pedalEnd(off, pedal, limit) {
  const i = nextEvent(pedal, off);
  if (i === 0 || pedal[i - 1].value < .5) return off;
  for (let j = i; j < pedal.length; j++)
    if (pedal[j].value < .5) return Math.min(limit, pedal[j].frame);
  return limit;
}

function pitched(mono, note, profile, bends, pedal) {
  const start = Math.max(0, Math.round(note.time * rate));
  const off = pedalEnd(Math.round((note.time + note.duration) * rate), pedal, mono.length);
  const end = Math.min(mono.length, off + Math.ceil(profile.release * rate));
  const freq = 440 * 2 ** ((note.midi - 69) / 12);
  const wave = noteTable(profile, freq);
  const attackFrames = profile.attack * rate, releaseFrames = profile.release * rate;
  const loss = Math.exp(-profile.decay / rate);
  const level = .31 * note.velocity ** 1.35;
  let bendIndex = nextEvent(bends, start);
  const step = freq * size / rate;
  let delta = step * 2 ** ((bends[bendIndex-1]?.value ?? 0) / 6);
  let phase = 0, vibratoPhase = 0, envelope = 1;
  for (let i = start; i < end; i++) {
    while (bendIndex < bends.length && bends[bendIndex].frame <= i)
      delta = step * 2 ** (bends[bendIndex++].value / 6);
    const age = i - start;
    const attack = Math.min(1, age / attackFrames);
    const release = Math.min(1, (off + releaseFrames - i) / releaseFrames);
    mono[i] += waveAt(wave, phase) * envelope * attack * release * release * level;
    let vibrato = 0;
    if (profile.vibrato) {
      vibrato = profile.vibrato * Math.min(1, age / (rate * .30)) * waveAt(sine, vibratoPhase);
      vibratoPhase += size * 5.1 / rate;
    }
    phase += delta * (1 + vibrato);
    envelope *= loss;
  }
}

function drum(mono, note) {
  const start = Math.max(0, Math.round(note.time * rate));
  const kick = note.midi === 35 || note.midi === 36;
  const snare = note.midi === 38 || note.midi === 40;
  const metal = note.midi >= 49;
  const length = Math.min(metal ? .70 : .34, Math.max(.06, note.duration + (metal ? .3 : .08)));
  const end = Math.min(mono.length, start + Math.ceil(length * rate));
  let state = (start ^ ((note.midi + 1) << 20) ^ 12345) >>> 0;
  let phase = 0, lastNoise = 0;
  const level = .27 * note.velocity ** 1.35;
  for (let i = start; i < end; i++) {
    const t = (i - start) / rate;
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const noise = state / 2147483648 - 1;
    const high = .55 * (noise - lastNoise);
    lastNoise = noise;
    phase += (kick ? 46 + 83 * Math.exp(-34 * t) : 175 + note.midi * .2) * size / rate;
    const body = waveAt(sine,phase);
    const sound = kick ? body : snare ? .55 * noise + .45 * body : high;
    mono[i] += sound * level * Math.min(1,t * 700) * Math.exp(-6 * t / length);
  }
}

function addTrack(track, mix, mono, left, right) {
  const controls = track.controlChanges ?? {};
  const bends = events(track.pitchBends), pedal = events(controls[64]);
  const profile = families[Math.floor(track.instrument.number / 8)] ?? piano;
  for (const note of track.notes) {
    if (track.channel === 9) drum(mono,note);
    else pitched(mono,note,profile,bends,pedal);
  }
  const indices = [7,10,11,91];
  const values = {7:(mix.volume ?? 90) / 127, 10:(mix.pan ?? 64) / 127, 11:112/127, 91:(mix.reverbSend ?? 18)/127};
  const automation = indices.flatMap(cc => events(controls[cc]).map(e => ({...e, cc})))
    .sort((a,b) => a.frame - b.frame);
  let frame = 0, next = 0;
  while (frame < mono.length) {
    while (next < automation.length && automation[next].frame <= frame) {
      const event = automation[next++];
      values[event.cc] = event.value;
    }
    const stop = Math.min(mono.length, automation[next]?.frame ?? mono.length);
    const gain = values[7] * values[11], angle = values[10] * Math.PI / 2;
    const l = gain * Math.cos(angle), r = gain * Math.sin(angle);
    const wet = gain * values[91] * .23;
    for (; frame < stop; frame++) {
      const sample = mono[frame];
      left[frame] += sample * l;
      right[frame] += sample * r;
      if (wet && sample) {
        if (frame + 1231 < left.length) left[frame + 1231] += sample * wet;
        if (frame + 1837 < right.length) right[frame + 1837] += sample * wet * .83;
        if (frame + 3167 < left.length) left[frame + 3167] += sample * wet * .38;
      }
    }
  }
}

function stereoWav(left, right) {
  const frames = left.length, sizeBytes = frames * 4;
  const bytes = Buffer.allocUnsafe(44 + sizeBytes);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + sizeBytes, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(2,22);
  bytes.writeUInt32LE(rate,24); bytes.writeUInt32LE(rate * 4,28);
  bytes.writeUInt16LE(4,32); bytes.writeUInt16LE(16,34); bytes.write('data',36); bytes.writeUInt32LE(sizeBytes,40);
  let peak = 0;
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = Math.min(1.5, .88 / (peak || 1)) * 32767;
  const fade = Math.min(frames, Math.round(.025 * rate));
  for (let i = 0, p = 44; i < frames; i++, p += 4) {
    const scale = gain * Math.min(1, (frames - 1 - i) / fade);
    bytes.writeInt16LE(Math.round(left[i] * scale), p);
    bytes.writeInt16LE(Math.round(right[i] * scale), p + 2);
  }
  return bytes;
}

/** Render a compiled score using generated waveforms. No sample bank or external synth is needed. */
export function renderPortableWav(piece) {
  if (!Number.isFinite(piece.duration) || piece.duration <= 0 || piece.duration > 300)
    throw new RangeError('Preview duration must be greater than zero and at most 300 seconds');
  const frames = Math.round(piece.duration * rate);
  const left = new Float32Array(frames), right = new Float32Array(frames), mono = new Float32Array(frames);
  for (const track of piece.midi.tracks) {
    if (!track.notes.length) continue;
    mono.fill(0);
    addTrack(track, piece.trackMix?.[track.name] ?? {}, mono, left, right);
  }
  return {wavBytes: stereoWav(left,right), duration:piece.duration, sampleRate:rate, renderer:'procedural-preview'};
}
