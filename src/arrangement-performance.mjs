import assert from 'node:assert/strict';
import { composeMusicV2 } from './music-function-v2.mjs';

// Performance choices for a locally quoted state. Gate and velocity are relative
// to the written part; they are not measurements of emotion in the speaker.
const expression = {
  reluctance: {gate: .71, dynamics: .80}, tension: {gate: .67, dynamics: 1.12},
  worry: {gate: .75, dynamics: .88}, ease: {gate: 1.07, dynamics: .98},
  joy: {gate: .88, dynamics: 1.14}, sadness: {gate: .91, dynamics: .77},
  excitement: {gate: .83, dynamics: 1.21}
};
const gestures = ['auto', 'articulation', 'dynamics', 'entry'];
const round = value => Math.round(value * 1e6) / 1e6;
// A chronological pivot alone ("天亮了") carries no second player. For an
// automatic answering entry, require an explicitly directed human action.
const personalReply = /(?:朝|冲|向|对|给)(?:我|我们|你|你们)(?:轻轻|又|也|悄悄)?(?:点(?:了点|点|了一下)?头|挤(?:了一下|了挤)?眼|眨(?:了眨|了一下)?眼|笑(?:了笑|了一下)|挥(?:挥|了挥)?手|招(?:招|了招)?手)|(?:你|他|她)(?:轻轻|又|也)?(?:握(?:紧|住)了?我的手|拍(?:了拍|了一下)我的肩)/u;

function sectionLength([, bars, meter]) {
  const [num, den] = meter.split('/').map(Number);
  return bars * 4 * num / den;
}

function soundingNotes(spec, sectionIndex, length) {
  const notes = [];
  for (const [entryIndex, entry] of spec.entries.entries()) {
    if (entry.section !== sectionIndex) continue;
    let at = (entry.at ?? 0) + (entry.delay ?? 0);
    const tokens = spec.phrases[entry.phrase].trim().split(/\s+/);
    for (const [index, token] of tokens.entries()) {
      const [pitch, count = '1'] = token.split(':');
      const beats = Number(count) * (entry.stretch ?? 1);
      if (pitch !== '-' && at >= 0 && at < length - .006) {
        notes.push({entryIndex, entry, index, pitch, at, beats,
          release: Math.min(length - .004, at + beats * (entry.gate ?? .93))});
      }
      at += beats;
    }
  }
  return notes.sort((a, b) => a.at - b.at);
}

function namedPhrase(phrases, base, notation) {
  let name = base;
  for (let suffix = 2; Object.hasOwn(phrases, name); suffix++) name = base + '_' + suffix;
  phrases[name] = notation;
  return name;
}

function changeValue(gesture, entry, style) {
  if (gesture === 'dynamics') {
    const scale = entry.velocityScale ?? 1;
    const velocity = entry.velocity ?? .70;
    // An explicitly silent or already saturated phrase must not acquire a new accent.
    const effective = velocity * scale;
    if (effective <= .12 || effective >= .95) return scale;
    const goal = style.dynamics > 1 ? Math.max(effective, Math.min(.90, effective * style.dynamics)) :
      Math.min(effective, Math.max(.16, effective * style.dynamics));
    return round(goal / velocity);
  }
  const gate = entry.gate ?? .93;
  // Keep authored overlaps and very short detached attacks.
  if (gate > 1 || gate < .38) return gate;
  return round(Math.min(.995, Math.max(.38, gate * style.gate)));
}

// Keep token count, rest positions and original entry start in every mask. V2
// computes attack variation from the token index and phrase length, so splitting
// a melody into newly indexed short phrases would alter unrelated velocities.
function applyMasks(spec, edits, field) {
  const phrases = {...spec.phrases};
  const entries = spec.entries.flatMap((entry, entryIndex) => {
    const targets = edits.get(entryIndex);
    if (!targets) return [entry];
    const tokens = spec.phrases[entry.phrase].trim().split(/\s+/);
    const groups = new Map();
    for (const [index, token] of tokens.entries()) {
      if (token.split(':')[0] === '-') continue;
      const value = targets.get(index) ?? null;
      if (!groups.has(value)) groups.set(value, new Set());
      groups.get(value).add(index);
    }
    if (groups.size === 1) return [{...entry, [field]: groups.keys().next().value}];
    return Array.from(groups, ([value, keep]) => {
      const notation = tokens.map((token, index) => keep.has(index) ? token : token.replace(/^[^:]+/, '-')).join(' ');
      const phrase = namedPhrase(phrases, entry.phrase + '_arr' + entryIndex, notation);
      return value === null ? {...entry, phrase} : {...entry, phrase, [field]: value};
    });
  });
  return {...spec, phrases, entries};
}

// Same-pitch collisions can hide a gate edit, or let a velocity edit switch
// which of two simultaneous notes survives. Verify the compiled effect.
function localMidiChange(original, revised, track, gesture, start, end) {
  const score = spec => {
    const {midi} = composeMusicV2(spec);
    const notes = midi.tracks.find(t => t.name === track).notes;
    return {ppq:midi.header.ppq, byKey:new Map(notes.map(n => [n.ticks + '/' + n.midi,
      {at:n.ticks, end:n.ticks+n.durationTicks, velocity:Math.floor(n.velocity*127)}]))};
  };
  const {ppq,byKey:old} = score(original), {byKey:current} = score(revised);
  const inside = n => n.at >= Math.round(start * ppq) && n.end <= Math.round(end * ppq);
  let changed = false;
  for (const [key, n] of old) {
    const next = current.get(key);
    if (!next) return false;
    if (n.end === next.end && n.velocity === next.velocity) continue;
    if (!inside(n) || !inside(next) || gesture === 'entry' ||
        (gesture === 'dynamics' && n.end !== next.end) ||
        (gesture === 'articulation' && n.velocity !== next.velocity)) return false;
    changed = true;
  }
  if (gesture !== 'entry') return changed && current.size === old.size;
  const added = [...current].filter(([key]) => !old.has(key));
  return added.length === 1 && inside(added[0][1]);
}

/** Place a supported change of feeling inside an existing section.
 * Coordinates are zero-based quarter-note beats; window is [start,end).
 * options.track identifies the edited track, including for a reply entry.
 * A skipped cue returns the original spec. The function never mutates it.
 */
export function applyTurnPerformance(spec, sectionIndex, turn, options = {}) {
  const requested = options.gesture ?? 'auto';
  assert.ok(gestures.includes(requested), '未知的转折演奏动作');
  assert.ok(Number.isInteger(sectionIndex) && spec?.form?.[sectionIndex], '转折演奏段落不存在');
  const length = sectionLength(spec.form[sectionIndex]);
  const window = options.window ?? [0, length];
  assert.ok(Array.isArray(window) && window.length === 2 && window.every(Number.isFinite) &&
    window[0] >= 0 && window[0] < window[1] && window[1] <= length, '转折拍点须在段内');
  const [lo, hi] = window;
  const offset = spec.form.slice(0, sectionIndex).reduce((sum, form) => sum + sectionLength(form), 0);
  const before = Object.hasOwn(expression, turn.before?.state) && expression[turn.before.state];
  const after = Object.hasOwn(expression, turn.after?.state) && expression[turn.after.state];
  const gesture = requested === 'auto' ? (after?.dynamics > 1 ? 'dynamics' : 'articulation') : requested;
  const audit = {turnId: turn.id, sourceId: turn.sourceId, sectionIndex, gesture, window: [...window]};
  const skip = reason => ({spec, cue: {...audit, status: 'skipped', applied: false, reason, changes: []}});
  if (!turn.before?.quote || !turn.after?.quote || !before || !after || before === after)
    return skip('缺少两种已核对的前后状态');
  if (spec.write || !Array.isArray(spec.entries)) return skip('演奏事件需由可编辑的乐句条目给出');
  const pitched = Object.keys(spec.tracks).filter(t => t !== 'kit');
  const melody = options.melodyTrack ?? (pitched.includes('lead') ? 'lead' : pitched.length === 1 ? pitched[0] : null);
  const reply = options.replyTrack ?? (pitched.includes('companion') ? 'companion' : null);
  const notes = soundingNotes(spec, sectionIndex, length);
  const midpoint = (lo + hi) / 2;
  const blockedTrack = name => {
    if (!pitched.includes(name) || spec.tracks[name][1] === 0) return '目标声部未指定或静音';
    if (options.protectedTracks?.includes(name)) return '目标声部已锁定';
    return null;
  };

  function applied(result, changes, reason, pivotBeat) {
    const {track} = changes[0];
    const startBeat = Math.min(...changes.map(c => c.startBeat));
    const endBeat = Math.max(...changes.map(c => c.endBeat));
    const action = changes[0].field === 'entry' ? 'entry' : gesture;
    if (!localMidiChange(spec, result, track, action, offset+startBeat, offset+endBeat))
      return skip('编译后的音符未产生指定范围内的独立演奏变化');
    return {spec: result, cue: {...audit, gesture: action,
      status: 'applied', applied: true, reason, track,
      phrase: changes.at(-1).phrase, startBeat, endBeat, pivotBeat,
      absoluteStartBeat: offset + startBeat, absoluteEndBeat: offset + endBeat, changes}};
  }

  function replyEntry(track) {
    const blocked = blockedTrack(track);
    if (blocked) return skip(blocked);
    if (!turn.pivot?.quote) return skip('原话没有可定位的触发动作');
    // A withheld or handed-over continuation is already part of the score.
    if (['withdraw','resume'].includes(options.operation) ||
        notes.some(n => /(?:^|_)completion$/.test(n.entry.phrase))) return skip('保留原有让位或接续');
    const source = melody ?? pitched.find(t => t !== track && pitched.length === 2);
    if (!source || source === track) return skip('回应需要已识别的另一旋律声部');
    const previous = notes.findLast(n => n.entry.track === source && n.at >= lo && n.at < midpoint);
    if (!previous) return skip('此处没有可用于回应的前句');
    const beats = Math.min(1, hi - midpoint);
    if (notes.some(n => n.entry.track === track && n.at < midpoint + beats && n.release > midpoint))
      return skip('回应声部在该拍已有演奏');
    const phrases = {...spec.phrases};
    const phrase = namedPhrase(phrases, 'arr_reply_' + sectionIndex, previous.pitch + ':' + beats);
    const entry = {section: sectionIndex, track, phrase, at: midpoint,
      transpose: previous.entry.transpose ?? 0, velocity: .55, gate: .85};
    return applied({...spec, phrases, entries: [...spec.entries, entry]}, [{
      field: 'entry', from: null, to: entry, track, phrase, sourcePhrase: previous.entry.phrase,
      startBeat: midpoint, endBeat: midpoint + beats * entry.gate
    }], '在触发动作处，用空闲的回应声部复述前句的一个音', midpoint);
  }

  if (gesture === 'entry') return replyEntry(options.track ?? reply);
  if (requested === 'auto' && reply && (!options.track || options.track === reply) &&
      !/不|没|并未|假如|要是|希望|但愿|如果/u.test(turn.pivot?.quote ?? '') && personalReply.test(turn.pivot?.quote ?? '')) {
    const answer = replyEntry(reply);
    if (answer.cue.applied) return answer;
  }
  const track = options.track ?? melody;
  const blocked = blockedTrack(track);
  if (blocked) return skip(blocked);
  const playable = notes.filter(n => n.entry.track === track && n.at >= lo && n.release <= hi && n.at < hi);
  if (!playable.length) return skip('窗口内没有能完整调整的音符');
  const pivotBeat = playable.some(n => n.at >= midpoint) ? midpoint : playable.at(-1).at;
  const beforeNotes = playable.filter(n => n.at < pivotBeat);
  const afterNotes = playable.filter(n => n.at >= pivotBeat);
  const groups = [
    {phase: 'before', style: before, notes: beforeNotes.filter(n => n.entryIndex === beforeNotes.at(-1)?.entryIndex)},
    {phase: 'after', style: after, notes: afterNotes.filter(n => n.entryIndex === afterNotes[0]?.entryIndex)}
  ];
  const field = gesture === 'articulation' ? 'gate' : 'velocityScale';
  const edits = new Map();
  const changes = [];
  for (const group of groups) {
    if (!group.notes.length) continue;
    const {entry, entryIndex} = group.notes[0];
    const from = entry[field] ?? (field === 'gate' ? .93 : 1);
    const to = changeValue(gesture, entry, group.style);
    if (to === from) continue;
    const safeNotes = group.notes.filter(n => field !== 'gate' || Math.min(length - .004, n.at + n.beats * to) <= hi);
    if (!safeNotes.length) continue;
    if (!edits.has(entryIndex)) edits.set(entryIndex, new Map());
    for (const n of safeNotes) edits.get(entryIndex).set(n.index, to);
    const endBeat = Math.max(...safeNotes.map(n => field === 'gate' ?
      Math.max(n.release, Math.min(length - .004, n.at + n.beats * to)) : n.release));
    changes.push({field, phase: group.phase, from, to, track, phrase: entry.phrase,
      noteIndices: safeNotes.map(n => n.index), startBeat: safeNotes[0].at, endBeat});
  }
  if (!changes.length) return skip('边界或既有奏法保留了该处的原写法');
  const reason = gesture === 'articulation' ? '按转折前后状态调整局部音符的连接' : '按转折前后状态调整局部起音力度';
  return applied(applyMasks(spec, edits, field), changes, reason, pivotBeat);
}
