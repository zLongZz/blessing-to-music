// Align each speaker separately. A match may skip steps, but cannot reverse them
// or use one phrase position twice. The trace links every awarded point to a span.
function align(stages, development) {
  let previous = Array.from({length:development.length+1},()=>({weight:0,matches:[]}));
  for (const stage of stages) {
    const current = [previous[0]];
    for (const [index,step] of development.entries()) {
      let best = previous[index+1].weight >= current[index].weight ? previous[index+1] : current[index];
      const weight = previous[index].weight+stage.weight;
      if (step.operation === stage.operation && weight > best.weight) {
        best = {weight,matches:[...previous[index].matches,{...stage,phrase:step.phrase}]};
      }
      current.push(best);
    }
    previous = current;
  }
  return previous.at(-1);
}

export function matchDevelopment(sequences,candidate) {
  let earned = 0, possible = 0;
  const matches = [];
  for (const stages of sequences) {
    possible += stages.reduce((sum,stage)=>sum+stage.weight,0);
    const alignment = candidate.development ? align(stages,candidate.development) : null;
    const supported = alignment?.matches ?? stages.filter(stage=>candidate.operations.includes(stage.operation))
      .map(stage=>({...stage,phrase:null}));
    matches.push(...supported);
    earned += supported.reduce((sum,stage)=>sum+stage.weight,0);
  }
  return {method:candidate.development ? 'ordered-phrases' : 'operation-tags',
    coverage:possible ? earned/possible : 0,matches};
}
