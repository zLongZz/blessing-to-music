import { savedBrief } from './analysis-integrity.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { analyzeTexts, arrangementBrief, upgradeBlessingAnalysis } from './contextual-semantics.mjs';
import { arrangeMusic } from './arrangement.mjs';
import { composeMusicV2 } from './music-function-v2.mjs';
import { transcribeRecordings, transcriptTexts } from '../src/recording-to-music.mjs';

export { transcribeRecordings };

export { analyzeTexts, arrangementBrief, retargetAnalysis, weddingContext } from './contextual-semantics.mjs';
export { selectTexts } from '../src/text-selection.mjs';
export { arrangeMusic, arrangeMusic as planTextMusic } from './arrangement.mjs';

/** Reuse a saved semantic analysis with a new musical brief. */
function compileAnalysis(analysis, brief) {
  const { plan, spec, notation } = arrangeMusic(analysis, brief);
  return { analysis, plan, spec, piece: spec ? composeMusicV2(spec) : null, ...(notation ? {notation} : {}) };
}

export function composeFromAnalysis(analysis, brief = {}) {
  brief = savedBrief(analysis,brief);
  const research = brief.research !== undefined;
  const result = compileAnalysis(research ? upgradeBlessingAnalysis(analysis) : analysis, brief);
  if (result.plan.research) result.plan.research.input = 'saved-analysis';
  return result;
}

export async function composeFromTexts(texts, config = {}, services = {}) {
  const brief = arrangementBrief(config);
  const context = brief.research ? {...config, arrangement:brief, profile:config.profile ?? 'general'} : config;
  const analysis = await analyzeTexts(texts, context, services);
  return compileAnalysis(analysis, brief);
}

/** Each round samples without replacement. Distinct rounds draw from the entire eligible pool. */
export async function composeTextSeries(texts,config = {},services={}) {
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

export async function composeFromRecordings(input, config = {}, services = {}) {
  const transcripts = await transcribeRecordings(input, config.asr, services);
  const result = await composeFromTexts(transcriptTexts(transcripts), config, services);
  return {...result, transcripts};
}

export async function composeRecordingSeries(input, config = {}, services = {}) {
  const transcripts = await transcribeRecordings(input, config.asr, services);
  const series = await composeTextSeries(transcriptTexts(transcripts), config, services);
  return {...series, transcripts};
}
