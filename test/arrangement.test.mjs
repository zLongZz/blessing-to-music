import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { arrangeMusic } from '../src/arrangement.mjs';
import {
  analyzeTexts, composeFromAnalysis, composeFromTexts, planTextMusic, weddingContext
} from '../src/text-to-music.mjs';
import { composeMusicV2, encodeMidiV2 } from '../src/music-function-v2.mjs';

const corpusPath = new URL('../examples/blessing-corpus-v1.jsonl', import.meta.url);
const corpus = (await readFile(corpusPath, 'utf8')).trim().split('\n').map(JSON.parse);
const sampled = weddingContext({mode:'random', count:15, seed:'["db6b605919c6bca02de2e174d1e175d6",1]'});
const roundOne = await analyzeTexts(corpus, sampled);
const brief = {title:'婚礼祝福 01', maxGroups:10, performance:{gesture:'articulation'}};
const disabled = {emotionSelection:false, emotionPerformance:false};
const hash = data => createHash('sha256').update(data).digest('hex');
const selectedIds = plan => plan.sections.flatMap(section => section.sourceIds);
const appliedCues = plan => plan.arrangement.cues.filter(cue => cue.status === 'applied');
const midiBytes = piece => encodeMidiV2(piece.midi);

test('the archived first round replays from the public pipeline with both interventions off', async () => {
  // Checked against the original score JSON and score.mid in the ten-round listening package.
  const run = await composeFromTexts(corpus, {...sampled, music:brief, arrangement:disabled});
  assert.deepEqual(run.analysis, roundOne);
  assert.equal(run.piece.duration, 181);
  assert.equal(hash(JSON.stringify(run.spec)), 'ed5666dcd19442c3c07edccbe105e7bdf39514af2a39ba848e1b08cdda9970ee');
  assert.equal(hash(midiBytes(run.piece)), 'c681153f975b376dffd0678618c0842cd1acee5f9c02f88b3ba3492c334f1ec3');
});

test('selection can admit W020 independently of performance; the same inputs and analysis replay', () => {
  const original = structuredClone(roundOne);
  const off = arrangeMusic(roundOne, {...brief, ...disabled});
  const performanceOnly = arrangeMusic(roundOne, {...brief, emotionSelection:false});
  const selectionOnly = arrangeMusic(roundOne, {...brief, emotionPerformance:false});
  const both = arrangeMusic(roundOne, brief);

  assert.ok(!selectedIds(off.plan).includes('W020'));
  assert.deepEqual(performanceOnly.spec, off.spec);
  assert.ok(selectedIds(selectionOnly.plan).includes('W020'));
  assert.deepEqual(appliedCues(selectionOnly.plan), []);
  assert.deepEqual(selectionOnly.plan.sections, both.plan.sections);
  const turn = both.plan.arrangement.emotionTurns.find(t => t.sourceId === 'W020');
  assert.equal(turn.before.quote, '还是有点舍不得');
  assert.equal(turn.pivot.quote, '回头冲我挤了一下眼睛');
  assert.equal(turn.after.quote, '我心里一下子松快了');
  const text = roundOne.items.find(item => item.id === 'W020').text;
  for (const span of [turn.before, turn.pivot, turn.after]) {
    assert.equal(text.slice(span.start, span.end), span.quote);
  }
  assert.ok(both.plan.arrangement.decisions.some(row => row.sourceId === 'W020'));
  assert.deepEqual(planTextMusic(roundOne, brief), both);
  assert.deepEqual(arrangeMusic(JSON.parse(JSON.stringify(roundOne)), brief), both);
  assert.deepEqual(roundOne, original);
});

test('the articulation cue changes only durations of notes in its announced score span', () => {
  const a = composeFromAnalysis(roundOne, {...brief, emotionPerformance:false});
  const b = composeFromAnalysis(roundOne, brief);
  const cues = appliedCues(b.plan);
  assert.equal(cues.length, 1);
  const cue = cues[0];
  assert.equal(cue.sourceId, 'W020');
  assert.equal(cue.gesture, 'articulation');
  assert.equal(b.plan.sections[cue.sectionIndex].sourceIds[0], 'W020');
  assert.equal(a.piece.duration, b.piece.duration);
  const ppq = b.piece.midi.header.ppq;
  const changes = [];
  for (const [index, track] of a.piece.midi.tracks.entries()) {
    const revised = b.piece.midi.tracks[index];
    assert.equal(revised.name, track.name);
    assert.equal(revised.notes.length, track.notes.length);
    for (const [i, first] of track.notes.entries()) {
      const second = revised.notes[i];
      assert.deepEqual([second.ticks, second.midi, second.velocity], [first.ticks, first.midi, first.velocity]);
      if (second.durationTicks !== first.durationTicks) changes.push({track:track.name, beat:second.ticks/ppq});
    }
  }
  assert.ok(changes.length > 0);
  for (const change of changes) {
    assert.equal(change.track, cue.track);
    assert.ok(change.beat >= cue.absoluteStartBeat && change.beat < cue.absoluteEndBeat);
  }
});

test('a pinned hook, a one-group budget and user exclusions constrain turn selection', () => {
  const analysis = {...roundOne, hookId:'W007'};
  const one = arrangeMusic(analysis, {...brief, maxGroups:1});
  assert.ok(!selectedIds(one.plan).includes('W020'));
  assert.ok(one.plan.sections.every(s => s.sourceIds.includes('W007')));
  const excluded = arrangeMusic(analysis, {...brief, excludedSourceIds:['W020']});
  assert.ok(!selectedIds(excluded.plan).includes('W020'));
  assert.ok(!appliedCues(excluded.plan).some(cue => cue.sourceId === 'W020'));
  assert.ok(excluded.plan.sections.filter(s => s.role.includes('副歌')).every(s => s.sourceIds.includes('W007')));
});

test('a supported turn can become the representative of a tied group without replacing the requested hook', async () => {
  const analysis = await analyzeTexts([
    {id:'A', text:'我终于松了口气。'},
    {id:'B', text:'我原先很紧张。后来我终于松了口气。'},
    {id:'H', text:'我今天真开心。'}
  ], {scene:'社区活动', purpose:'表达心情'});
  const withHook = {...analysis, hookId:'H'};
  const original = arrangeMusic(withHook, {...disabled, maxGroups:2});
  const revised = arrangeMusic(withHook, {maxGroups:2});
  assert.deepEqual(original.plan.sections[0].sourceIds, ['A','B']);
  assert.deepEqual(revised.plan.sections[0].sourceIds, ['B','A']);
  assert.deepEqual(revised.plan.sections[1].sourceIds, ['H']);
  const pinned = arrangeMusic({...analysis, hookId:'A'}, {maxGroups:2});
  assert.equal(pinned.plan.sections.find(s => s.role === '副歌').sourceIds[0], 'A');
  assert.ok(!appliedCues(pinned.plan).some(cue => cue.sourceId === 'B'));
});

test('a new first-person turn can produce a score independently of an existing music operation', async () => {
  const config = {scene:'工作交接', purpose:'记录当事人的变化'};
  const input = [{id:'fresh', text:'我起初很紧张。后来我慢慢放松了。'}];
  const result = await composeFromTexts(input, config);
  assert.equal(result.analysis.items[0].selected, null);
  assert.equal(composeFromAnalysis(result.analysis, disabled).spec, null);
  assert.equal(result.plan.arrangement.emotionTurns.length, 1);
  assert.deepEqual(new Set(selectedIds(result.plan)), new Set(['fresh']));
  assert.equal(midiBytes(result.piece).toString('ascii', 0, 4), 'MThd');
});

test('a static feeling admits no turn, an empty selection emits no generic fallback music', async () => {
  const scene = weddingContext({mode:'all'});
  const staticResult = await composeFromTexts(['我今天真开心。'], scene);
  assert.ok(staticResult.spec);
  assert.equal(staticResult.plan.arrangement.emotionTurns.length, 0);
  assert.deepEqual(staticResult.spec, arrangeMusic(staticResult.analysis, disabled).spec);
  const empty = await composeFromTexts([], scene);
  assert.equal(empty.piece, null);
  assert.deepEqual(appliedCues(empty.plan), []);
});

test('the public brief accepts supplied instruments and a target duration when resuming from analysis', () => {
  const tracks = {lead:[56,94,44,21], companion:[64,80,75,12]};
  const result = composeFromAnalysis(roundOne, {...brief, targetSeconds:121, tracks});
  assert.deepEqual(result.spec.tracks, tracks);
  assert.equal(result.piece.duration, 121);
  assert.deepEqual(result.piece.midi.tracks.map(track => track.instrument.number), [56,64]);
  assert.deepEqual(midiBytes(result.piece), midiBytes(composeMusicV2(result.spec)));
});
