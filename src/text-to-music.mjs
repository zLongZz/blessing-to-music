import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { analyzeTexts } from './contextual-semantics.mjs';
import { arrangeMusic } from './arrangement.mjs';
import { composeMusicV2 } from './music-function-v2.mjs';
import { transcribeRecordings, transcriptTexts } from './recording-to-music.mjs';

export { transcribeRecordings };

export { analyzeTexts, weddingContext } from './contextual-semantics.mjs';
export { selectTexts } from './text-selection.mjs';
export { arrangeMusic, arrangeMusic as planTextMusic } from './arrangement.mjs';

/** Reuse a saved semantic analysis with a new musical brief. */
export function composeFromAnalysis(analysis, brief = {}) {
  const { plan, spec } = arrangeMusic(analysis, brief);
  return { analysis, plan, spec, piece: spec ? composeMusicV2(spec) : null };
}

export async function composeFromTexts(texts, config, services = {}) {
  const analysis = await analyzeTexts(texts, config, services);
  return composeFromAnalysis(analysis, { ...config.music, ...config.arrangement });
}

/** Each round samples without replacement. Distinct rounds draw from the entire eligible pool. */
export async function composeTextSeries(texts,config,services={}) {
  const {rounds=1,...selection}=config.selection??{};
  assert.ok(Number.isSafeInteger(rounds)&&rounds>0,'rounds 须为正整数');
  if(rounds===1){
    const piece=await composeFromTexts(texts,{...config,selection},services);
    return {seed:piece.analysis.selection.seed,rounds:[piece]};
  }
  const mode=selection.mode??(selection.count===undefined?'all':'random');
  assert.ok(mode==='random','多轮独立抽样须选 random');
  assert.ok(selection.seed===undefined||typeof selection.seed==='string'||Number.isSafeInteger(selection.seed),'seed 须为字符串或整数');
  const seed=String(selection.seed??randomBytes(12).toString('hex'));
  const instances=[];
  for(let i=0;i<rounds;i++){
    const next={...selection,seed:JSON.stringify([seed,i+1])};
    instances.push(await composeFromTexts(texts,{...config,selection:next},services));
  }
  return {seed,rounds:instances};
}

export async function composeFromRecordings(input, config, services = {}) {
  const transcripts = await transcribeRecordings(input, config.asr, services);
  const result = await composeFromTexts(transcriptTexts(transcripts), config, services);
  return {...result, transcripts};
}

export async function composeRecordingSeries(input, config, services = {}) {
  const transcripts = await transcribeRecordings(input, config.asr, services);
  const series = await composeTextSeries(transcriptTexts(transcripts), config, services);
  return {...series, transcripts};
}
