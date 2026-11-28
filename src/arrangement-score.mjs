import assert from 'node:assert/strict';
import { composeMusicV2 } from './music-function-v2.mjs';
import { applyTurnPerformance } from './arrangement-performance.mjs';

function scoreTimeline(score) {
  // The compiler owns meter and bar-wise tempo curves, including the MIDI tick rounding.
  const header = composeMusicV2(score).midi.header;
  const seconds = beat => header.ticksToSeconds(Math.round(beat * header.ppq));
  let cursor = 0;
  const sections = score.form.map(([role, bars, meter], sectionIndex) => {
    const [num, den] = meter.split('/').map(Number);
    const beats = bars * num * 4 / den;
    const startBeat = cursor;
    cursor += beats;
    return { sectionIndex, role, startBeat, beats, startSeconds:seconds(startBeat),
      endSeconds:seconds(cursor), sourceIds:[], lyricMaterial:[] };
  });
  return { sections, seconds };
}

function scoreSlots(brief, items, evidence, sections) {
  const { placements = [], baseSpec } = brief;
  assert.ok(Array.isArray(placements), 'placements 须为乐段位置数组');
  const slots = placements.map((slot, index) => {
    assert.ok(slot && Number.isSafeInteger(slot.sectionIndex) && sections[slot.sectionIndex],
      'placement 的 sectionIndex 须指向已有乐段');
    const allowed = ['sectionIndex', 'sourceId', 'turnId', 'track', 'window'];
    assert.ok(Object.keys(slot).every(key => allowed.includes(key)), 'placement 只接受 sectionIndex、sourceId、turnId、track、window');
    if (slot.sourceId != null) assert.ok(items.has(slot.sourceId), 'placement 的 sourceId 不在本轮语义结果中');
    if (slot.turnId != null) assert.ok(evidence.turns.some(t => t.id === slot.turnId &&
      (slot.sourceId == null || t.sourceId === slot.sourceId)), 'placement 的 turnId 无效或与 sourceId 不符');
    if (slot.track != null) assert.ok(Object.hasOwn(baseSpec.tracks, slot.track), 'placement 的 track 不在既有谱中');
    const beats = sections[slot.sectionIndex].beats;
    const window = slot.window ?? [0, beats];
    assert.ok(Array.isArray(window) && window.length === 2 && window.every(Number.isFinite) &&
      window[0] >= 0 && window[0] < window[1] && window[1] <= beats, 'placement 的 window 超出段内拍范围');
    return { index, sectionIndex:slot.sectionIndex, sourceId:slot.sourceId ?? null,
      turnId:slot.turnId ?? null, track:slot.track ?? null, window:[...window] };
  });
  for (const [i, current] of slots.entries()) {
    const overlap = slots.slice(0, i).some(previous =>
      previous.sectionIndex === current.sectionIndex &&
      !(previous.track && current.track && previous.track !== current.track) &&
      Math.max(previous.window[0], current.window[0]) < Math.min(previous.window[1], current.window[1]));
    assert.ok(!overlap, '同一乐段的可编辑位置重叠，可指定互不冲突的窗口或不同目标轨');
  }
  return slots;
}

function rankTurns(turns, items) {
  const rank = turn => {
    const item = items.get(turn.sourceId);
    const element = item?.elements.find(e => e.ref === turn.elementRef);
    return { purpose:element?.purpose?.rank ?? 0, scene:element?.scene?.rank ?? 0 };
  };
  return turns.map(turn => ({ turn, ...rank(turn) })).sort((a,b) =>
    b.purpose - a.purpose || b.scene - a.scene || Number(!!b.turn.pivot) - Number(!!a.turn.pivot) ||
    a.turn.sourceId.localeCompare(b.turn.sourceId, 'en') || a.turn.before.start - b.turn.before.start
  ).map(row => row.turn);
}

/** Apply supported turns only at author-supplied locations in an editable, JSON V2 score. */
export function arrangeExistingScore(analysis, brief, evidence, withheldSourceIds = []) {
  const score = brief.baseSpec;
  assert.ok(score && typeof score === 'object' && !Array.isArray(score), 'baseSpec 须为可编辑的 V2 曲谱对象');
  // Reject callbacks and other non-replayable values before handing the score to the compiler.
  const saved = JSON.parse(JSON.stringify(score));
  assert.deepEqual(saved, score, 'baseSpec 须能完整保存为 JSON');
  assert.ok(!Object.hasOwn(score, 'write'), 'baseSpec 须使用可编辑的 entries 和 phrases');
  const { sections, seconds } = scoreTimeline(saved);
  const items = new Map(analysis.items.map(item => [item.id, item]));
  const controls = { emotionSelection:brief.emotionSelection ?? true, emotionPerformance:brief.emotionPerformance ?? true };
  const excluded = new Set(brief.excludedSourceIds ?? []);
  const withheld = new Set(withheldSourceIds);
  const { protectedSections = [] } = brief;
  assert.ok(Array.isArray(protectedSections) && protectedSections.every(index =>
    Number.isSafeInteger(index) && sections[index]), 'protectedSections 须为有效段号');
  const protectedSet = new Set(protectedSections);
  const slots = scoreSlots(brief, items, evidence, sections);
  const globalWindow = brief.performance?.window;
  if (globalWindow != null) assert.ok(Array.isArray(globalWindow) && globalWindow.length === 2 &&
    globalWindow.every(Number.isFinite) && globalWindow[0] >= 0 && globalWindow[0] < globalWindow[1],
    'performance.window 须为有效的段内拍范围');
  const ranked = rankTurns(evidence.turns, items);
  const cues = [];
  const decisions = new Map(evidence.turns.map(turn => [turn.id, {
    turnId:turn.id, sourceId:turn.sourceId, elementRef:turn.elementRef,
    selection:excluded.has(turn.sourceId) ? 'excluded' : 'deferred',
    selectionReason:excluded.has(turn.sourceId) ? '本轮明确排除这条留言' : withheld.has(turn.sourceId) ?
      '沿用语义阶段对这条留言的取舍' : '没有为这条转折安排可用位置',
    placement:null, placements:[], performanceReason:null, prioritized:false
  }]));
  let spec = saved;
  // Allocate fixed references first so an earlier open slot cannot consume their material.
  const isBound = slot => slot.sourceId !== null || slot.turnId !== null;
  const order = slots.slice().sort((a,b) => Number(isBound(b)) - Number(isBound(a)));
  for (const slot of order) {
    const section = sections[slot.sectionIndex];
    const bound = isBound(slot);
    if (protectedSet.has(slot.sectionIndex)) { slot.reason = '该段已锁定'; continue; }
    if (!bound && !controls.emotionSelection) { slot.reason = '已关闭自由位置的情绪选材'; continue; }
    const matches = ranked.filter(t => !excluded.has(t.sourceId) && !withheld.has(t.sourceId) &&
      (!slot.sourceId || t.sourceId === slot.sourceId) &&
      (!slot.turnId || t.id === slot.turnId));
    const turn = matches.find(t => !decisions.get(t.id).placement) ?? (bound ? matches[0] : null);
    if (!turn) {
      slot.reason = excluded.has(slot.sourceId) ? '指定留言已排除' :
        withheld.has(slot.sourceId) ? '沿用语义阶段对这条留言的取舍' : '没有可分配的已核实情绪转折';
      continue;
    }
    const [start, end] = slot.window;
    const placement = { sectionIndex:slot.sectionIndex, role:section.role, window:[start, end],
      startBeat:section.startBeat+start, endBeat:section.startBeat+end,
      startSeconds:seconds(section.startBeat+start), endSeconds:seconds(section.startBeat+end) };
    const selectionReason = bound ? '使用作者指定的素材与位置' : '在作者开放的位置按目的、场景和转折证据选材';
    slot.assignedTurnId = turn.id;
    slot.assignedSourceId = turn.sourceId;
    slot.reason = selectionReason;
    const decision = decisions.get(turn.id);
    if (!decision.placement) Object.assign(decision, { selection:'selected', selectionReason, placement, prioritized:!bound });
    decision.placements.push(placement);
    if (!section.sourceIds.includes(turn.sourceId)) section.sourceIds.push(turn.sourceId);
    section.lyricMaterial.push({ id:turn.sourceId, ref:turn.elementRef, turnId:turn.id,
      quotes:[turn.before, turn.pivot, turn.after].filter(Boolean) });
    if (!controls.emotionPerformance) { decision.performanceReason = '情绪演奏已关闭'; continue; }
    const window = globalWindow ?
      [Math.max(start, globalWindow[0]), Math.min(end, globalWindow[1])] : slot.window;
    if (window[1] <= window[0] || (slot.track && brief.performance?.track && slot.track !== brief.performance.track)) {
      decision.performanceReason = '开放位置与允许的演奏窗口或目标声部没有交集';
      cues.push({turnId:turn.id, sourceId:turn.sourceId, sectionIndex:slot.sectionIndex,
        applied:false, status:'skipped', reason:decision.performanceReason});
      continue;
    }
    const result = applyTurnPerformance(spec, slot.sectionIndex, turn, {
      ...brief.performance, window, ...(slot.track ? {track:slot.track} : {})
    });
    spec = result.spec;
    const cue = { ...result.cue, turnId:turn.id, sourceId:turn.sourceId, sectionIndex:slot.sectionIndex };
    if (cue.applied) {
      assert.ok(cue.startBeat >= window[0] && cue.endBeat <= window[1], '演奏处理超出允许窗口');
      cue.absoluteStartBeat = section.startBeat + cue.startBeat;
      cue.absoluteEndBeat = section.startBeat + cue.endBeat;
      cue.startSeconds = seconds(cue.absoluteStartBeat);
      cue.endSeconds = seconds(cue.absoluteEndBeat);
      cue.pivotSeconds = seconds(section.startBeat + cue.pivotBeat);
      cue.changes = cue.changes.map(change => ({...change,
        startSeconds:seconds(section.startBeat + change.startBeat),
        endSeconds:seconds(section.startBeat + change.endBeat)}));
    }
    decision.performanceReason = cue.reason;
    cues.push(cue);
  }
  const used = new Set(sections.flatMap(section => section.sourceIds));
  const unscored = analysis.items.map(item => item.id).filter(id => !used.has(id));
  const materialDecisions = analysis.items.map(item => {
    const matches = [...decisions.values()].filter(decision => decision.sourceId === item.id && decision.placement);
    const selection = used.has(item.id) ? 'selected' : excluded.has(item.id) ? 'excluded' :
      evidence.turns.some(t => t.sourceId === item.id) ? 'deferred' : 'unscored';
    const selectionReason = matches[0]?.selectionReason ?? (excluded.has(item.id) ? '本轮明确排除这条留言' :
      withheld.has(item.id) ? '沿用语义阶段对这条留言的取舍' :
      selection === 'unscored' ? '该留言没有可安置的情绪转折' : '没有分配到开放的乐段位置');
    return {sourceId:item.id, selection, selectionReason, placements:matches.flatMap(record => record.placements)};
  });
  return { spec, plan:{ title:score.title, groups:[], sections, deferred:[], unscored,
    arrangement:{ version:'1.0', mode:'existing-score', controls, emotionTurns:evidence.turns,
      observations:evidence.observations, materialDecisions, decisions:[...decisions.values()],
      excludedSourceIds:[...excluded], cues, slots } } };
}
