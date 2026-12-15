import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {composeFromAnalysis,composeFromTexts} from '../research/text-to-music.mjs';
import {applyMusicGestures} from '../research/expressive-gestures.mjs';
import {makeResearchScores} from '../research/research-score.mjs';
import {composeMusicV2,encodeMidiV2} from '../research/music-function-v2.mjs';

const W062 = readFileSync(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8')
  .trim().split('\n').map(JSON.parse).find(x=>x.id==='W062');
const thanks='我记得那天看海。谢谢你帮我搬琴。愿你一路平安。';
const invitation='我还记得我们一起熬夜改稿。以后各自忙起来，也记得给我打电话。明年我们一起回来吧。';
const candidate={id:'check',title:'Probe',meter:'4/4',theme:'1:.5 3:.5 5 6 3',answer:'5 3 2 3',cadence:'5 2 1:2'};
const brief=(opts={},protect=[])=>({emotionPerformance:false,performance:{protectedTracks:protect},
  research:{duration:{seconds:60},instrumentCount:2,candidates:[candidate],...opts}});
const run=(text,b)=>composeFromTexts([text],{selection:{mode:'all'},profile:text===W062?'wedding':'general',
  scene:text===W062?'婚礼':'毕业',purpose:'祝福',arrangement:b});
const midi=z=>encodeMidiV2(z.piece.midi);
const trace=z=>z.plan.research.decisions.musicGestures;
const notes=(piece,inside)=>{
  const {tracks,header:{ppq}}=piece.midi;
  return tracks.map(t=>t.notes.filter(n=>inside(t.name,n.ticks/ppq)).map(n=>
    [n.ticks,n.midi,n.durationTicks,Math.floor(n.velocity*127),n.articulation]));
};
function local(a,b) {
  const edits=trace(b).filter(r=>r.applied);
  const includes=(r,t,b)=>r.track===t&&r.startBeat<=b&&b<r.endBeat;
  const outside=(t,b)=>!edits.some(r=>includes(r,t,b));
  assert.deepEqual(a.plan.sections,b.plan.sections);
  assert.deepEqual(a.spec.form,b.spec.form);
  assert.equal(a.piece.duration,b.piece.duration);
  for (const phrase of ['theme','answer','cadence']) assert.equal(a.spec.phrases[phrase],b.spec.phrases[phrase]);
  for (const [p,q] of [[a.piece,b.piece],[a,b].map(z=>composeMusicV2(z.notation,{notated:true}))]){
    assert.deepEqual(notes(p,outside),notes(q,outside));
    for (const row of edits) {
      assert.ok(row.bar>=1 && row.reason && row.evidence.length);
      for(const {sourceId,quote} of row.evidence) {
        const text=b.analysis.items.find(x=>x.id===sourceId).text;
        assert.equal(text.slice(quote.start,quote.end),quote.quote);
      }
      const window=(t,b)=>includes(row,t,b);
      assert.notDeepEqual(notes(p,window),notes(q,window));
    }
  }
  const xml=z=>makeResearchScores(z.notation,z.plan.research.parts,z.piece).full;
  if (edits.length) assert.notEqual(xml(a),xml(b));
}
test('expressive orchestration is opt-in and leaves the input analysis reusable',async()=>{
  const plain=await run(thanks,brief()), held=structuredClone(plain.analysis);
  assert.equal(trace(plain),undefined);
  const b=brief({expression:'expressive'});
  const edited=composeFromAnalysis(plain.analysis,b);
  assert.deepEqual(plain.analysis,held);
  assert.deepEqual(midi(plain),midi(composeFromAnalysis(plain.analysis,brief())));
  assert.deepEqual(midi(edited),midi(await run(thanks,b)));
  assert.ok(trace(edited).some(r=>r.gesture==='gratitude-answer'));
  local(plain,edited);
});
test('privacy, thanks, resumption, invitations and wishes stay within the declared instrument and bar',async()=>{
  const seen=new Set();
  for(const text of [W062,thanks,invitation])for(const instrumentCount of [1,2,4]){
    const plain=await run(text,brief({instrumentCount}));
    const edited=await run(text,brief({instrumentCount,expression:'expressive'}));
    local(plain,edited);
    for(const row of trace(edited))if(row.applied)seen.add(row.gesture);
  }
  for(const g of ['leave-space','gratitude-answer','gratitude-restate','resume-tail','open-answer','wish-hold','wish-solo'])
    assert.ok(seen.has(g),g);
});
test('an invitation leaves room after its answer; a handover with the same slots does not',async()=>{
  const z=await run(invitation,brief()), analysis=structuredClone(z.analysis);
  const e=analysis.items[0].elements.find(x=>x.blessingRole==='invitation');
  e.operation='exchange'; // Fixed role, evidence, phrase, duration and meter.
  const flat=brief({form:'sections'}), on=brief({form:'sections',expression:'expressive'});
  assert.deepEqual(midi(composeFromAnalysis(z.analysis,flat)),midi(composeFromAnalysis(analysis,flat)));
  const a=composeFromAnalysis(z.analysis,on),b=composeFromAnalysis(analysis,on);
  assert.notDeepEqual(midi(a),midi(b));
  assert.ok(trace(a).some(r=>r.gesture==='open-answer'));
  assert.ok(!trace(b).some(r=>r.gesture==='open-answer'));
});
test('same addressee stays stable, group and inclusive wishes use different answers without changing the lead',async()=>{
  const phrases=['愿你一路平安。','祝你一路平安。','愿你们一路平安。','愿我们一路平安。'];
  const results=await Promise.all(phrases.map(t=>run(t,brief({expression:'expressive'}))));
  assert.deepEqual(midi(results[0]),midi(results[1]));
  assert.deepEqual(results.map(z=>trace(z)[0].gesture),['wish-hold','wish-hold','wish-plural','wish-shared']);
  assert.equal(new Set(results.map(z=>midi(z).toString('hex'))).size,3);
  for(const z of results) assert.deepEqual(notes(z.piece,t=>t==='piano'),notes(results[0].piece,t=>t==='piano'));
});
test('track locks, unverifiable evidence and unavailable instrumentation leave original music intact',async()=>{
  for(const instrumentCount of [1,2]){
    const a=await run(thanks,brief({instrumentCount})),b=brief({instrumentCount,expression:'expressive'},['piano','cello']);
    const frozen=composeFromAnalysis(a.analysis,b);
    assert.deepEqual(midi(a),midi(frozen));
    assert.ok(trace(frozen).every(r=>!r.applied&&r.reason));
    const changed=structuredClone(a.analysis);changed.items[0].text='无关内容';
    const blocked=applyMusicGestures(a.notation,a.plan.sections,a.plan.research.parts,brief({expression:'expressive'}),changed);
    assert.deepEqual(a.notation,blocked.spec);
    assert.ok(blocked.trace.every(r=>!r.applied&&r.reason));
  }
  const b=brief({expression:'expressive',parts:[{id:'piano',instrument:'piano'},
    {id:'cello',instrument:'cello',role:'bass'}]});
  assert.ok(trace(await run(thanks,b)).every(r=>!r.applied&&r.reason));
});
test('cadence outside the response range skips the edit and preserves the original MusicXML',async()=>{
  const research={candidates:[{...candidate,theme:'1 2 3',answer:'1 2 3',cadence:'5 5 5'}],
    parts:[{id:'piano',instrument:'piano'},{id:'cello',instrument:'cello',range:[50,54]}]};
  const z=await run('愿你一路平安。',brief(research));
  const r=await run('愿你一路平安。',brief({...research,expression:'expressive'}));
  assert.match(trace(r)[0].reason,/音域/);
  assert.deepEqual(midi(z),midi(r));
  assert.deepEqual(makeResearchScores(z.notation,z.plan.research.parts,z.piece).full,
    makeResearchScores(r.notation,r.plan.research.parts,r.piece).full);
});

test('stable sampling preserves outside takes despite a prior deletion without disabling take variation',async()=>{
  const {renderMusicV2}=await import('../research/music-function-v2.mjs');
  const probe=notes=>composeMusicV2({title:'Takes',key:62,mode:'major',tailSeconds:.4,
    form:[['call',1,'4/4',2],['return',1,'4/4',2]],
    tracks:{cello:[42,89,73,20]},phrases:{note:'1:.25'},
    entries:notes.map(i=>({section:i<4?0:1,track:'cello',phrase:'note',at:i%4,
      velocity:.57,articulation:'short',gate:.83}))});
  const source=probe([0,1,2,3,4,5,6,7]), edit=probe([0,2,3,4,5,6,7]);
  const takes=r=>r.instruments[0].events.filter(e=>e.time>=1).map(e=>[e.time,e.file]);
  const plain=await renderMusicV2(source),changed=await renderMusicV2(edit);
  assert.notDeepEqual(takes(plain),takes(changed));
  assert.equal(plain.stableSamples,undefined);
  assert.deepEqual((await renderMusicV2(source,{stableSamples:false})).wavBytes,plain.wavBytes);
  const start=await renderMusicV2(source,{stableSamples:true});
  const after=await renderMusicV2(edit,{stableSamples:true});
  assert.equal(start.stableSamples,true);
  assert.deepEqual(takes(start),takes(after));
  assert.ok(new Set(takes(start).map(([,file])=>file)).size>1);
  assert.deepEqual(start.midiBytes,plain.midiBytes);
  assert.deepEqual(after.midiBytes,changed.midiBytes);
  assert.notDeepEqual(start.wavBytes,after.wavBytes);
  await assert.rejects(renderMusicV2(source,{stableSamples:'true'}),/stableSamples/);
  await assert.rejects(renderMusicV2(source,{stableSamples:true,soundfontPath:'example.sf2'}),/stableSamples/);
});
