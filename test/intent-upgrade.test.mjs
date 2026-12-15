import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {analyzeTexts,composeFromTexts,composeFromAnalysis} from '../research/text-to-music.mjs';
import {analyzeTexts as independent} from '../research/semantic-function-v2.1.mjs';

async function check(text) {
  const out=await composeFromTexts([text]);
  const item=out.analysis.items[0];
  assert.equal(item.sourceDigest,createHash('sha256').update(text,'utf8').digest('hex'));
  assert.deepEqual(out.analysis,await independent([text]));
  for (const e of item.elements) {
    for(const span of [...e.evidence,...e.scoreEvidence,...Object.values(e.fieldEvidence??{})]) {
      assert.equal(text.slice(span.start,span.end),span.quote);
    }
    for (const span of Object.values(e.fieldEvidence??{}))
      assert.ok(e.evidence.some(q=>q.start<=span.start && span.end<=q.end && q.turn===span.turn));
  }
  for(const {ref,quote,role} of item.blessingIntent.evidence){
    const e=item.elements[ref];
    assert.equal(e.blessingRole,role);
    assert.ok(e.scoreEvidence.some(q=>q.start===quote.start && q.end===quote.end));
  }
  const replay=composeFromAnalysis(JSON.parse(JSON.stringify(out.analysis)));
  assert.deepEqual(replay.piece?.midi.toArray(),out.piece?.midi.toArray());
  return {...out,item,acts:item.elements.filter(e=>e.operation)};
}

test('a proposal framed as a question may have a role without licensing a score',async()=>{
  for(const text of ['周日咱们一起去海边散步，行吗？','过完年陪我去看场球，好不好？','你愿意周五陪我去听歌吗？']){
    const {acts,piece,item}=await check(text);
    assert.equal(acts.filter(e=>e.blessingRole==='invitation').length,1,text);
    assert.equal(item.blessingIntent.status,'unconfirmed');
    assert.equal(piece,null);
  }
  for(const text of ['明年咱们再聚吗？','上次咱们一起去听歌，怎么样？','她说：“周日咱俩一起走好吗？”',
    '下周咱们一起回来提交资料，行吗？','明年咱们回来吧。我们的约定取消了。']){
    assert.equal((await check(text)).acts.filter(e=>e.blessingRole==='invitation').length,0,text);
  }
});

test('a supported reunion survives word order and time changes',async()=>{
  for(const phrase of ['下周我们一起回来吧。','我们下周一起回来吧。','我们明年再聚，行吗？']){
    const out=await check('我记得你帮我搬家的那天。'+phrase);
    assert.equal(out.item.blessingIntent.status,'contextual',phrase);
    assert.deepEqual(out.item.blessingIntent.evidence.map(x=>x.role),['memory','invitation']);
    assert.ok(out.plan.sections.some(s=>s.operation==='invite'));
    assert.ok(out.piece);
  }
});

test('separate speakers and explicit addressees cannot pool a care cue and an invitation',async()=>{
  for(const text of ['甲：以后常联系。乙：明年我们一起回来吧。','以后常联系。\n明年咱们一起回来吧。',
    '小李，照顾好自己。小王，明年我们一起再聚吧。']){
    const {item,piece}=await check(text);
    assert.equal(item.blessingIntent.status,'unconfirmed',text);
    assert.equal(piece,null);
  }
  const mixed=await check('甲：愿你健康。乙：下周咱们一起回来吧。');
  assert.ok(mixed.piece);
  assert.deepEqual(mixed.plan.sections.map(s=>s.blessingRole),['wish']);
});

test('an optative retains a coordinated addressee, offsets and dependent clauses',async()=>{
  const text='🎺。我就想说，预祝你和小舟今后工作顺利，身体健康。';
  const {item,acts}=await check(text);
  assert.equal(acts.length,1);
  assert.equal(acts[0].target,'你和小舟');
  assert.equal(acts[0].mode,'预祝');
  assert.equal(item.blessingIntent.evidence[0].quote.quote,'预祝你和小舟今后工作顺利，身体健康');
  const extended=await check('祝你们新婚快乐，身体硬朗，常有时间回家。谢谢你。');
  assert.equal(extended.acts.filter(e=>e.blessingRole==='wish').length,1);
  assert.equal(extended.item.blessingIntent.evidence[0].quote.quote,'祝你们新婚快乐，身体硬朗，常有时间回家');
  assert.deepEqual(extended.plan.sections.map(s=>s.blessingRole),['wish','gratitude']);
});

test('sorting out a commission never promotes a report, a command or a harmful outcome',async()=>{
  for(const text of ['他想说，愿你生日快乐。','希望你能在今天给我发一份文件。','预祝你们开会签到。','愿你们永远失去健康。','未来，也有人陪你走一段路。这句祝愿我收回。']){
    const out=await check(text);
    assert.equal(out.piece,null,text);
  }
});

test('an ordinary invitation may accompany independently supported material without licensing it',async()=>{
  const {item,plan}=await check('我记得你搬来的那天。以后常联系。周末咱们一起吃饭，行吗？');
  assert.deepEqual(item.blessingIntent.evidence.map(e=>e.role),['memory','care']);
  assert.deepEqual(plan.sections.map(s=>s.blessingRole),['memory','care','invitation']);
});
