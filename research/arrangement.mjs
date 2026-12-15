import { savedBrief, validateAnalysis, scopedEmotionEvidence } from './analysis-integrity.mjs';
import assert from 'node:assert/strict';
import { planBaselineMusic } from './arrangement-baseline.mjs';
import { collectEmotionTurns } from './arrangement-evidence.mjs';
import { applyTurnPerformance } from './arrangement-performance.mjs';
import { arrangeExistingScore } from './arrangement-score.mjs';
import { upgradeBlessingAnalysis } from './contextual-semantics.mjs';
import { planResearchMusic } from './research-arrangement.mjs';

const groupKey = group => JSON.stringify([group.theme, group.operation]);
const turnPriority = turn => turn ? (turn.pivot ? 2 : 1) : 0;

function bestTurns(turns) {
  const bySource = new Map();
  for (const turn of turns) {
    const current = bySource.get(turn.sourceId);
    // Prefer an evidenced trigger. Within the same evidence level keep narrative order.
    if (!current || turnPriority(turn) > turnPriority(current) ||
        (turnPriority(turn) === turnPriority(current) && turn.before.start < current.before.start)) {
      bySource.set(turn.sourceId, turn);
    }
  }
  return bySource;
}

function explicitlyWithheld(item) {
  return item.selected === null && (item.selectionSource === '全文语境读解' ||
    item.elements?.some(element => element.operation) || Boolean(item.held?.length));
}

// Build a private planning view for confirmed transitions with no V2.1 musical operation.
// The semantic result remains authoritative; null ref denotes an arrangement-derived phrase.
function withTurnMaterial(analysis, bySource) {
  const derived = [];
  const items = analysis.items.map(item => {
    const turn = bySource.get(item.id);
    if (!turn || item.selected !== null || explicitlyWithheld(item)) return item;
    const theme = turn.before.quote + ' → ' + turn.after.quote;
    const evidence = [turn.before, turn.pivot, turn.after].filter(Boolean);
    const element = {
      ref: null, theme, operation: 'sustain', meaning: theme, evidence,
      purpose: {rank: 0}, scene: {rank: 0}
    };
    derived.push({sourceId: item.id, turnId: turn.id, theme, operation: element.operation,
      reason: '用有原句支持的前后状态构成乐句，基础谱采用延长收束。'});
    return {...item, selected: item.elements.length, elements: [...item.elements, element]};
  });
  return {analysis: {...analysis, items}, derived};
}

function chooseGroups(groups, originalHookKey, hookId, bySource, maxGroups) {
  const choices = groups.map((group, index) => {
    const lead = group.members[0];
    const isHook = groupKey(group) === originalHookKey;
    let representative = lead;
    if (isHook) {
      representative = group.members.find(member => member.id === hookId) ?? lead;
    } else {
      // A turn can break a tie among representatives. An explicit scene or purpose wins.
      for (const member of group.members) {
        if (member.purposeRank === lead.purposeRank && member.sceneRank === lead.sceneRank &&
            turnPriority(bySource.get(member.id)) > turnPriority(bySource.get(representative.id))) {
          representative = member;
        }
      }
    }
    return {group, index, isHook, representative, priority: turnPriority(bySource.get(representative.id))};
  });
  const ordered = [...choices].sort((a, b) =>
    Number(b.isHook) - Number(a.isHook) ||
    b.representative.purposeRank - a.representative.purposeRank ||
    b.representative.sceneRank - a.representative.sceneRank ||
    b.priority - a.priority || a.index - b.index);

  // Insert new material in the available slots. Keep other admitted groups at their places.
  const admitted = new Set(ordered.slice(0, maxGroups));
  const originalOrder = [...choices].sort((a, b) => Number(b.isHook) - Number(a.isHook) || a.index - b.index);
  const slots = originalOrder.slice(0, maxGroups);
  const additions = ordered.filter(choice => admitted.has(choice) && !slots.includes(choice));
  let next = 0;
  const final = slots.map(choice => admitted.has(choice) ? choice : additions[next++]);
  return {
    groupOrder: [...final, ...ordered.filter(choice => !admitted.has(choice))].map(({group}) =>
      ({theme: group.theme, operation: group.operation})),
    materialIdByGroup: final.map(({group, representative}) =>
      ({theme: group.theme, operation: group.operation, sourceId: representative.id}))
  };
}

function locateMaterials(plan, spec) {
  const bySource = new Map();
  let startSeconds = 0;
  plan.sections.forEach((section, sectionIndex) => {
    const endSeconds = startSeconds + spec.form[sectionIndex][3];
    section.sourceIds.forEach((sourceId, index) => {
      if (!bySource.has(sourceId)) bySource.set(sourceId, []);
      bySource.get(sourceId).push({
        sectionIndex, role: section.role, startBeat: section.startBeat,
        endBeat: section.startBeat + section.beats, startSeconds, endSeconds, representative: index === 0
      });
    });
    startSeconds = endSeconds;
  });
  return bySource;
}

function materialRecord(item, places, originalPlaces, excluded, deferred) {
  let selection, selectionReason;
  if (excluded.has(item.id)) {
    selection = 'excluded';
    selectionReason = '本轮创作要求排除了这条留言。';
  } else if (places.length) {
    selection = places[0].representative ? 'selected' : 'supporting';
    selectionReason = selection === 'selected' ? '作为本组代表写入乐段。' : '支持本组主题，由同组代表提供乐句。';
  } else if (deferred.has(item.id)) {
    selection = 'deferred';
    selectionReason = '按创作目的、场景、核心主题及本轮可容纳的组数暂缓。';
  } else {
    selection = 'unscored';
    selectionReason = explicitlyWithheld(item) ? '语义阶段保留了取舍，本轮沿用该决定。' : '没有可用于本轮的作曲素材。';
  }
  return {sourceId: item.id, selection, selectionReason, placements: places,
    baselinePlacements: originalPlaces};
}

/** From a saved V2.1 analysis and a creative brief to an editable V2 score and its decisions. */
export function arrangeMusic(analysis, brief = {}) {
  brief = savedBrief(analysis,brief);
  assert.ok(Array.isArray(analysis?.items), '须提供语义分析结果');
  const {emotionSelection = true, emotionPerformance = true, excludedSourceIds = [],
    performance = {}, ...scoreOptions} = brief;
  assert.ok(typeof emotionSelection === 'boolean' && typeof emotionPerformance === 'boolean', '情绪开关须为布尔值');
  assert.ok(Array.isArray(excludedSourceIds) && excludedSourceIds.every(id => typeof id === 'string' && id.trim()),
    'excludedSourceIds 须为留言编号数组');
  assert.ok(performance && typeof performance === 'object' && !Array.isArray(performance), 'performance 须为对象');
  if (brief.baseSpec === undefined && (brief.placements !== undefined || brief.protectedSections !== undefined))
    throw new Error('指定既有段落或锁定段落时，请同时提供 baseSpec 或命令行 --score');
  if (brief.research !== undefined) analysis = validateAnalysis(upgradeBlessingAnalysis(analysis));
  const controls = {emotionSelection, emotionPerformance};
  // Compact older analysis exports may retain theme citations but omit full transcripts.
  // They still support baseline composition; source-local transitions require the original text.
  const readableItems = analysis.items.filter(item => typeof item.text === 'string' && item.text.length);
  const allEvidence = collectEmotionTurns({...analysis, items: readableItems});
  const evidence = brief.research !== undefined ? scopedEmotionEvidence(analysis,allEvidence) : allEvidence;
  if (brief.research !== undefined) {
    assert.ok(brief.baseSpec === undefined, '科研编排从候选谱目录开始，既有整谱局部编辑请使用 baseSpec');
    const bySource = bestTurns(evidence.turns.filter(turn => !excludedSourceIds.includes(turn.sourceId)));
    const prepared = emotionSelection ? withTurnMaterial(analysis, bySource) : {analysis,derived:[]};
    const result = planResearchMusic(prepared.analysis, brief, evidence);
    result.plan.research.derivedMaterials = prepared.derived;
    result.plan.research.emotionTurns = evidence.turns;
    return result;
  }
  if (brief.baseSpec !== undefined) {
    const withheldIds = analysis.items.filter(explicitlyWithheld).map(item => item.id);
    return arrangeExistingScore(analysis, {...brief, ...controls, excludedSourceIds}, evidence, withheldIds);
  }

  const excluded = new Set(excludedSourceIds);
  const eligibleAnalysis = {...analysis, items: analysis.items.filter(item => !excluded.has(item.id))};
  const bySource = bestTurns(evidence.turns.filter(turn => !excluded.has(turn.sourceId)));
  const baseline = planBaselineMusic(eligibleAnalysis, scoreOptions);
  let {plan, spec} = baseline;
  let derived = [];
  if (emotionSelection && bySource.size) {
    const view = withTurnMaterial(eligibleAnalysis, bySource);
    derived = view.derived;
    const pool = derived.length ? planBaselineMusic(view.analysis, scoreOptions).plan : plan;
    if (pool.groups.length) {
      const hook = plan.groups[0] ?? pool.groups[0];
      const availableSlots = pool.groups.length - pool.deferred.length;
      const options = chooseGroups(pool.groups, groupKey(hook), eligibleAnalysis.hookId, bySource, availableSlots);
      ({plan, spec} = planBaselineMusic(view.analysis, {...scoreOptions, ...options}));
    }
  }

  const originalPlaces = locateMaterials(baseline.plan, baseline.spec);
  const finalPlaces = locateMaterials(plan, spec);
  const deferred = new Set(plan.deferred.flatMap(group => group.ids));
  const materialDecisions = analysis.items.map(item =>
    materialRecord(item, finalPlaces.get(item.id) ?? [], originalPlaces.get(item.id) ?? [], excluded, deferred));
  const materialsById = new Map(materialDecisions.map(material => [material.sourceId, material]));
  const cues = [];
  const decisions = evidence.turns.map(turn => {
    const material = materialsById.get(turn.sourceId);
    const placement = material.placements.find(place => place.representative) ?? null;
    const selectionChanged = Boolean(placement) && !material.baselinePlacements.some(place => place.representative);
    const preferred = bySource.get(turn.sourceId) === turn;
    let selectionReason = material.selectionReason;
    if (selectionChanged && preferred) selectionReason = material.baselinePlacements.length ?
      '在同组相同目的与场景优先级的素材中，选此转折作为代表。' :
      '本轮为有原句依据的转折分配段落，原编排中此材料未进入乐段。';
    let performanceReason;
    if (!placement) performanceReason = '该转折未取得独立的乐句位置。';
    else if (!preferred) performanceReason = '同一段选择了另一处转折，用于本次乐句。';
    else if (!emotionPerformance) performanceReason = '本轮关闭了局部情绪演奏。';
    else {
      const section = plan.sections[placement.sectionIndex];
      const result = applyTurnPerformance(spec, placement.sectionIndex, turn, {...performance, operation: section.operation});
      spec = result.spec;
      const cue = {...result.cue, turnId: turn.id, sourceId: turn.sourceId, sectionIndex: placement.sectionIndex};
      if (cue.applied) {
        // Generated template sections have a steady tempo. The semantic pivot can precede
        // the next editable note on this track when another part carries the response.
        const secondsPerBeat = (placement.endSeconds - placement.startSeconds) / section.beats;
        const secondsAt = beat => placement.startSeconds + beat * secondsPerBeat;
        cue.startSeconds = secondsAt(cue.startBeat);
        cue.endSeconds = secondsAt(cue.endBeat);
        cue.pivotSeconds = secondsAt(cue.pivotBeat);
        cue.changes = cue.changes.map(change => ({...change,
          startSeconds: secondsAt(change.startBeat), endSeconds: secondsAt(change.endBeat)}));
      }
      cues.push(cue);
      performanceReason = cue.reason;
    }
    const previousSourceIds = placement ? baseline.plan.sections[placement.sectionIndex]?.sourceIds ?? [] : [];
    const displacedSourceIds = placement && preferred ? previousSourceIds.filter(id =>
      !plan.sections[placement.sectionIndex].sourceIds.includes(id)) : [];
    const secondTurn = !preferred && Boolean(placement);
    return {turnId: turn.id, sourceId: turn.sourceId, elementRef: turn.elementRef,
      selection: secondTurn ? 'deferred' : material.selection,
      selectionReason: secondTurn ? '本条素材已入谱，同一乐句只使用另一处转折。' : selectionReason,
      placement: preferred ? placement : null, displacedSourceIds,
      prioritized: selectionChanged && preferred, performanceReason};
  });
  return {plan: {...plan, arrangement: {version: '1.0', mode: 'generated', controls,
    emotionTurns: evidence.turns, observations: evidence.observations, materialDecisions, decisions, cues,
    derivedMaterials: derived, excludedSourceIds: [...excluded]}}, spec};
}
