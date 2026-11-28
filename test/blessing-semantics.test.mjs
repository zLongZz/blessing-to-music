import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { analyzeBlessings, analyzeBlessing, digest, operators } from '../src/blessing-semantics.mjs';
import { semanticPhraseSpec } from '../src/blessing-music-bridge.mjs';
import { composeMusicV2, encodeMidiV2 } from '../src/music-function-v2.mjs';
const url = new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url);
const corpus = (await readFile(url,'utf8')).trim().split('\n').map(l=>JSON.parse(l));
const batch=await analyzeBlessings(corpus);
const get=id=>batch.items.find(i=>i.id===id);
const offline=text=>analyzeBlessing({id:'new',transcript:text});

test('all 90 project readings resolve to exact source spans and compile with V2',()=>{
  assert.equal(batch.items.length,90);
  const seen=new Set();
  for(const [i,item] of batch.items.entries()){
    assert.equal(item.source,'已保存的全文读解');
    assert.ok(item.process&&item.outcome&&item.takeaway);
    for(const f of [item.event,item.process,item.outcome,item.takeaway,item.music].filter(Boolean)){
      for(const e of f.evidence)assert.equal(corpus[i].transcript.slice(e.start,e.end),e.quote);
    }
    const piece=composeMusicV2(semanticPhraseSpec(item));
    assert.equal(encodeMidiV2(piece.midi).subarray(0,4).toString(),'MThd');
    seen.add(item.operation);
  }
  assert.deepEqual([...seen].sort(),Object.keys(operators).sort());
});
test('two unfinished conversations share a theme, stress opposite processes and change the intended track',()=>{
  const a=get('W062'),b=get('W072');
  assert.equal(a.theme,b.theme);assert.notEqual(a.process.text,b.process.text);
  assert.equal(a.outcome.text,b.outcome.text);
  function late(item){
    const {midi}=composeMusicV2(semanticPhraseSpec(item));
    return midi.tracks.map(t=>t.notes.filter(n=>n.ticks>=8*midi.header.ppq&&n.ticks<12*midi.header.ppq)
      .map(n=>[n.midi,n.ticks,n.durationTicks]));
  }
  const [leadA,otherA]=late(a),[leadB,otherB]=late(b);
  assert.ok(leadA.length);assert.deepEqual(leadA,otherB);
  assert.equal(otherA.length,0);assert.equal(leadB.length,0);
});
test('public naming, short thanks and shared endorsement retain distinct participants',()=>{
  assert.equal(get('W016').claims.intent[0].target,'嫂子');
  assert.equal(get('W027').event,null);
  assert.deepEqual(get('W027').claims.intent.map(c=>c.target),['被称作哥的人','新人两位']);
  const answer=get('W079').claims.dialogue[0];
  assert.equal(answer.kind,'共同认领');assert.ok(answer.replyTo.end<answer.evidence.start);
  assert.equal(get('W043').claims.dialogue[0].kind,'邀约共同发言');
});
test('modes separate past, reported sources, wishes and unexecuted plans',()=>{
  assert.equal(get('W062').claims.story[1].mode,'reported');
  assert.equal(get('W094').claims.story[0].time,'past');
  assert.equal(get('W094').claims.intent[1].mode,'wish');
  assert.equal(get('W036').claims.story[0].mode,'hypothetical');
  assert.equal(get('W036').claims.story[1].mode,'asserted');
  assert.equal(get('W020').claims.emotion[1].cause.quote,'回头冲我挤了一下眼睛');
});
test('group comparison of the same 30 original IDs survives reversing the draw',async()=>{
  const draw=corpus.filter((_,i)=>i%3===1);
  const a=await analyzeBlessings(draw),b=await analyzeBlessings([...draw].reverse());
  assert.deepEqual(a.groups,b.groups);assert.deepEqual(a.globalCandidates,b.globalCandidates);
  assert.equal(a.groups.reduce((n,g)=>n+g.count,0),30);
});
test('offline distinguishes conditional, negated, quoted and unrelated uses',()=>{
  assert.equal(offline('她怕我没说完，自己在外面等。').operation,'withdraw');
  assert.equal(offline('她怕我没说完，可她没有走开。').operation,null);
  assert.equal(offline('如果她怕我没说完，她就会走开。').operation,null);
  assert.equal(offline('他读出卡片上印的字：“改天挨着坐”。').operation,null);
  assert.equal(offline('祝你们百年好合！').operation,'sustain');
  assert.equal(offline('我们后来聊到蔷薇。').music,null);
});
test('exact fingerprint matches even under new IDs, while revised words invoke supplied reader',async()=>{
  let calls=0;
  const transcript='🌸愿你们常来。';
  const reader=async req=>{
    calls++;assert.equal(req.transcript,transcript);
    return {theme:'常来常往',operation:'invite',event:null,process:null,outcome:null,
      takeaway:{text:'盼常来相见',evidence:['愿你们常来']},claims:[]};
  };
  const b=await analyzeBlessings([{...corpus[0],id:'old-renamed'},{id:corpus[0].id,transcript}],{reader});
  assert.equal(calls,1);assert.equal(b.items[0].source,'已保存的全文读解');
  assert.equal(b.items[1].takeaway.evidence[0].start,2);
  assert.equal(b.items[1].source,'本次调用的全文读解器');
});
test('unsupported quotes, repeated unlocated quotes and contradictory fingerprints are rejected',()=>{
  const row={id:'x',transcript:'谢谢。谢谢。'};
  const reading={sha256:digest(row.transcript),theme:null,operation:null,claims:[],
    takeaway:{text:'道谢',evidence:['谢谢']}};
  assert.throws(()=>analyzeBlessing(row,{reading}),/重复引文/);
  for(const [quote,start] of [['祝你幸福',0],['谢谢',2]]){
    assert.throws(()=>analyzeBlessing(row,{reading:{...reading,takeaway:{text:'道谢',evidence:[{quote,start}]}}}),/引文不匹配/);
  }
  assert.throws(()=>analyzeBlessing(row,{reading:{...reading,sha256:'stale'}}),/指纹/);
});
test('CLI default uses the bundled corpus readings',()=>{
  const run=spawnSync(process.execPath,['src/blessing-semantics-cli.mjs','--input',fileURLToPath(url)],{encoding:'utf8',maxBuffer:12_000_000});
  assert.equal(run.status,0,run.stderr);
  assert.equal(JSON.parse(run.stdout).items[0].source,'已保存的全文读解');
});

test('optional model adapter works on an unseen paraphrase through the normal API with a simulated transport',async()=>{
  const {createReader}=await import('../src/blessing-model-reader.mjs');
  const transcript='我接家里电话时，她借口去买报纸，等我洗了脸才进屋。谢谢你留给我的这几分钟。';
  const reader=createReader({url:'http://localhost:8123/v1/chat/completions',model:'test-model',request:async(_,options)=>{
    const message=JSON.parse(options.body).messages.at(-1);
    assert.deepEqual(JSON.parse(message.content),{transcript});
    const reading={theme:'被认真对待',operation:'withdraw',claims:[],event:null,
      takeaway:{text:'朋友给自己留出通话的空间',evidence:['谢谢你留给我的这几分钟']},
      operationEvidence:['她借口去买报纸','等我洗了脸才进屋']};
    return Response.json({choices:[{message:{content:JSON.stringify(reading)}}]});
  }});
  const {items}=await analyzeBlessings([{id:'paraphrase',transcript}],{reader});
  assert.equal(items[0].operation,'withdraw');assert.equal(items[0].music.evidence.length,2);
});
