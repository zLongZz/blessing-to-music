/**
 * BtM 音乐函数 V2 · 基础音乐的编谱、演奏与渲染
 *
 * Θ=(M,R,H,I,V,F,D)，G 指定源材料、目标声部、作用段落及变换。
 * S=C_G(Θ)；(N,U,τ)=P(S;Θ)；X=QΛ(RenderΛ(N,U,τ,J,μ,T))。
 * 七个创作部分包含以下 31 类输入：
 * M  动机音高、分句、动机变换、句尾。
 * R  拍号、速度图、起音与休止、名义时值、微时差。
 * H  调中心与调式、和弦或音线、和声更换位置、低音、具体排列。
 * I  音源预设、音区与移调、发音与连接、踏板与弯音。
 * V  角色、进入退出、材料分配、声部依赖关系。
 * F  段落顺序、段落边界、跨段复用与发展、收束与余响。
 * D  逐音力度、分轨电平与表情、声像、混响、全曲电平。
 *
 * 新曲谱沿用 V2 原谱字段。key 是主音的 MIDI 键号，mode 可用命名调式或
 * 从主音开始的半音数组。form 每段为 [段名, 小节数, 拍号, 秒数, 速度形状?]。
 * 形状为 steady（默认）、free、rush、slow。段内时间均以四分音符为一拍。
 * tracks 每轨为 [program, volume, pan, reverbSend]，数值为 0–127；
 * track 名 kit 对应鼓组。tailSeconds 为段落结束后保留的秒数，默认 4。
 * phrases 中以“音级:拍数”记谱，省略拍数即一拍，- 表示休止，#、b 可变音。
 * entries 每项引用一份 phrase，指定 section（从 0 计）、track，另可给 at、
 * delay（拍）、stretch、transpose（半音）、gate、velocity（0–1）、velocityScale。
 * 材料编辑会传递给全部引用。演奏端再处理句内力度、段尾及同轨同键截短。
 *
 * 可选同步 write(ctx) 每段调用一次，按作品规则自由编排。ctx 提供 stage、bars、
 * width、length、start、controls、deg(音级)、each((小节序号,段内起拍)=>...)，
 * n(轨,键,拍,时长,力度)、line(轨,拍,谱字串,{unit,oct,shift,vol,gate})、
 * block(轨,拍,时长,键数组,力度,展开间隔)、drum(拍,鼓键,力度,时长)、
 * cc(轨,拍,0–127的值,控制器号=11)、bend(轨,拍,归一化值)。
 * 编谱保留 MIDI 控制，项目采样器实时处理表情、踏板和弯音，并使用各轨静态混音。
 *
 * 从项目根目录调用的最小示例：两声部每四小节重述一次，共 176 秒加 4 秒余响。
 *
 *   import { composeMusicV2, renderMusicV2 } from './research/music-function-v2.mjs';
 *   import { writeFile } from 'node:fs/promises';
 *   const piece = composeMusicV2({
 *     title: '双声部练习', key: 62, mode: 'major',
 *     form: [['追奏', 64, '4/4', 176]], tailSeconds: 4,
 *     tracks: { violin: [40, 96, 46, 28], cello: [42, 92, 75, 34] },
 *     phrases: { theme: '1:2 3 5 6:2 5:2 3:2 2:2 1:4' },
 *     entries: Array.from({ length: 16 }, (_, i) => [
 *       { section: 0, track: 'violin', phrase: 'theme', at: 16*i },
 *       { section: 0, track: 'cello', phrase: 'theme', at: 16*i, delay: 4, transpose: -12 }
 *     ]).flat()
 *   });
 *   const { midiBytes, wavBytes } = await renderMusicV2(piece);
 *   await writeFile('music.mid', midiBytes);
 *   await writeFile('music.wav', wavBytes);
 *
 * 乐谱测试可直接检查 piece.midi 或 encodeMidiV2(piece.midi)，无需加载音源。
 * 有专属编排器的原作可传 composeMusicV2(controls => 原编排器(controls), controls)。
 * 模块只返回结果，由调用方决定是否写盘。WAV 使用本项目的采样器与音色文件。
 */
import assert from 'node:assert/strict';
import midiPackage from '@tonejs/midi';

const { Midi } = midiPackage;
const scales = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11], mix: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  eastern: [0, 1, 4, 5, 7, 8, 10]
};
const clip = (value, min, max) => Math.min(max, Math.max(min, value));
const byte = value => Number.isInteger(value) && value >= 0 && value <= 127;
const positive = value => Number.isFinite(value) && value > 0;

function setTimeline(header, form) {
  assert.ok(Array.isArray(form) && form.length, 'form must contain at least one section');
  const sections = [];
  const tempos = [];
  const signatures = [];
  let cursor = 0;
  for (const [name, bars, meter, seconds, shape = 'steady'] of form) {
    assert.ok(typeof name === 'string' && name && Number.isSafeInteger(bars) && bars > 0, 'invalid section name or bars');
    assert.ok(positive(seconds) && ['steady', 'slow', 'rush', 'free'].includes(shape), 'invalid section duration or tempo shape');
    assert.match(meter, /^\d+\/\d+$/);
    const [num, den] = meter.split('/').map(Number);
    assert.ok(num > 0 && num <= 255 && den > 0 && Number.isInteger(Math.log2(den)), 'invalid MIDI time signature');
    const width = num * 4 / den;
    sections.push({ name, bars, width, start: cursor, length: bars * width });
    if (signatures.at(-1)?.timeSignature.join('/') !== meter) {
      signatures.push({ ticks: Math.round(cursor * header.ppq), timeSignature: [num, den] });
    }
    const weights = Array.from({ length: bars }, (_, i) => {
      const phase = i / (bars - 1 || 1);
      if (shape === 'slow') return .80 + .52 * phase ** 2;
      if (shape === 'rush') return 1.14 - .27 * i / (bars - 1 || 1);
      if (shape === 'free') return 1 + .13 * Math.sin(i * 2.12) + .08 * Math.sin(i * .78);
      return 1;
    });
    const total = weights.reduce((a, b) => a + b);
    for (const [i, weight] of weights.entries()) {
      const bpm = 60 * width / (seconds * weight / total);
      if (!tempos.length || Math.abs(tempos.at(-1).bpm - bpm) > .0001) {
        tempos.push({ ticks: Math.round((cursor + i * width) * header.ppq), bpm });
      }
    }
    cursor += bars * width;
  }
  header.tempos = tempos;
  header.timeSignatures = signatures;
  header.update();
  return sections;
}

export function parsePhrase(notation) {
  assert.ok(typeof notation === 'string' && notation.trim(), 'empty phrase');
  return notation.trim().split(/\s+/).map(token => {
    const [pitch, duration = '1', extra] = token.split(':');
    const length = Number(duration);
    assert.ok(extra === undefined && positive(length) && /^(?:-|[b#]?-?\d+)$/.test(pitch), 'invalid token ' + token);
    return [pitch, length];
  });
}

export function resolveScale(mode) {
  const scale = Array.isArray(mode) ? mode : Object.hasOwn(scales, mode) && scales[mode];
  assert.ok(Array.isArray(scale) && scale[0] === 0 && scale.every((v,i) => Number.isInteger(v) &&
    v >= 0 && v < 12 && (i === 0 || scale[i-1] < v)), 'invalid octave scale');
  return scale;
}

export function pitchForDegree(value, key, scale) {
  const match = /^([b#]?)(-?\d+)$/.exec(value);
  assert.ok(match, 'invalid scale degree ' + value);
  const index = Number(match[2]) - 1;
  const size = scale.length;
  const accidental = match[1] === 'b' ? -1 : Number(match[1] === '#');
  return key + Math.floor(index / size) * 12 + scale[((index % size) + size) % size] + accidental;
}

// Old project composers return either a ready piece or {midi, plan}.
function fromComposer(result) {
  assert.ok(result?.midi?.header && Array.isArray(result.midi.tracks), 'composer must return a MIDI score');
  if (positive(result.duration)) return result;
  const { midi, plan } = result;
  assert.ok(positive(plan?.durationSeconds), 'composer must supply duration including the tail');
  return { midi, title: plan.title, duration: plan.durationSeconds, trackMix: plan.trackMix,
    sections: plan.sections.map(s => ({ title: s.name, seconds: s.startSeconds })), plan };
}

/** Compile a new spec or call an existing synchronous work-specific compiler. */
export function composeMusicV2(spec, controls = {}) {
  if (typeof spec === 'function') return fromComposer(spec(controls));
  const { title, form, key, mode, tailSeconds = 4, phrases = {}, entries = [], write } = spec;
  assert.ok(typeof title === 'string' && title && byte(key), 'invalid title or tonic MIDI key');
  const scale = resolveScale(mode);
  assert.ok(Number.isFinite(tailSeconds) && tailSeconds >= 0, 'invalid tailSeconds');
  assert.ok(Array.isArray(entries) && (entries.length || typeof write === 'function'), 'supply entries or write(ctx)');
  const midi = new Midi();
  midi.name = title;
  const sections = setTimeline(midi.header, form);
  const tracks = new Map();
  const trackMix = Object.create(null);
  let channel = 0;
  for (const [name, settings] of Object.entries(spec.tracks)) {
    assert.ok(name && Array.isArray(settings) && settings.length === 4 && settings.every(byte), 'invalid track ' + name);
    const [program, volume, pan, reverbSend] = settings;
    const track = midi.addTrack();
    track.name = name;
    track.channel = name === 'kit' ? 9 : channel++;
    if (channel === 9) channel++;
    assert.ok(track.channel < 16, 'independent MIDI channels exhausted');
    track.instrument.number = program;
    for (const [number, value] of [[7, volume], [10, pan], [91, reverbSend]]) {
      track.addCC({ number, ticks: 0, value: value / 127 });
    }
    tracks.set(name, { track, pending: [] });
    trackMix[name] = { volume, pan, reverbSend };
  }
  assert.ok(tracks.size > 0, 'supply at least one track');
  const bySection = sections.map(() => []);
  for (const entry of entries) {
    assert.ok(Number.isInteger(entry.section) && bySection[entry.section], 'unknown section');
    assert.ok(tracks.has(entry.track) && Object.hasOwn(phrases, entry.phrase), 'unknown track or phrase');
    bySection[entry.section].push(entry);
  }
  const cache = new Map();
  assert.ok(spec.sectionKeys === undefined || (Array.isArray(spec.sectionKeys) && spec.sectionKeys.length === sections.length),
    'sectionKeys must match the section timeline');
  for (const [stage, section] of sections.entries()) {
    const tonal = spec.sectionKeys?.[stage];
    const localKey = tonal?.key ?? key;
    const localScale = tonal?.mode === undefined ? scale : resolveScale(tonal.mode);
    assert.ok(byte(localKey), 'invalid local tonic MIDI key');
    const degree = value => pitchForDegree(value,localKey,localScale);
    const { length, start, bars, width } = section;
    const tick = beat => Math.round((start + beat) * midi.header.ppq);
    function note(id, pitch, at, duration, velocity = .68, articulation) {
      assert.ok(tracks.has(id) && byte(pitch) && [at,duration,velocity].every(Number.isFinite), 'invalid note on ' + id);
      if (at < 0 || at >= length - (controls.notated ? 0 : .006) || duration <= 0) return;
      const onset = tick(at);
      const end = tick(Math.min(length - (controls.notated ? 0 : .004), at + duration));
      if (end <= onset) return;
      const expression = .014 * Math.sin(at * 1.67 + id.length + stage * .74);
      tracks.get(id).pending.push({ midi: pitch, ticks: onset, durationTicks: end - onset, articulation,
        velocity: clip(velocity + expression, .12, .95) });
    }
    function line(id, at, notation, { unit = 1, oct = 0, shift = 0, vol = .70, gate = .93, articulation } = {}) {
      assert.ok(positive(unit) && positive(gate) && Number.isInteger(oct) && Number.isInteger(shift), 'invalid phrase transform');
      if (!cache.has(notation)) cache.set(notation, parsePhrase(notation));
      const phrase = cache.get(notation);
      for (const [i, [pitch, count]] of phrase.entries()) {
        const beats = count * unit;
        if (pitch !== '-') {
          const velocity = vol + .027 * Math.sin(i * 3.14 / phrase.length) + (i === 0 ? .024 : 0);
          note(id, degree(pitch) + oct * 12 + shift, at, beats * gate, velocity, articulation);
        }
        at += beats;
      }
      return at;
    }
    const each = callback => { for (let bar = 0; bar < bars; bar++) callback(bar, bar * width); };
    const block = (id, at, duration, voicing, velocity = .51, spread = 0) =>
      voicing.forEach((p, i) => note(id, p, at + i * spread, duration - i * spread, velocity - i * .008));
    const drum = (at, pitch, velocity = .65, duration = .13) => note('kit', pitch, at, duration, velocity);
    function cc(id, at, value, number = 11) {
      assert.ok(tracks.has(id) && byte(number) && [at,value].every(Number.isFinite), 'invalid controller');
      if (at >= 0 && at < length) tracks.get(id).track.addCC({ number, ticks: tick(at), value: clip(value / 127, 0, 1) });
    }
    function bend(id, at, value) {
      assert.ok(tracks.has(id) && [at,value].every(Number.isFinite), 'invalid pitch bend');
      if (at >= 0 && at < length) tracks.get(id).track.addPitchBend({ ticks: tick(at), value: clip(value, -1, .9998) });
    }
    for (const entry of bySection[stage]) {
      const { track, phrase, at = 0, delay = 0, stretch = 1, transpose = 0,
        gate = .93, velocity = .70, velocityScale = 1, articulation } = entry;
      assert.ok([at,delay,velocity,velocityScale].every(Number.isFinite) &&
        velocity >= 0 && velocity <= 1 && velocityScale >= 0, 'invalid phrase entry');
      assert.ok(articulation === undefined || ['short','sustain'].includes(articulation), 'invalid articulation');
      line(track, at + (controls.notated ? 0 : delay), phrases[phrase], { unit: stretch, shift: transpose,
        gate:controls.notated ? 1 : gate, vol: velocity * velocityScale, articulation });
    }
    if (write) write.call(spec, { ...section, stage, controls, n: note, line, deg: degree, each, block, cc, bend, drum });
  }
  // Same-key re-attacks end the previous note. Simultaneous copies keep the strongest attack.
  for (const { track, pending } of tracks.values()) {
    pending.sort((a, b) => a.ticks - b.ticks || b.velocity - a.velocity);
    const last = new Map();
    const retained = [];
    for (const event of pending) {
      const previous = last.get(event.midi);
      if (previous?.ticks === event.ticks) continue;
      if (previous && previous.ticks + previous.durationTicks > event.ticks) previous.durationTicks = event.ticks - previous.ticks;
      last.set(event.midi, event);
      retained.push(event);
    }
    for (const event of retained) {
      track.addNote(event);
      if (event.articulation) track.notes.at(-1).articulation = event.articulation;
    }
  }
  const seconds = beat => midi.header.ticksToSeconds(Math.round(beat * midi.header.ppq));
  const duration = form.reduce((sum, section) => sum + section[3], tailSeconds);
  return { midi, trackMix, title, duration,
    sections: sections.map(s => ({ title: s.name, seconds: seconds(s.start) })), excerpt: spec.excerpt };
}

/** Encode normalized pitch wheels using the project's signed 14-bit MIDI writer. */
export function encodeMidiV2(midi) {
  if (!midi.tracks.some(track => track.pitchBends.length)) return Buffer.from(midi.toArray());
  const copy = new Midi();
  copy.fromJSON(midi.toJSON());
  for (const [i, original] of midi.tracks.entries()) {
    const track = copy.tracks[i];
    track.pitchBends = [];
    for (const bend of original.pitchBends) {
      track.addPitchBend({ ticks: bend.ticks, value: clip(Math.round(bend.value * 8192), -8192, 8191) });
    }
  }
  return Buffer.from(copy.toArray());
}

/** Render the compiled piece using the existing V2 project audio chain, without writing to disk. */
export async function renderMusicV2(piece, {
  soundfontPath, bankPath, writeStem, maxPitchShift, stableSamples=false
} = {}) {
  assert.equal(typeof stableSamples,'boolean','stableSamples 须为布尔值');
  if (!bankPath && !soundfontPath) bankPath = new URL('../samples/bank.json', import.meta.url);
  if (bankPath) {
    assert.ok(!soundfontPath, '请单独选择实录采样库或 SF2');
    const {renderRecorded} = await import('./recorded-render.mjs');
    const compiled = fromComposer(piece);
    return {...await renderRecorded(compiled,{bankPath,writeStem,maxPitchShift,stableSamples}),midiBytes:encodeMidiV2(compiled.midi)};
  }
  assert.ok(!stableSamples,'stableSamples 仅适用于实录采样库');
  assert.ok(!writeStem && maxPitchShift === undefined, '实录分轨和采样移调上限须搭配采样库');
  const resolvedSoundfont = soundfontPath;
  const { renderSampled, masterSampled, encodeSampled } = await import('../src/sampled-render.mjs');
  const { midi, duration, trackMix } = fromComposer(piece);
  const rendered = await renderSampled(midi, duration, { soundfontPath:resolvedSoundfont, trackMix, allowPercussion: true });
  const master = masterSampled(rendered.channels);
  return { midiBytes: encodeMidiV2(midi), wavBytes: await encodeSampled(master.channels),
    duration, soundfontSha256: rendered.soundfontSha256 };
}
