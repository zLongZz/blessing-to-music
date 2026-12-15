import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTexts, composeFromTexts, composeFromAnalysis } from '../research/text-to-music.mjs';

const intro = '我记得旧站台的长椅。';
const invitations = item => item.elements.filter(e=>e.blessingRole === 'invitation' && e.operation === 'invite');

test('local refusal cannot establish an invitation or score by borrowing a memory', async () => {
  const rejected = ['不能','没法','无法','不再','不会','不打算','没办法','不方便','不愿意','别']
    .map(word=>'明年我们'+word+'一起回来。');
  rejected.push('下次我们一块回不来了。','明年我们一起回来这事，还是算了。','下回咱们能不能一起来。');
  for (const sentence of rejected) {
    const {analysis, piece} = await composeFromTexts(intro+sentence);
    const item = analysis.items[0];
    assert.equal(invitations(item).length,0,sentence);
    assert.ok(item.elements.some(e=>e.blessingRole==='memory'),sentence);
    assert.equal(item.blessingIntent.status,'unconfirmed',sentence);
    assert.equal(piece,null,sentence);
  }
});

test('affirmative invitation still needs local support and keeps literal offsets', async () => {
  for (const sentence of ['明年我们不能不一起回来。','下次别忘了一起回来。','改天一起再聚吧，不见不散。',
    '今年没法一起回来，但明年我们一起回来吧。','🚊上回我来晚了。不过下回我们一块回来吧。']) {
    const text = intro+sentence;
    const {analysis, piece} = await composeFromTexts(text);
    const item = analysis.items[0], cues = invitations(item);
    assert.equal(cues.length,1,sentence);
    assert.equal(item.blessingIntent.status,'contextual',sentence);
    const [span] = cues[0].scoreEvidence;
    assert.equal(text.slice(span.start,span.end),span.quote);
    assert.equal(span.turn,1);
    assert.ok(piece);
    assert.deepEqual(composeFromAnalysis(analysis).piece.midi.toArray(),piece.midi.toArray());
  }
  assert.equal((await composeFromTexts(intro+'\n明年我们一起回来吧。')).piece,null);
});

test('attribution and questions veto only the locally unsupported intent', async () => {
  for (const sentence of ['她在明信片上写着，明年我们一起回来吧。','明年我们一起回来吧，那是老师的原话。',
    '他对我说，愿你一路顺风。','愿你幸福，她在信里写道。','明年我们一起回来吗。','如果有机会，明年我们一起回来吧。']) {
    const {items:[item]} = await analyzeTexts(intro+sentence+'谢谢你。');
    assert.equal(invitations(item).length,0,sentence);
    assert.equal(item.blessingIntent.status,'unconfirmed',sentence);
    assert.ok(item.elements.some(e=>e.blessingRole==='gratitude'),sentence);
  }
});

test('a separate wish remains playable when a reunion is cancelled', async () => {
  const text = intro+'明年我们无法一起回来。愿你不再孤单，愿你一路顺风。';
  const {analysis,plan,piece} = await composeFromTexts(text);
  assert.equal(invitations(analysis.items[0]).length,0);
  assert.equal(analysis.items[0].blessingIntent.status,'explicit');
  assert.equal(plan.sections.at(-1).blessingRole,'wish');
  assert.ok(piece);
});

test('reader vetoes remain held and saved selections remain withheld', async () => {
  const text = '明年我们一起回来吧。';
  const reader = async ({stage}) => {
    if (stage==='extract') return {elements:[{theme:'邀约',meaning:'邀约相聚',evidence:['明年我们一起回来吧'],
      path:'intent',blessingRole:'invitation',operation:'invite',tags:['邀约']}]};
    assert.equal(stage,'verify');
    return {reviews:[{index:0,verdict:'uncertain',reason:'未知的受话人'}]};
  };
  const {analysis,piece} = await composeFromTexts(text,{}, {reader});
  assert.equal(analysis.items[0].held.length,1);
  assert.equal(analysis.items[0].selected,null);
  assert.equal(piece,null);
  assert.equal(composeFromAnalysis(analysis).piece,null);
});
