import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTexts} from '../research/contextual-semantics.mjs';
import {analyzeTexts as standalone} from '../research/semantic-function-v2.1.mjs';
import {composeFromTexts} from '../research/text-to-music.mjs';

async function roles(text) {
  const run = await analyzeTexts([text]);
  assert.deepEqual(run,await standalone([text]));
  return run.items[0].elements.filter(e=>e.operation && e.scoreEvidence.length)
    .map(e=>e.blessingRole);
}

test('direct expressions and paraphrases remain distinct from instructions',async()=>{
  for (const text of ['愿你能实现心愿。','我衷心祝愿你们白头到老。','盼着大家平平安安。','希望你去到向往的地方。','愿你以后不再孤单。','愿你以后不会再生病。'])
    assert.ok((await roles(text)).includes('wish'),text);
  for (const text of ['希望你把健康表提交上去。','我愿意为你点灯。','我不祝你们幸福。','我祝你们不再幸福。','愿你在会议室按时开会。','我转述，愿你平安。','我盼着自己健康。','希望你能告诉我平安酒店在哪。'])
    assert.ok(!(await roles(text)).includes('wish'),text);
});

test('scope of invitation follows actor, future action and polarity',async()=>{
  for(const text of ['下次咱俩一起回来。','下周，我们再聚吧。','今年去不了，但明年我们一起回来吧。','咱们改天再见吧。','别忘了明年我们一起回来。','我们明年不见不散。'])
    assert.ok((await roles(text)).includes('invitation'),text);
  for(const text of ['下次你俩一起回来。','下回他们一起去坐车。','明年他和她一起回来。','明年我们再聚吗？','她说：“明年我们一起回去吧。”','明年我们再见，算了。','我还记得我们一起打球。','如果有空，明年咱们一起聚。'])
    assert.ok(!(await roles(text)).includes('invitation'),text);
  for(const form of ['不能','没法','无法','不打算','不再','不会','不要','不愿意'])
    assert.deepEqual(await roles('谢谢你。明年我们'+form+'一起回来。'),['gratitude'],form);
});

test('slots refer only to literal words in the same unquoted clause',async()=>{
  const text='🌊。我祝愿你们今后越来越好。\n下周，我们一起回去吧。';
  const {items:[item]}=await analyzeTexts([text]);
  const [wish]=item.elements.filter(e=>e.blessingRole==='wish');
  const [invite]=item.elements.filter(e=>e.blessingRole==='invitation');
  assert.deepEqual([wish.actor,wish.target,wish.mode,wish.time],['我','你们','祝愿','今后']);
  assert.deepEqual([invite.actor,invite.time],['我们','下周']);
  for(const el of [wish,invite]) for(const value of Object.values(el.fieldEvidence)){
    assert.equal(text.slice(value.start,value.end),value.quote);
    assert.equal(el.evidence[0].turn,value.turn);
    assert.ok(el.evidence[0].start<=value.start && el.evidence[0].end>=value.end);
  }
});

test('invitation needs supporting evidence and a held reader cannot be bypassed',async()=>{
  for(const text of ['明年咱俩一起再聚。','谢谢你。\n明年咱俩一起再聚。'])
    assert.equal((await composeFromTexts([text])).piece,null);
  const reader=async({stage})=>{
    if(stage==='extract') return {elements:[{path:'intent',operation:'sustain',tags:['祝愿'],theme:'祝愿',meaning:'祝愿',blessingRole:'wish',evidence:['祝愿你们平安']}]};
    if(stage==='verify') return {reviews:[{index:0,verdict:'uncertain',reason:'需核实'}]};
    assert.fail('No prior evidence may be restored');
  };
  const result=await composeFromTexts(['祝愿你们平安。'],{}, {reader});
  assert.equal(result.analysis.items[0].held.length,1);
  assert.equal(result.piece,null);
});
