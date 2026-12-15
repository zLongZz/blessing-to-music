import test from 'node:test';
import assert from 'node:assert/strict';
import {composeFromTexts,composeFromAnalysis} from '../research/text-to-music.mjs';
import {analyzeTexts as standalone} from '../research/semantic-function-v2.1.mjs';

test('reported blessing does not become a first-person act, but a separate wish stays active',async()=>{
 for(const text of ['祝你每个冬天都过得暖和的是姑姑。','祝你们一切顺利的人是老师。','下周咱们再聚吧，那句话是小李写的。','妈妈让我带话，愿你一路顺风。']){
   const z=await composeFromTexts([text]);
   assert.equal(z.piece,null,text);
   assert.ok(!z.analysis.items[0].elements.some(e=>e.operation && ['wish','invitation'].includes(e.blessingRole)),text);
   const own=await composeFromTexts([text+'我也祝你早日康复。']);
   assert.equal(own.analysis.items[0].blessingIntent.evidence[0].quote.quote,'我也祝你早日康复');
 }
});

test('dependent wish can extend over one comma without absorbing an independent act or another turn',async()=>{
 for(const [text,span] of [
   ['祝你们往后翻相册，有一大堆这样笑眯眯的人在里头。','祝你们往后翻相册，有一大堆这样笑眯眯的人在里头'],
   ['我祝你一路顺风，谢谢你一直等我。','我祝你一路顺风'],
   ['愿你平安，\n也有人陪你。','愿你平安'],
   ['我祝你们往后，有更多时间陪伴彼此。','我祝你们往后，有更多时间陪伴彼此']]){
  const z=await composeFromTexts([text]);
  assert.equal(z.analysis.items[0].blessingIntent.evidence[0].quote.quote,span,text);
  assert.deepEqual(z.analysis,await standalone([text]));
  assert.deepEqual(z.piece.midi.toArray(),composeFromAnalysis(JSON.parse(JSON.stringify(z.analysis))).piece.midi.toArray());
 }
});

test('unsupported administrative requests and third parties do not authorize a joint plan',async()=>{
 for(const text of ['我请你明天来我家帮我填表。','下周他请我们一起去。','下回她和我一起回来。','下周我们一起回来开会。','明年我们一起回来不可能了。']){
   const z=await composeFromTexts(['我记得那张照片。'+text]);
   assert.ok(!z.analysis.items[0].elements.some(e=>e.operation && e.blessingRole==='invitation'),text);
 }
});

test('direct invitation retains distinct addressee, actor and action with the exact text',async()=>{
 const z=await composeFromTexts(['🌼。我邀请你们俩周六来家里吃饭。']);
 const cue=z.analysis.items[0].elements.find(e=>e.operation && e.blessingRole==='invitation');
 assert.deepEqual([cue.actor,cue.target,cue.mode,cue.time],['我','你们俩','邀请','周六']);
 assert.equal(z.piece,null);
 for(const s of Object.values(cue.fieldEvidence))assert.equal(z.analysis.items[0].text.slice(s.start,s.end),s.quote);
});
