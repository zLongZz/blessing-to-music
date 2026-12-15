import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {composeFromTexts,composeFromAnalysis,arrangeMusic} from '../research/text-to-music.mjs';
const brief={targetSeconds:60};
const config={task:'blessing',scene:'毕业',purpose:'祝福',arrangement:brief};
const quote='明年樱花开时一起回学校吧——辅导员是这么提议的。';
const direct='愿你们一路平安。';
test('stored analyses inherit the research gate even with a non-empty plain brief',async()=>{
  for(const text of [quote,direct]) {
    const run=await composeFromTexts([text],config);
    assert.equal(!!run.piece,text===direct);
    for(const opt of [{},brief,{targetSeconds:60,research:{}},{emotionSelection:false}]) {
      const replay=composeFromAnalysis(JSON.parse(JSON.stringify(run.analysis)),opt);
      assert.deepEqual(replay.piece?.midi.toArray(),run.piece?.midi.toArray());
      assert.equal(!!arrangeMusic(run.analysis,opt).spec,!!run.piece);
      assert.equal(replay.plan.research.input,'saved-analysis');
    }
    assert.throws(()=>composeFromAnalysis(run.analysis,{tracks:[]}),/科研编排/);
    assert.throws(()=>composeFromAnalysis(run.analysis,{research:false}),/research/);
  }
});
test('edited sources, scores, offsets and verdicts cannot silently change a saved reading',async()=>{
  const {analysis}=await composeFromTexts([direct],config);
  for (const edit of [
    i=>i.text+='不是我说的。',i=>i.elements[0].scoreEvidence=[],i=>delete i.elements[0].scoreEvidence,
    i=>i.elements[0].scoreEvidence[0].start++,i=>i.elements[0].scoreEvidence[0].turn++,
    i=>i.elements[0].ref++,i=>i.selected=99,i=>i.blessingIntent.evidence[0].ref++,
    i=>i.blessingIntent.status='unconfirmed',i=>i.blessingIntent.evidence=[],
    i=>{delete i.sourceDigest;i.text='原句已改。';}
  ]) {
    const saved=JSON.parse(JSON.stringify(analysis));
    edit(saved.items[0]);
    assert.throws(()=>composeFromAnalysis(saved,brief),/重新分析/);
    assert.throws(()=>arrangeMusic(saved,brief),/重新分析/);
  }
});
test('CLI round-trip records the effective gate and preserves reader choices',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'btm-replay-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=name=>join(dir,name);
  const cli=fileURLToPath(new URL('../btm.mjs',import.meta.url));
  await writeFile(path('in.jsonl'),JSON.stringify({text:quote})+'\n');
  await writeFile(path('cfg.json'),JSON.stringify(config));
  function execute(source,file,name) {
    execFileSync(process.execPath,[cli,source,path(file),'--config',path('cfg.json'),'--out',path(name)],{stdio:'pipe'});
  }
  execute('--input','in.jsonl','a');
  execute('--analysis','a/analysis.json','b');
  const json=async name=>JSON.parse(await readFile(path(name),'utf8'));
  for(const name of ['a','b']){
    assert.deepEqual((await json(name+'/arrangement-config.json')).arrangement,{...brief,research:{}});
    assert.equal((await json(name+'/series.json')).rounds[0].seconds,0);
  }
  const saved=(await composeFromTexts([direct],config)).analysis;
  Object.assign(saved.items[0],{selected:null,selectionSource:'全文语境读解'});
  await writeFile(path('held.json'),JSON.stringify(saved));
  execute('--analysis','held.json','held');
  assert.deepEqual(await json('held/analysis.json'),saved);
  assert.equal((await json('held/series.json')).rounds[0].seconds,0);
});

test('a saved blessing cannot borrow another speaker’s words or emotional turn',async()=>{
  for(const t of ['甲：谢谢你。乙：常联系。','甲：谢谢你 乙：常联系。',
                  '【甲】：谢谢你。【乙】：常联系。','[甲]：谢谢你。[乙]：常联系。','1：谢谢你。2：常联系。']) {
    const z=await composeFromTexts([t],config);
    assert.equal(z.piece,null,t);
  }
  for(const sep of ['','\n']) {
    const z=await composeFromTexts(['甲：我很紧张。现在我很安心。'+sep+'乙：祝你平安。'],config);
    assert.deepEqual(z.plan.sections.map(s=>s.operation),['sustain']);
    assert.equal(z.plan.research.emotionTurns.length,0);
    assert.equal(z.plan.research.cues.length,0);
  }
  const v=await composeFromTexts(['甲：谢谢你替我交作业。乙：谢谢你送我礼物。祝你平安。']);
  const a=v.analysis;
  assert(!JSON.stringify(a.purpose).includes('替我交作业'));
  assert(!JSON.stringify(v.plan.sections).includes('替我交作业'));
  const g=a.items[0].elements.find(e=>e.blessingRole==='gratitude');
  g.scoreEvidence=g.evidence;
  assert.throws(()=>composeFromAnalysis(a,brief),/重新分析/);
});
test('retired language, unsupported reviews and incompatible task options cannot bypass eligibility',async()=>{
  assert.ok((await composeFromTexts(['祝你们俩好！'],config)).piece);
  await assert.rejects(()=>composeFromTexts(['谢谢你。'],{...config,arrangement:{maxGroups:1}}),/科研编排/);
  const {analysis}=await composeFromTexts([direct],config);
  const item=analysis.items[0];
  delete item.sourceDigest; // simulate pre-digest, previously authorized material
  item.text+='刚才那句祝愿我收回。';
  assert.throws(()=>composeFromAnalysis(analysis,brief),/重新分析/);
  item.text=direct;
  item.elements[0].evidenceReview={verdict:'unsupported'};
  assert.throws(()=>composeFromAnalysis(analysis,brief),/重新分析/);
});
