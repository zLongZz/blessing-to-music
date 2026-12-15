import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {composeFromTexts,composeFromAnalysis} from '../research/text-to-music.mjs';
import {sourceStages} from '../research/research-form.mjs';
const corpus=(await readFile(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8')).trim().split('\n').map(JSON.parse);
const arrangement={research:{duration:{seconds:60}}};
const run=id=>composeFromTexts([corpus.find(x=>x.id===id)],{profile:'wedding',scene:'婚礼',purpose:'祝福',arrangement});
test('archived acted dialogue stays in the story, but a new offer is retained',async()=>{
  const story=await run('W033'),live=await run('W013');
  assert.deepEqual(story.plan.sections.map(s=>s.operation),['reveal']);
  assert.ok(live.plan.sections.some(s=>s.operation==='invite'));
  for(const r of [story,live])assert.deepEqual(composeFromAnalysis(r.analysis,arrangement).piece.midi.toArray(),r.piece.midi.toArray());
});
test('a closing wish can span two exact consecutive archive excerpts only',async()=>{
  const z=await run('W064');
  assert.deepEqual(z.plan.sections.map(s=>s.operation),['echo','sustain']);
  assert.equal(z.plan.sections[1].lyricMaterial[0].quotes[0].quote,'阿姨祝你们俩顺顺当当，往后家里常有笑声');
  assert.deepEqual(composeFromAnalysis(z.analysis,arrangement).piece.midi.toArray(),z.piece.midi.toArray());
  const item=structuredClone(z.analysis.items[0]);
  const e=item.elements.find(e=>e.blessingRole==='wish');
  e.scoreEvidence[0].end--;
  assert.deepEqual(sourceStages(item,[]).map(([x])=>x.element.operation),['echo']);
});
