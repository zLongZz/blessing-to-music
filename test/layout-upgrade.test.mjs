import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {composeFromTexts, composeFromAnalysis} from '../research/text-to-music.mjs';
import {semanticLayout} from '../research/research-form.mjs';

const corpus = readFileSync(new URL('../examples/blessing-corpus-v1.jsonl', import.meta.url),'utf8')
  .trim().split('\n').map(JSON.parse);
const rows = ids => ids.map(id=>corpus.find(row=>row.id===id));
const run = (ids,research={},focus=[],options={}) => composeFromTexts(rows(ids),{
  profile:'wedding',scene:'婚礼',purpose:{name:'祝福',focus},selection:{mode:'all'},
  arrangement:{...options,research:{duration:{seconds:60},...research}}
});
const ids = ['W062','W001','W094'];
const bytes = result=>result.piece.midi.toArray();
const setup = result=>result.plan.research.decisions.form;

test('single section selects the strongest explicit focus even after a generic blessing',async()=>{
  const ranked = [1,2,4,3].map(rank=>[{element:{purpose:{rank}}}]);
  assert.equal(semanticLayout(1,ranked,1,true)[0].group,ranked[2]);
  const z=await run(['W062'],{form:'single'},['感谢']);
  assert.equal(z.plan.sections[0].operation,'acknowledge');
  assert.equal(setup(z).focus[0].status,'assigned');
  assert.ok(z.plan.sections[0].lyricMaterial.some(e=>e.ref===z.analysis.items[0].selected &&
    e.quotes.some(q=>q.quote==='谢谢你呀')));
});

test('best-effort protection reports a missed single source, mandatory admission repairs it',async()=>{
  const soft=await run(ids,{form:'single',protectTurns:true,protectedSourceIds:['W094']});
  assert.equal(setup(soft).sourceConstraints.protected[0].status,'deferred');
  assert.equal(soft.plan.research.status,'composed');
  const hard=await run(ids,{form:'single',requiredSourceIds:['W094']},['感谢','未出现的优先词组']);
  assert.deepEqual(setup(hard).focus.map(x=>x.status),['deferred','unmatched']);
  assert.deepEqual(hard.plan.sections[0].sourceIds,['W094']);
  assert.deepEqual(setup(hard).sourceConstraints.required,[{id:'W094',status:'complete',needed:1,kept:1}]);
});

test('requiring a complete source cannot override a strict form, tempo, explicit exclusion, or missing evidence',async()=>{
  for (const [research,options,expected] of [
    [{form:'paired'}, {},'deferred'],
    [{duration:{seconds:3.5}},{bpm:96},'deferred'],
    [{},{excludedSourceIds:['W062']},'excluded'],
    [{requiredSourceIds:['missing']},{},'unknown']
  ]) {
    const z=await run(ids,{requiredSourceIds:['W062'],...research},[],options);
    assert.equal(z.plan.research.status,'infeasible');
    assert.equal(z.piece,null);
    assert.equal(setup(z).sourceConstraints.required[0].status,expected);
  }
  const z=await composeFromTexts([{id:'N',text:'编号七。装订完毕。'}],
    {arrangement:{research:{requiredSourceIds:['N']}}});
  assert.equal(z.piece,null);
  assert.equal(setup(z).sourceConstraints.required[0].status,'unscored');
});

test('mandatory sources may share a slot and a fixed duration may change tempo only inside its bounds',async()=>{
  const shared=await composeFromTexts([{id:'A',text:'愿你平安。'},{id:'B',text:'愿你平安。'}],
    {arrangement:{research:{form:'single',requiredSourceIds:['A','B']}}});
  assert.deepEqual(shared.plan.sections[0].sourceIds,['A','B']);
  const z=await run(ids,{duration:{seconds:6},tempo:{min:90,max:150},requiredSourceIds:['W062'],protectTurns:true,
    candidates:[{id:'locked',title:'固定',meter:'4/4',theme:'1 3 5 3',answer:'3 2',cadence:'2 1'}]});
  assert.equal(z.plan.research.candidateId,'locked');
  assert.ok(Math.abs(z.piece.duration-6)<1e-8);
  assert.deepEqual(z.plan.sections.map(s=>s.operation),['withdraw','acknowledge','sustain']);
  assert.ok(z.piece.midi.header.tempos.every(t=>t.bpm>=90&&t.bpm<=150));
});

test('stable order preserves multi-stage source order across permutations, including short arrangements',async()=>{
  const source=ids.concat(['W083','W027','W020','W012','W013','W028','W091','W067','W019']);
  for (const seconds of [15,120]) {
    const request={duration:{seconds},sourceOrder:'stable',protectTurns:true,requiredSourceIds:['W062']};
    const z=await run(source,request), rev=await run([...source].reverse(),request);
    assert.deepEqual(bytes(z),bytes(rev));
    assert.deepEqual(z.plan.sections.map(s=>s.sourceIds),rev.plan.sections.map(s=>s.sourceIds));
    const story=z.plan.sections.filter(s=>s.sourceIds.includes('W062'));
    assert.deepEqual(story.map(s=>s.operation),['withdraw','acknowledge','sustain']);
    if(seconds===15) {
      const missing=z.plan.research.materialDecisions.filter(row=>row.selection==='deferred');
      assert.ok(missing.length);
      for (const row of missing) {
        const reduced=await run(source.filter(id=>id!==row.sourceId),request);
        assert.deepEqual(bytes(z),bytes(reduced));
      }
    }
  }
});

test('capacity hints are read-only and stay tied to the requested candidate and form',async()=>{
  const z=await run(ids,{duration:{seconds:6}});
  for(const form of ['auto','single']) {
    const request={form,duration:{seconds:6}};
    const probe=capacityHints=>composeFromAnalysis(z.analysis,{research:{...request,capacityHints}});
    const before=probe(false),after=probe(true),hint=setup(after).capacityHints;
    assert.deepEqual(bytes(before),bytes(after));
    assert.equal(hint.candidateId,after.plan.research.candidateId);
    assert.equal(hint.firstAllOnGrid,form==='auto'?60:null);
    assert.ok(Math.abs(after.piece.duration-6)<1e-8);
  }
  await assert.rejects(run(ids,{requiredSourceIds:['W062','W062']}),/requiredSourceIds/);
  await assert.rejects(run(ids,{sourceOrder:'random'}),/sourceOrder/);
  await assert.rejects(run(ids,{expression:'expressiv'}),/expression/);
});
