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
  const stages = [];
  let end = 0;
  for (const event of events) {
    if (event.span.start < end) continue;
    end = event.span.end;
    const previous = stages.at(-1);
    if (previous && event.element.theme === previous[0].element.theme &&
        event.element.operation === previous[0].element.operation) previous.push(event);
    else stages.push([event]);
  }
  return stages;
}

export function narrativeStages(analysis, groups, turns) {
  const byId = new Map(analysis.items.map(item => [item.id,item]));
  const layout = [];
  const sequences = new Map();
  for (const row of groups.flat()) {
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

export function semanticLayout(bars, stages, keyCount, focus) {
  // Keep at least one complete candidate phrase (one bar) per section.
  const count = Math.min(bars, Math.max(keyCount,stages.length));
  const rows = Array.from({length:count}, (_,i) => {
    const start = Math.floor(i*stages.length/count);
    // When there are fewer bars than stages, retain opening and closing if possible.
    const index = stages.length > count && count > 1 ? Math.round(i*(stages.length-1)/(count-1)) : start;
    if (count === 1 && stages.length > 1) {
      return stages.find(stage=>stage.some(row => focus && row.element.purpose?.rank > 0)) ??
        stages.findLast(stage=>stage.some(row=>row.element.blessingRole === 'wish')) ?? stages[index];
    }
    return stages[index];
  });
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
