import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTurnPerformance } from '../src/arrangement-performance.mjs';
import { composeMusicV2, encodeMidiV2 } from '../src/music-function-v2.mjs';
import { semanticPhraseSpec } from '../src/blessing-music-bridge.mjs';
import { analyzeTexts, weddingContext } from '../src/contextual-semantics.mjs';
import { collectEmotionTurns } from '../src/arrangement-evidence.mjs';
import { readFile } from 'node:fs/promises';

const turn = {
  id: 'sample/turn1', sourceId: 'sample',
  before: {quote: '我原来很紧张', state: 'tension'},
  pivot: {quote: '她朝我点点头'},
  after: {quote: '我才放心了', state: 'ease'}
};

function fixedScore() {
  return {title: '已有主题', key: 60, mode: 'major', tracks: {horn: [60,90,60,10], violin: [40,90,68,10]},
    form: [['前句', 2,'6/8',4],['答句',2,'6/8',4],['再现',2,'6/8',4]],
    phrases: {theme: '1 2 3 4 3 1', reply: '2 1:2'},
    entries: [
      ...[0,1,2].map(section => ({section,track:'horn',phrase:'theme'})),
      {section:2,track:'violin',phrase:'reply', at:3}
    ]};
}

function events(spec) {
  return composeMusicV2(spec).midi.tracks.flatMap(t => t.notes.map(n => ({
    track: t.name, pitch: n.midi, at: n.ticks, duration: n.durationTicks, velocity: Math.round(n.velocity*127)
  })));
}

const bytes = spec => encodeMidiV2(composeMusicV2(spec).midi);
for (const [gesture, changedField] of [['articulation','duration'], ['dynamics','velocity']]) {
  test(gesture + ' changes only one parameter inside a window of a shared 6/8 melody', () => {
    const spec = fixedScore(), snapshot = structuredClone(spec);
    const {spec: adjusted, cue} = applyTurnPerformance(spec,1,turn,{gesture,track:'horn',window:[1,5]});
    assert.deepEqual(spec, snapshot);
    assert.equal(cue.applied,true);
    assert.equal(cue.startBeat,1);
    assert.ok(cue.endBeat<=5);
    assert.equal(cue.absoluteStartBeat,7);
    assert.equal(cue.pivotBeat,3);
    const old=events(spec), current=events(adjusted);
    assert.equal(current.length,old.length);
    const changed=[];
    for(let i=0;i<old.length;i++){
      if (old[i][changedField] !== current[i][changedField]) changed.push(i);
      else assert.deepEqual(current[i],old[i]);
      assert.deepEqual({...current[i],[changedField]:0},{...old[i],[changedField]:0});
    }
    assert.deepEqual(changed.map(i=>[old[i].track,old[i].at]),[7,8,9,10].map(b=>['horn',480*b]));
    assert.deepEqual(bytes(adjusted),bytes(JSON.parse(JSON.stringify(adjusted))));
  });
}

test('a reply only adds a quiet echo on the named free track, and a second request cannot stack it', () => {
  const spec=fixedScore();
  const options={gesture:'entry',track:'violin',melodyTrack:'horn'};
  const {spec:adjusted,cue}=applyTurnPerformance(spec,1,turn,options);
  assert.equal(cue.applied,true);
  assert.equal(cue.startBeat,3);
  const previous=events(spec), added=events(adjusted).filter(e=>e.track==='violin'&&e.at===9*480);
  assert.equal(added.length,1);
  assert.deepEqual(events(adjusted).filter(e=>!(e.track==='violin'&&e.at===9*480)),previous);
  assert.equal(added[0].pitch, previous.find(e=>e.track==='horn'&&e.at===8*480).pitch);
  assert.equal(applyTurnPerformance(adjusted,1,turn,options).cue.applied,false);
  assert.equal(applyTurnPerformance(spec,1,{...turn,pivot:null},options).cue.applied,false);
});

test('fixed interactions, protected parts, incomplete evidence and unsupported states preserve the score',()=>{
  const spec=semanticPhraseSpec({id:'T',music:{operation:'resume'}});
  for (const [t,options] of [
    [turn,{gesture:'entry'}], [turn,{protectedTracks:['lead']}], [{...turn,after:null},{}],
    [{...turn,after:{quote:'我很平常',state:'neutral'}},{}]
  ]) {
    const result=applyTurnPerformance(spec,0,t,options);
    assert.equal(result.cue.status,'skipped');
    assert.equal(result.spec,spec);
    assert.deepEqual(bytes(result.spec),bytes(spec));
  }
  const relief=applyTurnPerformance(spec,0,turn);
  const lift=applyTurnPerformance(spec,0,{...turn,after:{quote:'我真开心',state:'joy'}});
  assert.equal(relief.cue.gesture,'articulation');
  assert.equal(lift.cue.gesture,'dynamics');
  for(const result of [relief,lift]) {
    assert.deepEqual(events(result.spec).filter(n=>n.track==='companion'),events(spec).filter(n=>n.track==='companion'));
  }
});

test('a note that already releases beyond the window is left untouched',()=>{
  const spec=fixedScore();
  spec.phrases.theme='1:6';
  assert.equal(applyTurnPerformance(spec,1,turn,{track:'horn',window:[0,2]}).spec,spec);
});

test('automatic entries use an interpersonal cue and a safe gap, otherwise keep the melodic treatment', () => {
  const spec=fixedScore();
  const roles={melodyTrack:'horn',replyTrack:'violin'};
  assert.equal(applyTurnPerformance(spec,1,turn,roles).cue.gesture,'entry');
  for (const [evidence, options] of [
    [{...turn,pivot:{quote:'太阳落山了'}},roles], [{...turn,pivot:{quote:'她没有朝我点头'}},roles], [{...turn,pivot:null},roles],
    [turn,{...roles,protectedTracks:['violin']}], [turn,{...roles,operation:'withdraw'}]
  ]) {
    const {cue}=applyTurnPerformance(spec,1,evidence,options);
    assert.ok(cue.applied);
    assert.equal(cue.gesture,'articulation');
    assert.equal(cue.track,'horn');
  }
  assert.equal(applyTurnPerformance(spec,2,turn,roles).cue.gesture,'articulation');
});

test('W020 retains its actual handed-over notes when automatically expressing the shift to ease',async()=>{
  const corpus=await readFile(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8');
  const row=corpus.trim().split('\n').map(JSON.parse).find(x=>x.id==='W020');
  const analysis=await analyzeTexts([row],weddingContext({mode:'all'}));
  const [source]=collectEmotionTurns(analysis).turns;
  assert.equal(source.pivot.quote,'回头冲我挤了一下眼睛');
  const spec=semanticPhraseSpec({id:source.sourceId,music:{operation:'resume'}});
  const {spec:adjusted,cue}=applyTurnPerformance(spec,0,source);
  assert.equal(cue.gesture,'articulation');
  assert.equal(cue.applied,true);
  assert.deepEqual(events(adjusted).filter(n=>n.track==='companion'),events(spec).filter(n=>n.track==='companion'));
});

test('a louder duplicate attack must not shorten the original foreground note',()=>{
  const spec=fixedScore();
  spec.entries=[{section:1,track:'horn',phrase:'held',at:1,velocity:.72},
    {section:1,track:'horn',phrase:'short',at:1,velocity:.70}];
  spec.phrases={held:'1:4',short:'1'};
  const joy={...turn,after:{quote:'我真高兴',state:'joy'}};
  const {spec:result,cue}=applyTurnPerformance(spec,1,joy,{gesture:'dynamics',track:'horn',window:[.5,3]});
  assert.equal(cue.applied,false);
  assert.equal(result,spec);
});
