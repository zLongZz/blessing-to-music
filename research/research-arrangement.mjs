import assert from 'node:assert/strict';
import { parsePhrase, pitchForDegree, resolveScale } from './music-function-v2.mjs';
import { operators } from '../src/semantic-evidence.mjs';
import { applyTurnPerformance } from './arrangement-performance.mjs';

import { applyMusicGestures } from './expressive-gestures.mjs';
import { matchDevelopment } from './research-motif-match.mjs';
import { narrativeStages, sourceStages, semanticLayout, protectTurns } from './research-form.mjs';

const instruments = {
  piano: {name:'钢琴', family:'键盘', program:0, range:[21,108]},
  violin: {name:'小提琴', family:'弦乐', program:40, range:[55,96]},
  cello: {name:'大提琴', family:'弦乐', program:42, range:[36,76]},
  trumpet: {name:'降 B 小号', family:'铜管', program:56, range:[54,82], writtenTranspose:2}
};

const defaultCandidates = [
  {id:'next-beat-example', title:'相聚主题', meter:'4/4', sceneOnly:true, sceneTags:['婚礼','婚礼现场','婚宴','wedding'], purposeTags:['祝福','相聚'],
    development:[{operation:'echo',phrase:'theme'},{operation:'converge',phrase:'answer'},{operation:'acknowledge',phrase:'theme'},{operation:'sustain',phrase:'cadence'}],
    operations:['converge','acknowledge','sustain'], theme:'3:.5 5:.5 6:.5 5:.5 5:.25 3:.25 2:.25 3:.25 1', answer:'1 2 3 5', cadence:'3 2 1:2',
    source:'《把下一拍留给你》九音主题，范例改编'},
  {id:'celebration', title:'庆典动机', meter:'4/4', sceneTags:['庆典','庆祝'], purposeTags:['祝贺','庆祝'],
    development:[{operation:'acknowledge',phrase:'theme'},{operation:'converge',phrase:'answer'},{operation:'sustain',phrase:'cadence'}],
    operations:['converge','acknowledge','sustain'], theme:'1:.5 3:.5 5 6 3', answer:'5 3 2 3', cadence:'5 2 1:2'},
  {id:'invitation', title:'邀约动机', meter:'6/8', sceneTags:['交接会','欢迎','community'], purposeTags:['邀约','邀请','重聚'],
    development:[{operation:'exchange',phrase:'theme'},{operation:'resume',phrase:'answer'},{operation:'invite',phrase:'answer'}],
    operations:['invite','resume','exchange'], theme:'1:.5 3:.5 5:.5 6:.5 5', answer:'3:.5 2:.5 5:2', cadence:'2 5:2'},
  {id:'remembrance', title:'回望动机', meter:'3/4', sceneTags:['追思','纪念','remembrance'], purposeTags:['思念','回忆','致谢','感谢'],
    development:[{operation:'echo',phrase:'theme'},{operation:'acknowledge',phrase:'answer'},{operation:'resume',phrase:'answer'},{operation:'sustain',phrase:'cadence'}],
    operations:['echo','sustain','parallel','acknowledge'], theme:'5 3:.5 2:.5 1', answer:'3:.5 2:.5 1:2', cadence:'2 1:2'},
  {id:'narrative', title:'叙事动机', meter:'4/4', sceneTags:['展陈','导览','exhibition'], purposeTags:['讲述','记录','介绍'],
    development:[{operation:'reveal',phrase:'theme'},{operation:'exchange',phrase:'answer'},{operation:'accent',phrase:'cadence'}],
    operations:['reveal','accent','exchange','withdraw'], theme:'1:.5 2:.5 3 5 3', answer:'3 5 4 2', cadence:'3 2 1:2'}
];

const roleOrder = ['lead','reply','bass','support'];
const partOrder = ['piano','cello','violin','trumpet'];
const midiByte = value => Number.isInteger(value) && value >= 0 && value <= 127;
const positive = value => Number.isFinite(value) && value > 0;
const strings = values => Array.isArray(values) && values.every(value => typeof value === 'string' && value.trim());
const round = value => Math.round(value * 1e9) / 1e9;
const clip = (value, lower, upper) => Math.min(upper, Math.max(lower, value));
const beatWidth = meter => {
  assert.match(meter, /^\d+\/(1|2|4|8|16)$/);
  const [top, bottom] = meter.split('/').map(Number);
  assert.ok(top > 0 && top <= 32, '无效的研究曲谱拍号');
  return 4 * top / bottom;
};

function readParts(request, ensemble) {
  const {instrumentCount, parts} = request;
  assert.ok(instrumentCount === undefined || (Number.isInteger(instrumentCount) && instrumentCount > 0), 'instrumentCount 须为正整数');
  assert.ok(parts || instrumentCount === undefined || instrumentCount <= ensemble.length, '可用音源不足以满足指定数量，更多乐器请提供 parts 和对应音源');
  const rows = parts ?? ensemble.slice(0, instrumentCount ?? ensemble.length).map(instrument => ({id:instrument,instrument}));
  assert.ok(Array.isArray(rows) && rows.length >= 1 && rows.length <= 15, '请提供 1–15 条独立 MIDI 声部');
  const ids = new Set();
  const result = rows.map((row, index) => {
    assert.ok(row && /^[a-zA-Z][\w-]*$/.test(row.id ?? '') && row.id !== 'kit' && !ids.has(row.id), '声部 ID 须唯一并采用英文字母开头');
    ids.add(row.id);
    const preset = Object.hasOwn(instruments, row.instrument) ? instruments[row.instrument] : {};
    const {program, range, name = row.id, family = '其他', writtenTranspose = 0,
      instrument = 'gm-' + program, role = roleOrder[Math.min(index, roleOrder.length - 1)],
      mix = [index ? 89 : 98, index ? 73 : 55, 20]} = {...preset, ...row};
    assert.ok(midiByte(program) && Array.isArray(range) && range.length === 2 &&
      range.every(midiByte) && range[0] <= range[1], '自定义乐器须提供 GM 音色编号和实音音域');
    assert.ok(strings([name,family,instrument]) && roleOrder.includes(role) &&
      Number.isInteger(writtenTranspose) && Math.abs(writtenTranspose) <= 24 &&
      Array.isArray(mix) && mix.length === 3 && mix.every(midiByte) && mix[0] > 0, '声部名称、角色、移调或混音设置无效');
    return {id:row.id, name, family, instrument, program, range:[...range], writtenTranspose, role, mix:[...mix]};
  });
  assert.ok(result.filter(part => part.role === 'lead').length === 1, '请指定唯一的主奏声部');
  assert.ok(instrumentCount === undefined || new Set(result.map(part => part.instrument)).size === instrumentCount,
    '实际配置的乐器种类与 instrumentCount 不符');
  if (request.availablePrograms) assert.ok(result.every(part => request.availablePrograms.includes(part.program)),
    '实录音源未覆盖指定声部的 MIDI 音色');
  return result;
}

function readTiming(request, options) {
  const duration = request.duration ?? {seconds:options.targetSeconds ?? 60};
  const tailSeconds = request.tailSeconds ?? 1;
  const {seconds, min = seconds, max = seconds, tolerance = .001, policy = 'strict'} = duration;
  const {min:minimum = options.bpm ?? 50, max:maximum = options.bpm ?? 160,
    preferred = options.bpm ?? clip(96, minimum, maximum)} = request.tempo ?? {};
  assert.ok(['strict','nearest'].includes(policy) && Number.isFinite(tolerance) && tolerance >= 0 &&
    [min,max].every(positive) && min <= max && [minimum,maximum,preferred].every(positive) &&
    minimum <= preferred && preferred <= maximum &&
    (seconds === undefined || (seconds >= min && seconds <= max)) &&
    Number.isFinite(tailSeconds) && tailSeconds >= 0 && min > tailSeconds, '时长或速度约束无效');
  assert.ok(options.bpm === undefined || (minimum === options.bpm && maximum === options.bpm),
    '固定 BPM 与速度区间冲突');
  const target = seconds ?? (min + max) / 2;
  return {min,max,target,tolerance,policy,tailSeconds,minimum,maximum,preferred};
}

function solveTiming(width, timing, minBars) {
  const {min,max,target,tailSeconds,minimum,maximum,preferred,tolerance,policy} = timing;
  const choices = new Set([minBars]);
  for (const duration of [min-tolerance,min,target,max,max+tolerance]) {
    for (const tempo of [minimum,preferred,maximum]) {
      const count = (duration-tailSeconds)*tempo/(60*width);
      for (const n of [Math.floor(count), Math.ceil(count)]) {
        if (Number.isSafeInteger(n) && n >= minBars) choices.add(n);
      }
    }
  }
  const plans = [...choices].map(bars => {
    const fastest = bars*width*60/maximum+tailSeconds;
    const slowest = bars*width*60/minimum+tailSeconds;
    const seconds = clip(target, fastest, slowest);
    const bpm = clip(bars*width*60/(seconds-tailSeconds), minimum, maximum);
    const distance = Math.max(0, min-seconds, seconds-max);
    return {bars, beats:bars*width, bpm, seconds, distance};
  }).sort((a,b) => round(a.distance-b.distance) ||
    round(Math.abs(a.seconds-target)-Math.abs(b.seconds-target)) ||
    round(Math.abs(a.bpm-preferred)-Math.abs(b.bpm-preferred)) || a.bars-b.bars);
  const result = plans[0];
  return {...result, meetsDuration:result.distance <= tolerance+1e-9,
    allowed:policy === 'nearest' || result.distance <= tolerance+1e-9};
}

function labels(context) {
  if (context.source === 'unspecified') return [];
  return [context.id, context.name, ...(context.tags ?? []), ...(context.focus ?? [])].filter(Boolean);
}

function overlaps(tags, terms) {
  return tags.some(tag => terms.some(term => term.toLowerCase().includes(tag.toLowerCase())));
}

function readCandidates(request) {
  const candidates = request.candidates ?? defaultCandidates;
  assert.ok(Array.isArray(candidates) && candidates.length > 0, '请至少提供一个可编辑候选谱');
  const ids = new Set();
  return candidates.map(candidate => {
    const {id,title,meter,theme,answer,cadence,sceneOnly = false,sceneTags = [],purposeTags = [],operations = []} = candidate;
    assert.ok(strings([id,title]) && !ids.has(id) && [sceneTags,purposeTags,operations].every(strings) &&
      typeof sceneOnly === 'boolean' && (!sceneOnly || sceneTags.length) &&
      operations.every(operation => Object.hasOwn(operators, operation)), '候选谱 ID、标题或分类标签无效');
    ids.add(id);
    const phrases = {theme:parsePhrase(theme), answer:parsePhrase(answer), cadence:parsePhrase(cadence)};
    assert.ok(Object.values(phrases).every(notes => notes.some(([pitch]) => pitch !== '-')), '候选乐句须包含实音');
    if (candidate.development !== undefined) assert.ok(Array.isArray(candidate.development) &&
      candidate.development.length && candidate.development.every(step => step && Object.hasOwn(operators,step.operation) &&
      Object.hasOwn(phrases,step.phrase)), '候选发展顺序须引用已定义的动作和乐句');
    return {...candidate, sceneTags, purposeTags, operations, phrases, width:beatWidth(meter)};
  });
}

function selectRegister(tokens, part, key, scale) {
  const pitches = tokens.filter(([pitch]) => pitch !== '-').map(([pitch]) => pitchForDegree(pitch,key,scale));
  const low = Math.min(...pitches), high = Math.max(...pitches);
  const minimum = Math.max(part.range[0],12,12-part.writtenTranspose);
  const maximum = Math.min(part.range[1],131-part.writtenTranspose);
  const first = Math.ceil((minimum-low)/12), last = Math.floor((maximum-high)/12);
  return first > last ? null : 12*clip(part.role === 'lead' ? 0 : -1, first, last);
}

function sectionCount(bars, form) {
  return form === 'single' ? 1 : form === 'paired' ? 2 :
    form === 'sections' ? Math.max(3, Math.ceil(bars/4)) : bars <= 4 ? 1 : Math.ceil(bars/4);
}

function formBars(bars, form) {
  const sections = sectionCount(bars,form);
  const base = Math.floor(bars/sections);
  return Array.from({length:sections}, (_, index) => base + Number(index < bars % sections));
}

// Return the canonical source order separately from the theme buckets. When
// two records have the same opening but different continuations, the first
// record must not determine the position of the second in stable mode.
function chooseMaterial(analysis, excluded, stable) {
  // Generated IDs already derive from text. For paired paraphrases a shared
  // explicit ID keeps wording out of the tie-break.
  const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  const groups = new Map();
  const rows = analysis.items.filter(row => !excluded.has(row.id) && row.selected !== null && row.blessingIntent?.status !== 'unconfirmed').map(row =>
    ({id:row.id, element:{...row.elements[row.selected],
      evidence:row.elements[row.selected].scoreEvidence ?? row.elements[row.selected].evidence}})).sort((a,b) =>
    Number(b.id === analysis.hookId)-Number(a.id === analysis.hookId) ||
    b.element.purpose.rank-a.element.purpose.rank || b.element.scene.rank-a.element.scene.rank ||
    (stable ? compare(a.id,b.id) : 0));
  for (const row of rows) {
    const {theme,operation} = row.element;
    const key = JSON.stringify([theme,operation]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return {groups:[...groups.values()],rows};
}

// A slot is a distinct stage after merging identical source sequences.
// Different required IDs may share a slot. Repeated fixed-form slots count once.
function sourceReport(ids, material, included, excluded, known) {
  return ids.map(id=>{
    const slots = material.filter(group=>group.some(row=>row.id===id));
    const kept = slots.filter(group=>included.has(group)).length;
    const status = !known.has(id) ? 'unknown' : excluded.has(id) ? 'excluded' :
      !slots.length ? 'unscored' : kept===slots.length ? 'complete' : kept ? 'partial' : 'deferred';
    return {id,status,needed:slots.length,kept};
  });
}

// A priority may be absent or lose to a hard constraint. Report the accepted
// evidence that actually competed, separately from protected/required IDs.
function focusReport(analysis, material, included) {
  return ['purpose','scene'].flatMap(field=>(analysis[field]?.focus ?? []).map(term=>{
    const candidates = new Set(), assigned = new Set();
    for (const group of material) for (const row of group) {
      const rank = row.element[field];
      if (!(rank?.rank>1 && rank.match===term)) continue;
      candidates.add(row.id);
      if (included.has(group)) assigned.add(row.id);
    }
    return {field,term,status:assigned.size ? 'assigned' : candidates.size ? 'deferred' : 'unmatched',
      candidates:[...candidates],assigned:[...assigned]};
  }));
}

function minFormBars(form, count) {
  if (form === 'auto') return count;
  if (form === 'single') return count <= 1 ? 1 : Infinity;
  if (form === 'paired') return count <= 2 ? 2 : Infinity;
  return form === 'sections' && count <= 3 ? 3 : 4*(count-1)+1;
}

// This is a read-only capacity check for the same candidate, not a promise
// that an arbitrary title, tempo or score can be retimed without editing.
function capacityHints(winner, timing, minBars, form, total, required) {
  const grid = [...new Set([timing.target,60,75,90,120,180])].filter(t=>t>=timing.target).sort((a,b)=>a-b);
  const trials = grid.map(seconds=>{
    const trial = solveTiming(winner.width,{...timing,target:seconds,min:seconds,max:seconds,policy:'strict'},minBars);
    const slots = form==='auto' ? trial.bars : sectionCount(trial.bars,form);
    return {seconds,slots,feasible:trial.allowed,all:trial.allowed && slots>=total};
  });
  return {candidateId:winner.id,requested:timing.target,stages:total,requiredStages:required,trials,
    firstAllOnGrid:trials.find(r=>r.all)?.seconds ?? null};
}

function assemble(candidate, parts, options) {
  const {key,mode,title,tailSeconds,layout,tonality,harmony,replyDelayBeats} = options;
  const {meter,width} = candidate;
  const tracks = Object.fromEntries(parts.map(part => [part.id,[part.program,...part.mix]]));
  const phrases = {theme:candidate.theme, answer:candidate.answer, cadence:candidate.cadence};
  for (const [index,chord] of harmony.entries()) {
    phrases['bass'+index] = chord[0];
    phrases['support'+index] = chord.slice(1).join(' ');
  }
  const cadence = candidate.phrases.cadence.filter(([pitch])=>pitch !== '-');
  const lastPitch = cadence.at(-1)[0];
  phrases.wishEnding = lastPitch+':1';
  const lengths = Object.fromEntries(Object.entries(phrases).map(([id, value]) => [id, parsePhrase(value).reduce((sum,[, length]) => sum+length, 0)]));
  const spec = {title,key,mode,tailSeconds,tracks,phrases,entries:[],form:[]};
  if (tonality.length > 1 || tonality[0].key !== key || tonality[0].mode !== mode)
    spec.sectionKeys = layout.map((_,index) => {
      const local = tonality[Math.min(tonality.length-1,index)];
      return {key:local.key,mode:local.mode};
    });
  const sections = [];
  let startBeat = 0;
  for (const [section,{group:rows,bars,embeddedCare}] of layout.entries()) {
    const local = tonality[Math.min(tonality.length-1,section)];
    const operation = rows[0].element.operation;
    const gesture = rows[0].element.blessingRole;
    const role = section === 0 ? '主题呈示' : section === layout.length-1 ? '回归与收束' : '发展';
    const beats = bars*width;
    const together = operation === 'converge';
    const dialogue = ['exchange','resume','invite'].includes(operation) && parts.some(p => p.role === 'reply');
    const seconds = beats*60/candidate.timing.bpm;
    spec.form.push([role,bars,meter,seconds]);
    sections.push({role,blessingRole:gesture, bars, meter, startBeat, beats, theme:rows[0].element.theme, operation:rows[0].element.operation,
      ...(embeddedCare ? {embeddedCare:{sourceId:embeddedCare.id,quote:embeddedCare.span,atBeat:(bars-.5)*width}} : {}),
      sourceIds:[...new Set(rows.map(row => row.id))], motifId:candidate.id, key:local.key, mode:local.mode,
      lyricMaterial:rows.map(row => ({id:row.id,ref:row.element.ref,meaning:row.element.source==='显式文字线索' ? row.element.evidence.map(q=>q.quote).join(' / ') : row.element.meaning,quotes:row.element.evidence,...(row.phase ? {phase:row.phase,turnId:row.turnId} : {})}))});
    for (let bar = 0; bar < bars; bar++) {
      for (const part of parts) {
        const closing = section === layout.length-1 && bar === bars-1 && candidate.timing.bars > 1;
        const variant = bar % 2 === 1 && section > 0 && section < layout.length-1;
        const chord = (section+bar)%harmony.length;
        const careBar = embeddedCare && bar === bars-1;
        const soloReply = parts.length === 1 && part.role === 'lead' && ['care','invitation'].includes(gesture);
        const phrase = {lead:closing && gesture === 'wish' ? 'wishEnding' : soloReply && bar%2 === 1 ? 'answer' :
          closing ? 'cadence' : variant ? 'answer' : 'theme',
          reply:operation === 'echo' || operation === 'resume' ? 'theme' : 'answer',
          bass:'bass'+chord,support:'support'+chord}[part.role];
        const halfBar = part.role === 'reply' && (!together || careBar);
        if (!careBar && part.role === 'reply' && layout.length > 1 && section === 0 && operation === 'echo') continue;
        const span = halfBar || soloReply || ((dialogue || careBar) && part.role === 'lead') ? width/2 : width;
        const at = bar*width+(halfBar || (soloReply && bar%2 === 1) ? width/2 : 0);
        const transpose = selectRegister(parsePhrase(phrases[phrase]),part,local.key,local.scale);
        const opening = halfBar && bar === 0 && ((!dialogue && section === 0) || (operation === 'withdraw' && bars > 1));
        if (opening && !careBar && candidate.timing.bars > 1) continue;
        spec.entries.push({section,track:part.id,phrase,at,stretch:span/lengths[phrase],transpose,
          ...(halfBar && replyDelayBeats ? {delay:replyDelayBeats} : {}),
          velocity:part.role === 'lead' ? .72 : .57,gate:phrase === 'wishEnding' ? .99 : part.role === 'reply' ? .83 : .94,
          ...(part.role === 'reply' || (part.role === 'lead' && operation === 'accent') ? {articulation:'short'} : {})});
        if (careBar && parts.length === 1) {
          const response = parsePhrase(phrases.answer);
          spec.entries.push({section,track:part.id,phrase:'answer',at:bar*width+width/2,
            stretch:width/(2*lengths.answer),transpose:selectRegister(response,part,local.key,local.scale),
            velocity:.57,gate:.83});
        }
      }
    }
    startBeat += beats;
  }
  return {spec,sections};
}

export function planResearchMusic(analysis, brief, evidence) {
  const {research:request, title = analysis.scene.name+' · '+analysis.purpose.name,
    tonicMidi:key = 62, mode = 'major', excludedSourceIds = [], emotionPerformance = true, performance = {}} = brief;
  assert.ok(request && typeof request === 'object' && !Array.isArray(request), 'research 须为配置对象');
  const {form = 'auto', sourceOrder = 'input', requiredSourceIds = [], protectedSourceIds = []} = request;
  assert.ok(request.expression===undefined || ['expressive','standard'].includes(request.expression),
    'expression 须为 expressive 或 standard');
  assert.ok(['input','stable'].includes(sourceOrder),'sourceOrder 须为 input 或 stable');
  for (const [name,ids] of Object.entries({requiredSourceIds,protectedSourceIds}))
    assert.ok(strings(ids) && new Set(ids).size===ids.length,name+' 须为不重复的留言编号数组');
  for (const option of ['capacityHints','protectTurns'])
    assert.ok(request[option]===undefined || typeof request[option]==='boolean',option+' 须为布尔值');
  assert.ok(['auto','bars','single','paired','sections'].includes(form) && midiByte(key), '研究版曲式或主音无效');
  const {tonality:keys = [{key,mode}], harmony = [['1','3','5']], replyDelayBeats = 0} = request;
  assert.ok(Array.isArray(keys) && keys.length && keys.every(row => row && midiByte(row.key)), '分段调性须给出 MIDI 主音');
  const tonality = keys.map(row => ({...row, mode:row.mode ?? mode, scale:resolveScale(row.mode ?? mode)}));
  assert.ok((form !== 'single' || keys.length === 1) && (form !== 'paired' || keys.length <= 2), '指定曲式容纳不了分段调性');
  assert.ok(Array.isArray(harmony) && harmony.length && harmony.every(chord =>
    Array.isArray(chord) && chord.length === 3 && chord.every(pitch => typeof pitch === 'string' && /^[b#]?-?\d+$/.test(pitch))),
    '和声输入为包含三个音级的和弦序列');
  assert.ok(Number.isFinite(replyDelayBeats) && replyDelayBeats >= 0 && replyDelayBeats <= .125, '回应偏移须为 0 至 0.125 四分拍');
  const timing = readTiming(request, brief);
  const excluded = new Set(excludedSourceIds);
  const stable = sourceOrder==='stable';
  const {groups,rows} = chooseMaterial(analysis,excluded,stable);
  const operations = new Set(groups.flat().map(row => row.element.operation));
  const turns = brief.emotionSelection === false ? [] : evidence.turns;
  const stages = narrativeStages(analysis,groups,turns,stable ? rows : undefined);
  const material = stages.length ? stages : groups;
  const known = new Set(analysis.items.map(item=>item.id));
  const requiredIds = new Set(requiredSourceIds);
  const required = new Set(material.filter(group=>group.some(r=>requiredIds.has(r.id))));
  const minBars = minFormBars(form,Math.max(keys.length,required.size));
  const report = included=>({
    protected:sourceReport(protectedSourceIds,material,included,excluded,known),
    required:sourceReport(requiredSourceIds,material,included,excluded,known)
  });
  const eligibleIds = new Set(groups.flat().map(row=>row.id));
  const focus = analysis.purpose.source === 'user';
  const sequences = analysis.items.filter(item=>eligibleIds.has(item.id)).map(item =>
    sourceStages(item,turns.filter(turn=>turn.sourceId === item.id)).map(([row]) => ({
      sourceId:item.id,ref:row.element.ref,quote:row.span,operation:row.element.operation,
      weight:1+Number(row.element.blessingRole === 'wish')+Number(focus && row.element.purpose.rank > 0)
    })));
  const roleEvidence = (stages.length ? stages : groups).flat().filter(row =>
    ['exchange','resume','invite','converge','parallel'].includes(row.element.operation));
  const wantsSupport = roleEvidence.some(row => ['converge','parallel'].includes(row.element.operation));
  const pool = request.availablePrograms;
  assert.ok(pool === undefined || (Array.isArray(pool) && pool.every(midiByte)), '可用音色须为 MIDI 编号列表');
  const available = partOrder.filter(id => !pool || pool.includes(instruments[id].program));
  if (!request.parts && !available.length) throw new Error('音源没有内置自动配器可用的音色，请提供对应的 parts');
  const count = request.instrumentCount ?? (wantsSupport ? 3 : 2);
  const parts = readParts(request,available.slice(0,count));
  if (!request.parts && request.instrumentCount === undefined && wantsSupport && parts.length >= 3)
    parts[2].role = 'support';
  const decisions = {
    scene:{value:analysis.scene.name,source:analysis.scene.source ?? 'saved',evidence:analysis.scene.evidence ?? []},
    purpose:{value:analysis.purpose.name,source:analysis.purpose.source ?? 'saved',evidence:analysis.purpose.evidence ?? []},
    duration:{source:request.duration || brief.targetSeconds !== undefined ? 'user' : 'preset',seconds:timing.target},
    instruments:{source:request.parts ? 'user' : 'preset',countSource:request.parts || request.instrumentCount !== undefined ? 'user' :
      available.length < count ? 'available-programs' : wantsSupport ? 'text' : 'preset',availablePrograms:pool,roles:parts.map(({instrument,role}) => ({instrument,role})),
      evidence:[...new Map(roleEvidence.map(row => [JSON.stringify([row.id,row.element.ref,row.element.operation]),{
        sourceId:row.id,operation:row.element.operation,quote:row.element.evidence[0]}])).values()]},
    form:{source:form === 'auto' ? (stages.length ? 'text' : 'preset') : 'user',mode:form,
      modeSource:request.form === undefined ? 'preset' : 'user',
      method:form === 'auto' ? (stages.length ? 'source-order' : 'theme-groups') : form}
  };
  const intentDecisions = analysis.items.map(item=>({sourceId:item.id,status:item.blessingIntent?.status ?? 'legacy',
    evidence:item.blessingIntent?.evidence ?? []}));
  const makePlan = fields => ({title, sections:[], research:{version:3,parts,decisions,intentDecisions,...fields}});
  if (stable) decisions.form.sourceOrder=sourceOrder;
  if (analysis.purpose.focus?.length || analysis.scene.focus?.length)
    decisions.form.focus=focusReport(analysis,material,new Set());
  if (protectedSourceIds.length || requiredSourceIds.length) {
    const constraints = decisions.form.sourceConstraints = report(new Set());
    if (constraints.required.some(r=>!r.needed) || !Number.isFinite(minBars))
      return {plan:makePlan({status:'infeasible',reason:!Number.isFinite(minBars)
        ? '指定曲式无法完整容纳必须入曲的留言' : '必须入曲的留言缺失、被排除或不具备编排依据'}),spec:null};
  }
  if (!groups.length) return {plan:makePlan({status:'no-material', reason:'没有可由本条原话支持且获选的祝福材料'}),spec:null};
  const ranked = readCandidates(request).map(candidate => {
    const time = solveTiming(candidate.width,timing,minBars);
    const range = parts.every(part => {
      const motifs = part.role === 'lead' ? Object.values(candidate.phrases) :
        part.role === 'reply' ? [candidate.phrases.answer,candidate.phrases.theme] :
        harmony.map(chord => parsePhrase((part.role === 'bass' ? chord.slice(0,1) : chord.slice(1)).join(' ')));
      return tonality.every(local => motifs.every(motif => selectRegister(motif,part,local.key,local.scale) !== null));
    });
    const minNoteTicks = Math.min(...Object.values(candidate.phrases).map(phrase =>
      Math.min(...phrase.map(([,duration]) => duration))/phrase.reduce((sum,[,duration]) => sum+duration,0)*candidate.width*240));
    const playable = minNoteTicks >= 1;
    const sceneMatch = overlaps(candidate.sceneTags,labels(analysis.scene));
    const explicitSceneMatch = analysis.scene.source !== 'unspecified' && candidate.sceneTags.some(tag => [analysis.scene.id,analysis.scene.name]
      .some(label => label?.toLowerCase() === tag.toLowerCase()));
    const scene = Number(candidate.sceneOnly ? explicitSceneMatch : sceneMatch);
    const purpose = Number(overlaps(candidate.purposeTags,labels(analysis.purpose)));
    const semantics = [...operations].filter(operation => candidate.operations.includes(operation)).length / operations.size;
    const representativeScore = 3*scene+2*purpose+4*semantics;
    const development = matchDevelopment(sequences,candidate);
    const score = 3*scene+2*purpose+4*development.coverage;
    const reason = candidate.sceneOnly && !scene ? '候选谱限定使用场景' : !time.allowed ? '时长与速度约束冲突' : !range ? '候选乐句超出声部音域' :
      !playable ? '候选乐句低于谱面时间精度' : null;
    return {...candidate,timing:time,scene,purpose,semantics,score,representativeScore,alignment:development,eligible:reason === null,reason};
  }).sort((a,b) => Number(b.eligible)-Number(a.eligible) || round(a.timing.distance-b.timing.distance) ||
    (focus ? b.purpose-a.purpose : 0) || b.score-a.score || a.id.localeCompare(b.id,'en'));
  const audit = ranked.map(({id,title,source,meter,eligible,reason,score,representativeScore,alignment,scene,purpose,semantics,timing:time}) =>
    ({id,title,source,meter,eligible,reason,score,representativeScore,alignment,scene,purpose,semantics,timing:time}));
  const winner = ranked.find(row => row.eligible);
  if (!winner) return {plan:makePlan({status:'infeasible', candidates:audit,
    reason:'当前曲式、时长、速度、配器或候选限制下没有可行乐谱'}),spec:null};
  const bars = winner.timing.bars;
  if (request.capacityHints) decisions.form.capacityHints=capacityHints(winner,timing,minBars,form,material.length,required.size);
  const policy = {required,stable,hookId:analysis.hookId,protect:form==='auto' && request.protectTurns===true,pinned:protectedSourceIds};
  let layout;
  if (form === 'auto') {
    layout = semanticLayout(bars,material,tonality.length,focus,policy);
    if (request.protectTurns === true) {
      const {layout:next,trace}=protectTurns(layout,stages,{pinned:[...protectedSourceIds,...requiredSourceIds],hookId:analysis.hookId});
      layout=next;
      decisions.form.turnProtection=trace;
    }
  } else {
    const sizes = formBars(bars,form);
    const chosen = semanticLayout(sizes.length,material,sizes.length,focus,policy);
    layout = sizes.map((size,i)=>({bars:size,group:chosen[i].group}));
  }
  const included = new Set(layout.map(row=>row.group));
  if (decisions.form.focus) decisions.form.focus=focusReport(analysis,material,included);
  if (decisions.form.sourceConstraints) {
    const constraints = decisions.form.sourceConstraints = report(included);
    const protection = decisions.form.turnProtection;
    if (protection) for (const row of constraints.protected) {
      if (row.status !== 'complete' && !protection.unresolved.some(item=>item.id===row.id))
        protection.unresolved.push({id:row.id,status:row.status,needed:row.needed-row.kept});
    }
    if (constraints.required.some(row=>row.status!=='complete'))
      return {plan:makePlan({status:'infeasible',reason:'未能完整保留必须入曲的留言',candidates:audit}),spec:null};
  }
  // If the form has room for only the opening and closing, let the omitted
  // reminder enter as a half-bar response inside its own speaker's opening.
  for (const [index,[cue]] of stages.entries()) {
    if (cue.element.blessingRole !== 'care' || !index || layout.some(row=>row.group.includes(cue))) continue;
    const previous = stages[index-1][0];
    const slot = layout.find(row=>row.group.includes(previous));
    if (slot && !slot.embeddedCare && previous.id === cue.id && previous.element.blessingRole === 'memory')
      slot.embeddedCare = cue;
  }
  decisions.form.bars = layout.map(row => row.bars);
  const {spec:rawNotation,sections} = assemble(winner,parts,{title,key,mode,tailSeconds:timing.tailSeconds,
    tonality,harmony,replyDelayBeats,layout});
  const {spec:notation,trace} = applyMusicGestures(rawNotation,sections,parts,brief,analysis);
  if (request.expression==='expressive') decisions.musicGestures=trace;
  let spec = notation;
  const cues = [], used = new Set();
  const stagedTurns = new Set(stages.flat().map(row => row.turnId).filter(Boolean));
  if (emotionPerformance) for (const [index,section] of sections.entries()) {
    const turn = evidence.turns.find(t => t.sourceId === section.sourceIds[0] && !used.has(t.id) &&
      (!stagedTurns.has(t.id) || section.lyricMaterial.some(m => m.turnId === t.id && m.phase === 'after')));
    if (!turn) continue;
    used.add(turn.id);
    const edited = applyTurnPerformance(spec,index,turn,{melodyTrack:parts.find(p => p.role === 'lead').id,
      replyTrack:parts.find(p => p.role === 'reply')?.id, ...performance, operation:section.operation});
    spec = edited.spec;
    cues.push(edited.cue);
  }
  const applied = new Set(sections.flatMap(section => section.sourceIds));
  const plan = makePlan({status:'composed', candidateId:winner.id, candidates:audit,
    duration:{...timing, actualSeconds:winner.timing.seconds, withinTolerance:winner.timing.meetsDuration},
    cues, materialDecisions:analysis.items.map(item => ({sourceId:item.id,
      selection:excluded.has(item.id) ? 'excluded' : applied.has(item.id) ? 'assigned' :
        item.selected === null || item.blessingIntent?.status === 'unconfirmed' ? 'unscored' : 'deferred'}))});
  plan.sections = sections;
  return {plan,spec,notation};
}
