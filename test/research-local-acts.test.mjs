import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { composeFromAnalysis, composeFromTexts, retargetAnalysis } from '../research/text-to-music.mjs';
import { sourceStages } from '../research/research-form.mjs';

const corpus = (await readFile(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8'))
  .trim().split('\n').map(JSON.parse);
const config = {scene:'婚礼',purpose:'祝福',profile:'wedding',arrangement:{research:{duration:{seconds:60}}}};
const run = (id, options={}) => composeFromTexts([corpus.find(x => x.id === id)],{...config,...options});
// C's archived analysis did not extract the final wish. Preserve its original
// test contract as well as the three-stage contract for a fresh analysis.
const savedC = async () => JSON.parse(await readFile(new URL('./fixtures/W062-C.json',import.meta.url),'utf8'));
const sequence = item => sourceStages(item,[]).map(([e])=>e.element.operation);

test('distinct literal acts on two citations keep one source span per act and replay the same score',async () => {
  const result = await run('W027');
  const item = result.analysis.items[0];
  assert.equal(item.elements[item.selected].source,'婚礼题库读解');
  assert.deepEqual(result.plan.sections.map(s=>[s.blessingRole,s.operation,s.bars]),
    [['gratitude','acknowledge',6],['wish','sustain',18]]);
  const cues = result.plan.sections.flatMap(s=>s.lyricMaterial);
  assert.equal(cues.length,2);
  for (const {ref,quotes:[span]} of cues) {
    assert.equal(item.elements[ref].source,'显式文字线索');
    assert.equal(item.text.slice(span.start,span.end),span.quote);
    assert.ok(item.elements[ref].scoreEvidence.some(e=>e.start===span.start && e.end===span.end));
  }
  const replay = composeFromAnalysis(JSON.parse(JSON.stringify(result.analysis)),config.arrangement);
  assert.deepEqual(replay.piece.midi.toArray(),result.piece.midi.toArray());
});

test('a story retains its original action before local gratitude, without forcing an extra section',async () => {
  const saved = await savedC();
  const result = composeFromAnalysis(saved,config.arrangement);
  assert.deepEqual(result.plan.sections.map(s=>[s.operation,s.bars]),[['withdraw',16],['acknowledge',8]]);
  assert.equal(result.plan.sections[1].lyricMaterial[0].quotes[0].quote,'谢谢你呀');
  assert.equal(result.plan.research.candidateId,'next-beat-example');
  assert.ok(Math.abs(result.piece.duration-60)<1e-8);
  const single = composeFromAnalysis(saved,{research:{form:'single'}});
  assert.deepEqual(single.plan.sections.map(s=>s.operation),['withdraw']);
  const focus = composeFromAnalysis(retargetAnalysis(saved,{purpose:{name:'祝福',focus:['被认真对待']}}),config.arrangement);
  assert.deepEqual(focus.plan.sections.map(s=>s.operation),['withdraw']);
});

test('a different turn, repeated equivalent gestures or imagery cannot justify the split',async () => {
  for (const [id,ops] of [['W043',['converge']],['W069',['converge']],['W081',['sustain']],['W006',['echo','parallel']]]) {
    assert.deepEqual(sequence((await run(id)).analysis.items[0]),ops);
  }
});

test('a single anchor, rejected score evidence, partial overlap and conflicting acts keep prior reading', async () => {
  const {items:[item]} = await savedC();
  const original = structuredClone(item);
  const archive = item.elements[item.selected];
  const thanks = item.elements.find(e=>e.blessingRole==='gratitude');
  const spans = archive.scoreEvidence;
  archive.scoreEvidence = spans.slice(-1);
  assert.deepEqual(sequence(item),['withdraw']);
  archive.scoreEvidence = spans;
  const [span] = thanks.scoreEvidence;
  thanks.scoreEvidence = [];
  assert.deepEqual(sequence(item),['withdraw']);
  thanks.scoreEvidence = [{...span,start:span.start+1,quote:span.quote.slice(1)}];
  assert.deepEqual(sequence(item),['withdraw']);
  thanks.scoreEvidence = [span];
  item.elements.push({...thanks,ref:item.elements.length,blessingRole:'invitation',operation:'invite'});
  assert.deepEqual(sequence(item),['withdraw']);
  assert.deepEqual(sequence({...original,selectionSource:'全文语境读解'}),['withdraw']);
});

test('a fresh W062 keeps the last judgment and the earlier gesture on their own citations', async()=>{
  const z=await run('W062');
  const [story,thanks,wish]=z.plan.sections;
  assert.deepEqual(z.plan.sections.map(s=>[s.operation,s.bars]),[['withdraw',8],['acknowledge',4],['sustain',12]]);
  assert.equal(story.lyricMaterial[0].quotes[0].quote,'趿拉着拖鞋出去了');
  assert.equal(thanks.lyricMaterial[0].quotes[0].quote,'谢谢你呀');
  assert.equal(wish.blessingRole,'wish');
  assert.match(wish.lyricMaterial[0].quotes[0].quote,/^祝你和.*好好过你们的小日子$/);
  assert.deepEqual(composeFromAnalysis(z.analysis,config.arrangement).piece.midi.toArray(),z.piece.midi.toArray());
  const item=structuredClone(z.analysis.items[0]);
  item.elements.find(e=>e.blessingRole==='gratitude').scoreEvidence=[];
  assert.deepEqual(sequence(item),['withdraw','sustain']);
});
