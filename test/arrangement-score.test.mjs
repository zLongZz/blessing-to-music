import assert from 'node:assert/strict';
import test from 'node:test';
import { arrangeExistingScore } from '../src/arrangement-score.mjs';
import { composeMusicV2, encodeMidiV2 } from '../src/music-function-v2.mjs';

function score() {
  return {
    title:'三章试谱', key:62, mode:'major', tailSeconds:1,
    form:[['开场', 2, '3/4', 4], ['回望', 4, '6/8', 12, 'slow'], ['尾声', 2, '4/4', 6, 'rush']],
    tracks:{violin:[40,95,45,22], cello:[42,90,78,28]},
    phrases:{motif:'1 3 2', reply:'5 5 4'},
    entries:[0,1,2].flatMap(section => {
      const bars = section === 1 ? 4 : 2;
      const width = section === 2 ? 4 : 3;
      return Array.from({length:bars}, (_,bar) => ({section, track:'violin', phrase:'motif', at:width*bar, velocity:.64}));
    }).concat([{section:1, track:'cello', phrase:'reply', at:9}])
  };
}

const analysis = {items:['A','B','plain'].map(id => ({id, text:'我原先紧张。现在我安心了。', elements:[]}))};
const evidence = {observations:[], turns:['A','B'].map(id => ({id:id+'-turn',sourceId:id,elementRef:null,actor:'讲述者',
  before:{quote:'我原先紧张', start:0,end:5,turn:1,state:'tension'},pivot:null,
  after:{quote:'现在我安心了', start:6,end:12,turn:1,state:'ease'}}))};
const midi = spec => encodeMidiV2(composeMusicV2(spec).midi);

test('existing score with no open positions preserves original events and lists unused evidence', () => {
  const original = score();
  const {plan,spec} = arrangeExistingScore(analysis,{baseSpec:original},evidence);
  assert.deepEqual(spec, original);
  assert.deepEqual(midi(spec), midi(original));
  assert.deepEqual(plan.unscored,['A','B','plain']);
  assert.ok(plan.arrangement.decisions.every(d => d.selection === 'deferred'));
  assert.deepEqual(plan.arrangement.cues,[]);
});

test('bound positions reserve their sources before free positions and honor independent toggles', () => {
  const original = score();
  const placements = [{sectionIndex:2},{sectionIndex:1,sourceId:'A',window:[3,9]}];
  const brief = {baseSpec:original,placements,emotionPerformance:false};
  const result = arrangeExistingScore(analysis,brief,evidence);
  assert.deepEqual(result.plan.arrangement.slots.map(slot => slot.assignedSourceId),['B','A']);
  assert.deepEqual(result.spec,original);
  const {plan} = arrangeExistingScore(analysis,{...brief,emotionSelection:false},evidence);
  assert.deepEqual(plan.sections.map(s => s.sourceIds),[[],['A'],[]]);
  const locked = arrangeExistingScore(analysis,{...brief,protectedSections:[1],excludedSourceIds:['A']},evidence);
  assert.equal(locked.plan.arrangement.slots[1].reason,'该段已锁定');
  assert.equal(locked.plan.arrangement.decisions.find(d => d.sourceId === 'A').selection,'excluded');
  const withheld = arrangeExistingScore(analysis,brief,evidence,['A']);
  assert.deepEqual(withheld.plan.sections.map(s => s.sourceIds),[[],[],['B']]);
});

test('fixed slot changes only the requested track and window; scores with varying bar tempos retain true cue time', () => {
  const original = score();
  const before = structuredClone(original);
  const brief = {baseSpec:original,placements:[{sectionIndex:1,turnId:'A-turn',window:[3,9],track:'violin'}],
    emotionSelection:false,performance:{gesture:'dynamics',melodyTrack:'violin',protectedTracks:['cello']}};
  const {plan,spec} = arrangeExistingScore(analysis,brief,evidence);
  const cue = plan.arrangement.cues[0];
  assert.equal(cue.applied,true, cue.reason);
  assert.equal(cue.track,'violin');
  assert.deepEqual(before,original);
  assert.deepEqual(spec.form,original.form);
  assert.deepEqual(spec.tracks,original.tracks);
  assert.equal(cue.absoluteStartBeat,6+cue.startBeat);
  assert.ok(cue.startBeat >= 3 && cue.endBeat <= 9);
  const a = composeMusicV2(original).midi;
  const b = composeMusicV2(spec).midi;
  const seconds = beat => a.header.ticksToSeconds(Math.round(beat*a.header.ppq));
  assert.equal(cue.startSeconds, seconds(cue.absoluteStartBeat));
  assert.equal(cue.endSeconds, seconds(cue.absoluteEndBeat));
  assert.equal(cue.pivotSeconds, seconds(6+cue.pivotBeat));
  for (const change of cue.changes) {
    assert.equal(change.startSeconds, seconds(6+change.startBeat));
    assert.equal(change.endSeconds, seconds(6+change.endBeat));
  }
  assert.notEqual(cue.startSeconds, 4+cue.startBeat);
  const signature = note => [note.ticks,note.durationTicks,note.midi,note.velocity];
  const notes = m => m.tracks.find(t => t.name === 'violin').notes;
  const outsideWindow = n => n.ticks < 9*a.header.ppq || n.ticks >= 15*a.header.ppq;
  assert.deepEqual(notes(a).filter(outsideWindow).map(signature),notes(b).filter(outsideWindow).map(signature));
  assert.notDeepEqual(notes(a).map(signature),notes(b).map(signature));
  assert.deepEqual(a.tracks.find(t => t.name === 'cello').notes.map(signature),
    b.tracks.find(t => t.name === 'cello').notes.map(signature));
});

test('invalid references, ambiguous overlapping windows and non-JSON score data fail explicitly', () => {
  const original = score();
  const run = placements => arrangeExistingScore(analysis,{baseSpec:original,placements},evidence);
  assert.throws(() => run([{sectionIndex:5}]), /sectionIndex/);
  assert.throws(() => run([{sectionIndex:1,sourceId:'absent'}]), /sourceId/);
  assert.throws(() => run([{sectionIndex:1,sourceId:'B',turnId:'A-turn'}]), /turnId/);
  assert.throws(() => run([{sectionIndex:1,startBeat:4}]), /window/);
  assert.throws(() => run([{sectionIndex:1,window:[0,15]}]), /window/);
  assert.throws(() => run([{sectionIndex:1,track:'piano'}]), /track/);
  assert.throws(() => run([{sectionIndex:1,window:[0,4]},{sectionIndex:1,window:[2,5]}]), /重叠/);
  assert.throws(() => arrangeExistingScore(analysis,{baseSpec:{...original,write(){}}},evidence), /JSON/);
});
