import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { collectEmotionTurns } from '../src/arrangement-evidence.mjs';
import { analyzeTexts, weddingContext } from '../src/contextual-semantics.mjs';

const analyze = texts => analyzeTexts(texts, weddingContext({mode:'all'}));

test('full wedding reading contains a narrative with two speaker states and an anchored response', async () => {
  const corpus = (await readFile(new URL('../examples/blessing-corpus-v1.jsonl', import.meta.url), 'utf8')).trim().split('\n').map(JSON.parse);
  const analysis = await analyze(corpus.filter(row => ['W020','W007','W079'].includes(row.id)));
  const {turns, observations} = collectEmotionTurns(analysis);
  assert.equal(turns.length, 1);
  const [turn] = turns;
  const item = analysis.items.find(row => row.id === 'W020');
  assert.equal(item.elements[turn.elementRef].path, 'story');
  assert.equal(turn.sourceId, 'W020');
  assert.deepEqual([turn.before.quote, turn.pivot.quote, turn.after.quote], ['还是有点舍不得','回头冲我挤了一下眼睛','我心里一下子松快了']);
  assert.deepEqual([turn.before.state, turn.after.state], ['reluctance','ease']);
  for (const span of [turn.before, turn.pivot, turn.after]) assert.equal(item.text.slice(span.start, span.end), span.quote);
  assert.ok(observations.some(row => row.sourceId === 'W079' && row.state === 'joy'));
});

test('new direct state pairs work without a corpus fingerprint or a chosen semantic operation', async () => {
  const analysis = await analyze(['我起初有点紧张。后来我渐渐平静下来。','我原本有些担心，后来才放下心来。']);
  assert.ok(analysis.items.every(item => item.selected === null));
  const {turns} = collectEmotionTurns(analysis);
  assert.equal(turns.length, 2);
  for (const turn of turns) {
    assert.equal(turn.elementRef, null);
    assert.equal(turn.pivot, null);
    assert.equal(turn.actor, '讲述者');
    assert.equal(turn.after.state, 'ease');
  }
});

test('a second state needs compatible speaker, factual scope and forward chronology', async () => {
  const analysis = await analyze([
    '我今天很开心。', '我一开始很紧张，后来她很开心。', '我一开始很紧张，后来我们很开心。',
    '我一开始很紧张。\n后来我终于放心了。', '小何说：“我起初很紧张，后来我放松了。”',
    '我没有说过：我一开始很紧张，后来我安心了。', '如果我起初很紧张，后来我终于放心了。',
    '起初我很紧张，希望后来我能开心。', '我起初并不紧张，后来我很开心。', '我一开始很紧张，后来我很开心吗？',
    '我很紧张，我也很开心。', '我今天很开心。昨天我一下子紧张了。', '我起初很开心，后来我特别高兴。'
  ]);
  assert.deepEqual(collectEmotionTurns(analysis).turns, []);
});

test('held, hypothetical or mismatched evidence cannot provide transitions by lexical fallback', async () => {
  const analysis = await analyze(['起初我很紧张，后来我终于放心了。']);
  const item = analysis.items[0];
  const span = {quote:'起初我很紧张',start:0,end:6,turn:1};
  item.held = [{evidence:[span],evidenceReview:{verdict:'uncertain'}}];
  assert.deepEqual(collectEmotionTurns(analysis).turns, []);
  item.held = [];
  item.elements.unshift({ref:1,details:{claims:{emotion:[{evidence:span,mode:'reported',actor:'讲述者'}]}}});
  assert.deepEqual(collectEmotionTurns(analysis).turns, []);
  const corrupted = {items:[{id:'s',text:'话说完了。',elements:[{ref:0,details:{claims:{emotion:[{mode:'asserted',actor:'讲述者',evidence:span}]}}}]}]};
  assert.deepEqual(collectEmotionTurns(corrupted), {turns:[],observations:[]});
});
