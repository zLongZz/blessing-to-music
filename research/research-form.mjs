// A full-message reading can cite the specific act that closes a story.
// Resolve exact ties and exact runs of adjacent citations after overlap pruning.
// One quote cannot manufacture a sequence. Different turns cannot license it.
function localActs(item, chosen, events, accepted) {
  if (chosen?.source !== '婚礼题库读解' || chosen.blessingRole !== 'context' ||
      item.selectionSource === '全文语境读解' || chosen.purpose?.rank > 1 || chosen.scene?.rank > 1) return;
  const key = ({turn,start,end}) => [turn,start,end].join('/');
  const direct = new Map();
  for (const event of events) {
    const {element,span} = event;
    if (event.phase || element.source !== '显式文字线索' ||
        !['gratitude','wish','invitation','care'].includes(element.blessingRole)) continue;
    const id = key(span);
    const prior = direct.get(id);
    if (!prior) {
      if (!direct.has(id)) direct.set(id,event);
    } else if (prior.element.operation !== element.operation || prior.element.blessingRole !== element.blessingRole) {
      direct.set(id,null); // Ambiguous ties retain the original interpretation.
    }
  }
  const turns = new Map();
  for (const [i,event] of accepted.entries()) {
    const turn = event.span.turn;
    if (event.phase || event.element.ref !== chosen.ref || !Number.isInteger(turn)) continue;
    if (!turns.has(turn)) turns.set(turn,[]);
    turns.get(turn).push(i);
  }
  for (const indices of turns.values()) {
    const local = indices.map(i => direct.get(key(accepted[i].span)) ?? accepted[i]);
    if (new Set(local.map(e => e.element.operation)).size < 2) continue;
    for (const [j,i] of indices.entries()) accepted[i] = local[j];
  }
  // A full wish can exactly cover several adjacent archived excerpts.
  // Do not bridge a word, a different action, a turn or a partial overlap.
  for (const event of direct.values()) {
    if (event?.element.blessingRole!=='wish') continue;
    const {span}=event;
    const start=accepted.findIndex(e=>e.span.start===span.start);
    const last=accepted.findIndex(e=>e.span.end===span.end);
    if (start<0 || last<=start) continue;
    const run=accepted.slice(start,last+1);
    if (!run.every((e,j)=>e.element.ref===chosen.ref && !e.phase && e.span.turn===span.turn &&
        (!j || /^[，,、\s]*$/u.test(item.text.slice(run[j-1].span.end,e.span.start))))) continue;
    if (events.some(e=>e!==event && e.element.ref!==chosen.ref &&
        e.span.start<span.end && e.span.end>span.start)) continue;
    if (!accepted.some(e=>e.span.turn===span.turn && (e.span.end<=span.start || e.span.start>=span.end)
        && e.element.operation!==event.element.operation)) continue;
    accepted.splice(start,run.length,event);
  }
}

// Order is established within one speaker record. Independent records may reinforce
// an existing stage, but their input order does not establish a narrative transition.
export function sourceStages(item, turns) {
  const chosen = item.elements[item.selected];
  const events = [];
  const choices = item.elements;
  for (const element of choices) {
    if (!element.operation || element.ref === null) continue;
    for (const span of element.scoreEvidence ?? element.evidence) {
      events.push({id:item.id,element:{...element,evidence:[span]},span});
    }
  }
  const activeTurns = new Set(item.blessingIntent?.evidence.map(e=>e.quote.turn));
  for (const turn of turns) {
    if (activeTurns.size && !activeTurns.has(turn.before.turn)) continue;
    for (const [phase,span] of [['before',turn.before],['after',turn.after]]) {
      events.push({id:item.id,element:{...chosen,blessingRole:'context',theme:span.quote,meaning:span.quote,
        operation:['tension','worry','reluctance','sadness'].includes(span.state) ? 'withdraw' :
          span.state === 'ease' ? 'resume' : 'accent',evidence:[span]},span,turnId:turn.id,phase});
    }
  }
  events.sort((a,b) => a.span.start-b.span.start || Number(Boolean(b.phase))-Number(Boolean(a.phase)) ||
    Number(b.element.ref === chosen.ref)-Number(a.element.ref === chosen.ref));
  // A requested focus changes emphasis without truncating earlier evidence.
  const accepted = [];
  let end = 0;
  for (const event of events) {
    if (event.span.start < end) continue;
    end = event.span.end;
    accepted.push(event);
  }
  localActs(item,chosen,events,accepted);
  const stages = [];
  for (const event of accepted) {
    const previous = stages.at(-1);
    if (previous && event.element.theme === previous[0].element.theme &&
        event.element.operation === previous[0].element.operation) previous.push(event);
    else stages.push([event]);
  }
  return stages;
}

export function narrativeStages(analysis, groups, turns, sourceRows = groups.flat()) {
  const byId = new Map(analysis.items.map(item => [item.id,item]));
  const layout = [];
  const sequences = new Map();
  for (const row of sourceRows) {
    const item = byId.get(row.id);
    const stages = sourceStages(item,turns.filter(turn=>turn.sourceId === row.id));
    if (!stages.length) continue;
    const key = JSON.stringify(stages.map(([cue])=>[cue.element.theme,cue.element.operation]));
    const prior = sequences.get(key);
    if (prior) {
      for (const [index,stage] of stages.entries()) prior[index].push(...stage);
    } else {
      sequences.set(key,stages);
      layout.push(...stages);
    }
  }
  return [...sequences.values()].some(stages=>stages.length > 1) ? layout : [];
}

// An explicit focus phrase (rank > 1) takes priority over an ordinary
// purpose match. Resolve ties in the original staged order.
function singleStage(stages, focus) {
  let best, priority = 0;
  for (const group of stages) {
    for (const {element} of group) {
      const purpose = focus ? element.purpose?.rank ?? 0 : 0;
      const scene = element.scene?.rank ?? 0;
      const rank = purpose > 1 ? 3 : scene > 1 ? 2 : purpose > 0 ? 1 : 0;
      const score = rank === 3 ? purpose : rank === 2 ? scene : 0;
      if (rank > priority || (rank === priority && score > (best?.score ?? 0))) {
        best = {group,score};
        priority = rank;
      }
    }
  }
  return best?.group ?? stages.findLast(stage=>stage.some(row=>row.element.blessingRole === 'wish')) ?? stages[0];
}

function turnRank(events) {
  if (events.some(x=>x.phase==='before' && x.turnId && events.some(y=>y.turnId===x.turnId && y.phase==='after'))) return 2;
  if (events.some(x=>x.element.blessingRole==='gratitude' && x.element.source==='显式文字线索' &&
      events.some(y=>y.span.turn===x.span.turn && y.element.operation!==x.element.operation))) return 1;
  return 0;
}

// Rank complete source sequences, not positions on a grid spanning all inputs.
// If the last block crosses the budget, keep a prefix of that block. Sort the
// admitted slots back into their original sequence before assigning bars.
function stableSlots(stages,count,required,{hookId,protect,pinned=[]}) {
  const blocks = new Map();
  for (const group of stages) {
    const id = group[0].id;
    if (!blocks.has(id)) blocks.set(id,[]);
    blocks.get(id).push(group);
  }
  const ranked = [...blocks.values()].map(groups=>{
    const ids = new Set(groups[0].map(r=>r.id));
    const events = groups.flat();
    const focus = Math.max(...events.map(r=>r.element.purpose?.rank ?? 0));
    const scene = Math.max(...events.map(r=>r.element.scene?.rank ?? 0));
    const turn = !protect || groups.length<2 ? 0 : pinned.some(id=>ids.has(id)) ? 3 :
      Math.max(...[...ids].map(id=>turnRank(events.filter(r=>r.id===id))));
    return {groups,hook:Number(ids.has(hookId)),focus,scene,turn,support:ids.size};
  }).sort((a,b)=>b.hook-a.hook || Math.max(1,b.focus)-Math.max(1,a.focus) ||
    Math.max(1,b.scene)-Math.max(1,a.scene) || b.turn-a.turn || b.support-a.support ||
    b.focus-a.focus || b.scene-a.scene);
  const kept = new Set(required);
  for (const {groups} of ranked) for (const group of groups) if (kept.size<count) kept.add(group);
  return stages.filter(group=>kept.has(group));
}

export function semanticLayout(bars, stages, keyCount, focus, options = {}) {
  const {required = new Set(), stable = false} = options;
  const count = Math.min(bars, Math.max(keyCount,stages.length));
  let rows;
  if (count===1) {
    rows = [required.size ? required.values().next().value : singleStage(stages,focus)];
  } else if (stable && stages.length>count && new Set(stages.flat().map(r=>r.id)).size>1) {
    rows = stableSlots(stages,count,required,options);
  } else {
    rows = Array.from({length:count}, (_,i) => {
      const index = stages.length > count ? Math.round(i*(stages.length-1)/(count-1)) : Math.floor(i*stages.length/count);
      return stages[index];
    });
    if (required.size && count < stages.length) {
      const kept = new Set(required);
      for (const group of rows) if (kept.size < count) kept.add(group);
      rows = stages.filter(group=>kept.has(group));
    }
  }
  // Relative prominence, independent of word count; short wishes keep a full phrase.
  const weights = rows.map(group => 1 + Number(group.some(row => ['wish','invitation'].includes(row.element.blessingRole))) +
    Number(Boolean(focus) && group.some(row=>row.element.purpose?.rank > 0)));
  const total = weights.reduce((a,b) => a+b,0);
  let weight = 0;
  let previous = 0;
  return rows.map((group,i) => {
    weight += weights[i];
    const end = Math.min(bars-(count-i-1),Math.max(previous+1,Math.round(bars*weight/total)));
    const size = end-previous;
    previous = end;
    return {group,bars:size};
  });
}

// Opt-in for short auto-form arrangements only. Keep candidate ranking and all
// within-message stage order. Repair a missing span only as a complete block.
export function protectTurns(layout, stages, options = {}) {
  const {pinned = [], hookId = null} = options;
  const trace = {changed: [], unresolved: [], protected: []};
  if (!stages.length || stages.length <= layout.length || layout.length < 2) {
    trace.reason = !stages.length ? 'no-sequences' :
      stages.length <= layout.length ? 'no-overflow' : 'shorter-than-pair';
    return {layout,trace};
  }
  const groups = stages.map(s=>[...new Set(s.map(x=>x.id))]);
  const all = new Map();
  groups.forEach((ids,i)=>ids.forEach(id=>{
    if (!all.has(id)) all.set(id,[]);
    all.get(id).push(i);
  }));
  if (all.size < 2) return {layout,trace};
  const locked = new Set([...pinned,hookId]);
  const picks = new Set(layout.map(x=>stages.indexOf(x.group)));
  const priorities = [];
  for (const [id,idx] of all) {
    if (idx.length<2) continue;
    const ev = idx.flatMap(j=>stages[j].filter(x=>x.id===id));
    const rank = locked.has(id) ? 3 : turnRank(ev);
    if (rank) priorities.push({id,idx,rank});
  }
  for (const {id,idx,rank} of priorities.sort((a,b)=>b.rank-a.rank || a.idx[0]-b.idx[0])) {
    trace.protected.push(id);
    const gaps=idx.filter(i=>!picks.has(i));
    if (!gaps.length) continue;
    const eligible = [...picks].filter(i=>i>0 && i<stages.length-1 && groups[i].length===1 &&
      !locked.has(groups[i][0]) && all.get(groups[i][0]).length===1 &&
      stages[i].every(x=>!(x.element.purpose?.rank>1 || x.element.scene?.rank>1)));
    if (eligible.length < gaps.length) {
      trace.unresolved.push({id,needed:gaps.length,available:eligible.length});
      continue;
    }
    for (const add of gaps) {
      // Never alter the first and last admissions, a shared slot, or another
      // multi-stage narrative. Prefer the closest single slot without a focus.
      const score=j=>Math.max(...stages[j].map(x=>x.element.purpose?.rank??0));
      eligible.sort((a,b)=>score(a)-score(b) || Math.abs(a-add)-Math.abs(b-add) || a-b);
      const drop=eligible.shift(); picks.delete(drop); picks.add(add);
      trace.changed.push({id,rank,addedIndex:add,removedIndex:drop,removed:groups[drop][0]});
    }
  }
  return {layout:[...picks].sort((a,b)=>a-b).map(i=>({group:stages[i],bars:1})),trace};
}
