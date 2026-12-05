import test from 'node:test';
import assert from 'node:assert/strict';
import { composeFromAnalysis, composeFromTexts, retargetAnalysis } from '../research/text-to-music.mjs';
import { analyzeTexts as analyzeStandalone, retargetAnalysis as retargetStandalone } from '../research/semantic-function-v2.1.mjs';
import { makeResearchScores } from '../research/research-score.mjs';
import tone from '@tonejs/midi';

const text = ['我还记得第一次一起值夜班。谢谢你一直守在那盏灯旁。下回我们一起再来。'];
const scene = {name:'社区阅览室交接会',id:'community'};
const config = research => ({scene,purpose:{name:'邀请大家再来',focus:['发出邀请']},
  arrangement:{research}});

test('research uses the same anchored evidence on retarget and keeps the wedding motif scoped', async () => {
  const cfg = config({duration:{seconds:15},instrumentCount:2});
  const research = await composeFromTexts(text,cfg);
  assert.deepEqual(research.analysis, await analyzeStandalone(text,{...cfg,profile:'general'}));
  assert.equal(research.plan.research.candidateId,'invitation');
  assert.equal(research.plan.research.candidates.find(row => row.id === 'next-beat-example').eligible,false);
  const retargeted = retargetAnalysis(research.analysis,{purpose:{name:'致谢',focus:['感谢']}});
  assert.deepEqual(retargeted,retargetStandalone(research.analysis,{purpose:{name:'致谢',focus:['感谢']}}));
  assert.deepEqual(retargeted.items[0].elements.map(row => row.evidence),research.analysis.items[0].elements.map(row => row.evidence));
  const revised = composeFromAnalysis(retargeted,cfg.arrangement);
  assert.deepEqual(revised.plan.sections.map(s=>s.theme),['重温往事','感谢','发出邀请']);
  assert.ok(revised.plan.sections[1].bars >= revised.plan.sections[0].bars);
  assert.equal(revised.plan.research.candidateId,'remembrance');
  assert.notDeepEqual(revised.piece.midi.toArray(),research.piece.midi.toArray());
  const wedding = await composeFromTexts(['新婚快乐'],{
    scene:{name:'婚礼',id:'wedding'},purpose:'祝福',arrangement:cfg.arrangement
  });
  assert.equal(wedding.analysis.profile,'general');
  assert.equal(wedding.plan.research.candidateId,'next-beat-example');
});

test('duration is exact with a legal tempo and reports infeasible constraints or an explicit nearest choice', async () => {
  for (const [seconds,instrumentCount] of [[6,1],[60,2],[180,4]]) {
    const result = await composeFromTexts(text,config({duration:{seconds},instrumentCount,tempo:{min:55,max:135}}));
    assert.equal(result.plan.research.status,'composed');
    assert.ok(Math.abs(result.piece.duration-seconds)<1e-8);
    assert.equal(result.piece.midi.tracks.filter(track => track.notes.length).length,instrumentCount);
    assert.ok(result.piece.midi.header.tempos.every(tempo => tempo.bpm >= 55-1e-8 && tempo.bpm <= 135+1e-8));
  }
  const fixed = policy => ({...config({duration:{seconds:1.2,policy},tailSeconds:1}),
    arrangement:{bpm:96,research:{duration:{seconds:1.2,policy},tailSeconds:1}}});
  const strict = await composeFromTexts(text,fixed('strict'));
  assert.equal(strict.plan.research.status,'infeasible');
  assert.equal(strict.piece,null);
  const nearest = await composeFromTexts(text,fixed('nearest'));
  assert.equal(nearest.plan.research.status,'composed');
  assert.equal(nearest.plan.research.duration.withinTolerance,false);
  assert.equal(nearest.piece.midi.header.tempos[0].bpm,96);
});

test('parts are derived from the same time map and show transposed written pitch only in the player part', async () => {
  const result = await composeFromTexts(text,config({
    duration:{seconds:15}, form:'paired', tonality:[{key:62},{key:65,mode:'minor'}],
    parts:[{id:'trumpet',instrument:'trumpet'},{id:'piano',instrument:'piano'}], replyDelayBeats:.05
  }));
  assert.deepEqual(result.plan.sections.map(section => section.key),[62,65]);
  const scores = makeResearchScores(result.notation,result.plan.research.parts,result.piece);
  assert.doesNotMatch(scores.full,/<transpose>/);
  const trumpet = scores.parts.find(row => row.name === 'trumpet');
  assert.match(trumpet.xml,/<transpose><chromatic>-2<\/chromatic><\/transpose>/);
  const partMidi = new tone.Midi(trumpet.midi);
  const fullMidi = new tone.Midi(result.piece.midi.toArray());
  const noteEvents = midi => midi.tracks.find(track => track.name === 'trumpet').notes.map(n => [n.midi,n.ticks,n.durationTicks,n.velocity]);
  assert.deepEqual(noteEvents(partMidi),noteEvents(fullMidi));
  assert.equal(scores.groups.length,2);
});

test('research rejects a candidate outside a requested instrument range before encoding', async () => {
  const result = await composeFromTexts(text,config({
    duration:{seconds:15},parts:[{id:'tight',name:'专业独奏',program:0,range:[60,60]}]
  }));
  assert.equal(result.plan.research.status,'infeasible');
  assert.ok(result.plan.research.candidates.some(row => row.reason === '候选乐句超出声部音域'));
});

test('unconfigured text preserves local order, anchored sections, duration and independent voices', async () => {
  const run = await composeFromTexts(text);
  const {decisions} = run.plan.research;
  assert.deepEqual(run.analysis,await analyzeStandalone(text));
  assert.equal(decisions.scene.source,'unspecified');
  assert.equal(decisions.purpose.source,'unspecified');
  assert.equal(decisions.duration.source,'preset');
  assert.ok(Math.abs(run.piece.duration-60)<1e-8);
  assert.deepEqual(run.plan.research.parts.map(p=>p.instrument),['piano','cello']);
  assert.deepEqual(run.plan.sections.map(s=>s.theme),['重温往事','感谢','发出邀请']);
  for (const section of run.plan.sections) {
    assert.ok(section.bars >= 1);
    for (const {quotes} of section.lyricMaterial)
      for (const q of quotes) assert.equal(text[0].slice(q.start,q.end),q.quote);
  }
  const cello = run.piece.midi.tracks.find(t=>t.name==='cello');
  assert.ok(cello.notes[0].ticks >= run.plan.sections[1].startBeat * run.piece.midi.header.ppq);
  const replay = composeFromAnalysis(JSON.parse(JSON.stringify(run.analysis)));
  assert.deepEqual(replay.piece.midi.toArray(),run.piece.midi.toArray());
  assert.equal(replay.plan.research.input,'saved-analysis');
  const flat = await composeFromTexts(text,{arrangement:{research:{form:'bars'}}});
  assert.notDeepEqual(flat.plan.research.decisions.form.bars,decisions.form.bars);
});

test('only direct, unambiguous, sampled scene cues may enable the wedding candidate', async () => {
  const direct = await composeFromTexts(['今天是我们的婚礼。祝你们新婚快乐！']);
  assert.equal(direct.analysis.scene.name,'婚礼');
  assert.equal(direct.analysis.scene.source,'text');
  assert.equal(direct.analysis.scene.evidence[0].quote,'今天是我们的婚礼');
  assert.equal(direct.analysis.profile,'general');
  assert.equal(direct.plan.research.candidateId,'next-beat-example');
  for (const rows of [['他说：“新婚快乐！”谢谢你。'],['如果有一天，新婚快乐。谢谢你。'],
    ['当年在台上，新婚快乐。谢谢你。'],['新婚快乐！','毕业快乐！']]) {
    const run = await composeFromTexts(rows);
    assert.equal(run.analysis.scene.source,'unspecified');
    assert.notEqual(run.plan.research.candidateId,'next-beat-example');
  }
  const sampled = await composeFromTexts(['谢谢你。','新婚快乐！'],{selection:{mode:'first',count:1}});
  assert.equal(sampled.analysis.scene.source,'unspecified');
  assert.equal(sampled.analysis.items[0].elements[0].theme,'感谢');
  assert.equal(sampled.plan.research.status,'no-material');
  const explicit = await composeFromTexts(['新婚快乐！'],{scene:'纪念',purpose:'讲述',arrangement:{
    research:{form:'single',duration:{seconds:12},parts:[{id:'solo',instrument:'trumpet'}]}}});
  assert.equal(explicit.analysis.scene.source,'user');
  assert.equal(explicit.plan.sections.length,1);
  assert.deepEqual(explicit.plan.research.parts.map(p=>p.instrument),['trumpet']);
  assert.equal(explicit.plan.research.candidates.find(c=>c.id==='next-beat-example').eligible,false);
  assert.ok(Math.abs(explicit.piece.duration-12)<1e-8);
});

test('automatic ensemble follows collective action and the available programs; sources retain independent themes', async () => {
  const rows = ['我们一起完成了这幅画。愿你前程似锦。','谢谢你。明年我们一起再聚。'];
  const run = await composeFromTexts(rows);
  assert.equal(run.plan.sections[0].theme,'共同完成');
  assert.deepEqual(run.plan.research.parts.map(p=>p.role),['lead','reply','support']);
  assert.equal(run.plan.research.intentDecisions.every(row=>row.status !== 'unconfirmed'),true);
  const solo = await composeFromTexts(rows,{arrangement:{research:{availablePrograms:[40]}}});
  assert.deepEqual(solo.plan.research.parts.map(p=>p.instrument),['violin']);
  assert.equal(solo.plan.research.decisions.instruments.countSource,'available-programs');
  await assert.rejects(composeFromTexts(rows,{arrangement:{research:{availablePrograms:[40],instrumentCount:2}}}),/可用音源不足/);
});

test('ordered emotional change and a phrase budget can independently control boundaries',async () => {
  const run=await composeFromTexts(['我当时很紧张。后来我终于放心了。愿你平安。']);
  assert.deepEqual(run.plan.sections.slice(0,2).map(s=>s.lyricMaterial[0].phase),['before','after']);
  assert.deepEqual(run.plan.sections.slice(0,2).map(s=>s.operation),['withdraw','resume']);
  const short=await composeFromTexts(text,{arrangement:{research:{duration:{seconds:3.5},tempo:{min:96,max:96},instrumentCount:1}}});
  assert.equal(short.plan.sections.length,1);
  assert.equal(short.plan.sections[0].bars,1);
  const neutral=await composeFromTexts(['编号七。装订完毕。']);
  assert.equal(neutral.plan.research.status,'no-material');
  assert.equal(neutral.piece,null);
});

test('an event topic, a declared setting and a commissioning purpose carry separate evidence',async () => {
  const graduation = await composeFromTexts(['毕业快乐！']);
  assert.equal(graduation.analysis.scene.source,'unspecified');
  assert.deepEqual(graduation.analysis.items[0].blessingIntent.eventTopics,['毕业']);
  assert.equal(graduation.analysis.items[0].blessingIntent.status,'explicit');
  const notice = '欢迎大家参加今天的交接会。我把钥匙交给下一班。';
  const cfg = {purpose:'祝福',arrangement:{research:{}}};
  const ordinary = await composeFromTexts([notice],cfg);
  assert.equal(ordinary.analysis.task.source,'tool');
  assert.equal(ordinary.analysis.scene.name,'交接会');
  assert.equal(ordinary.analysis.items[0].blessingIntent.status,'unconfirmed');
  assert.equal(ordinary.piece,null);
  const complete = await composeFromTexts([notice+'愿你们接过这把钥匙后，仍能为晚归的人留一盏灯。'],cfg);
  assert.equal(complete.analysis.items[0].blessingIntent.evidence[0].quote.quote,'愿你们接过这把钥匙后，仍能为晚归的人留一盏灯');
  assert.deepEqual(complete.analysis.items[0].blessingIntent.targets,['你们']);
  assert.ok(complete.plan.sections.some(s=>s.theme==='交接'));
  const mixed=await composeFromTexts([notice,'愿你平安。'],cfg);
  assert.equal(mixed.plan.research.materialDecisions[0].selection,'unscored');
  assert.equal(mixed.plan.sections.every(s=>s.sourceIds.length===1 && s.sourceIds[0]===mixed.analysis.items[1].id),true);
});

test('contextual care requires local support and survives a change of setting',async () => {
  const shared='这么多年一起熬过来了，往后累了就回来吃饭。';
  for(const scene of ['婚礼','毕业送别','山村茶会']){
    const run=await composeFromTexts([shared],{scene,arrangement:{research:{}}});
    const item=run.analysis.items[0];
    assert.equal(item.blessingIntent.status,'contextual');
    assert.deepEqual(run.plan.sections.map(s=>s.blessingRole),['memory','care']);
    for(const {quote} of item.blessingIntent.evidence) assert.equal(shared.slice(quote.start,quote.end),quote.quote);
    if(scene!=='婚礼') assert.equal(run.plan.research.candidates.find(c=>c.id==='next-beat-example').eligible,false);
  }
  for(const inputs of [['这么多年一起熬过来了。','往后累了就回来吃饭。'],['他说：“愿你平安。”'],
    ['如果我说，愿你平安。'],['希望你今天去参观幸福社区。']])
    assert.equal((await composeFromTexts(inputs)).piece,null);
});

test('open settings retain direct and contextual wishes while factual reports stay unscored',async () => {
  const direct='愿你在新城市走得从容，也总有朋友可聊。';
  const contextual='以后的日子，风大时也有人给你留一盏灯。';
  for (const [text,status] of [[direct,'explicit'],[contextual,'contextual']]) {
    const run=await composeFromTexts([text]);
    assert.equal(run.analysis.scene.source,'unspecified');
    assert.equal(run.analysis.items[0].blessingIntent.status,status);
    assert.equal(run.plan.sections.at(-1).blessingRole,'wish');
    assert.ok(run.piece);
    assert.deepEqual(run.analysis,await analyzeStandalone([text]));
  }
  for (const text of ['昨晚风大时，有人给你留了一盏灯。','以后的日子，有人会登记值班。','希望你明天按时提交。'])
    assert.equal((await composeFromTexts([text])).piece,null);
});

test('changing only the closing wish to an invitation changes the performed ending for duet and solo',async () => {
  const intro='我还记得我们一起熬夜改稿。以后各自忙起来，也记得给我打电话。';
  const candidate={id:'fixed',title:'对照',meter:'4/4',theme:'1 2 3 5',answer:'3 2 3 2',cadence:'3 2 1:2',
    operations:['echo','resume','invite','sustain']};
  for(const instrumentCount of [1,2]) {
    const cfg={arrangement:{research:{duration:{seconds:60},instrumentCount,candidates:[candidate]}}};
    const wish=await composeFromTexts([intro+'愿你去到喜欢的地方。'],cfg);
    const invite=await composeFromTexts([intro+'明年我们一起回来吧。'],cfg);
    assert.deepEqual(wish.plan.sections.map(s=>s.blessingRole),['memory','care','wish']);
    assert.deepEqual(invite.plan.sections.map(s=>s.blessingRole),['memory','care','invitation']);
    assert.deepEqual(wish.plan.sections.map(s=>s.bars),invite.plan.sections.map(s=>s.bars));
    const boundary=wish.plan.sections.at(-1).startBeat*wish.piece.midi.header.ppq;
    const notes=(run,before)=>run.piece.midi.tracks.map(track=>track.notes.filter(n=>(n.ticks<boundary)===before)
      .map(n=>[n.ticks,n.midi,n.durationTicks,n.velocity]));
    assert.deepEqual(notes(wish,true),notes(invite,true));
    assert.notDeepEqual(notes(wish,false),notes(invite,false));
    assert.ok(wish.piece.midi.tracks[0].notes.at(-1).durationTicks>invite.piece.midi.tracks[0].notes.at(-1).durationTicks);
    assert.equal(wish.plan.research.candidates[0].alignment.method,'operation-tags');
  }
});

test('order-sensitive matching distinguishes two motifs with identical tags and reports exact phrase matches',async () => {
  const material='我还记得第一天。记得给我打电话。愿你平安。';
  const base={title:'对照',meter:'4/4',theme:'1 3 5 3',answer:'3 2',cadence:'2 1',operations:['echo','resume','sustain']};
  const development=[{operation:'echo',phrase:'theme'},{operation:'resume',phrase:'answer'},{operation:'sustain',phrase:'cadence'}];
  const result=await composeFromTexts([material],{arrangement:{research:{candidates:[
    {...base,id:'a-reversed',development:[...development].reverse()},{...base,id:'z-ordered',development}]}}});
  const [best,next]=result.plan.research.candidates;
  assert.equal(best.id,'z-ordered');
  assert.equal(best.representativeScore,next.representativeScore);
  assert.ok(best.alignment.coverage>next.alignment.coverage);
  assert.deepEqual(best.alignment.matches.map(m=>m.phrase),['theme','answer','cadence']);
});

test('replay upgrades accepted legacy evidence and preserves explicit reader withholding',async () => {
  const direct=await composeFromTexts(['毕业快乐！']);
  const old=structuredClone(direct.analysis);
  delete old.blessingSchema;
  const item=old.items[0];
  delete item.blessingIntent;
  for (const e of item.elements) {delete e.blessingRole;delete e.scoreEvidence;}
  old.scene={...old.scene,name:'毕业典礼',source:'text'};
  const replay=composeFromAnalysis(old);
  assert.equal(replay.analysis.scene.source,'unspecified');
  assert.equal(replay.analysis.upgradeSource,'saved-evidence');
  assert.deepEqual(replay.piece.midi.toArray(),direct.piece.midi.toArray());
  item.selected=null;
  item.selectionSource='全文语境读解';
  assert.equal(composeFromAnalysis(old).piece,null);
});

test('damaged quotes and unrelated speakers cannot provide evidence for a valid greeting',async () => {
  const text='愿你[听不清]平安。生日快乐！\n我把文件交给下一班。';
  const run=await composeFromTexts([text],{task:'blessing',scene:'朋友聚餐',purpose:'祝贺'});
  assert.equal(run.analysis.items[0].blessingIntent.evidence.length,1);
  const spans=run.plan.sections.flatMap(s=>s.lyricMaterial.flatMap(m=>m.quotes.map(q=>q.quote)));
  assert.deepEqual(spans,['生日快乐']);
  assert.deepEqual(run.analysis,await analyzeStandalone([text],{task:'blessing',scene:'朋友聚餐',purpose:'祝贺'}));
});

test('a two-bar solo fits the personal reminder into the opening half-bar response',async () => {
  const t='我还记得第一次值班。记得给我打电话。愿你平安。';
  const candidate={id:'two-bars',title:'二小节',meter:'4/4',theme:'1 3 5 3',answer:'3 2',cadence:'2 1'};
  const run=await composeFromTexts([t],{arrangement:{bpm:96,research:{candidates:[candidate],
    duration:{seconds:6},instrumentCount:1}}});
  assert.equal(run.plan.sections.length,2);
  assert.equal(run.plan.sections[0].embeddedCare.quote.quote,'记得给我打电话');
  assert.ok(run.notation.entries.some(e=>e.section === 0 && e.at === 2 && e.phrase === 'answer'));
  assert.ok(run.piece.midi.tracks[0].notes.some(n=>n.ticks === 2*run.piece.midi.header.ppq));
});

test('a matched archived interpretation is scoped to the exact source text and keeps its operation',async () => {
  const {readFile}=await import('node:fs/promises');
  const rows=(await readFile(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8')).trim().split('\n').map(JSON.parse);
  const row=rows.find(r=>r.id==='W020');
  const cfg={profile:'wedding',scene:'婚礼',purpose:'祝福',arrangement:{research:{}}};
  const run=await composeFromTexts([row],cfg);
  assert.equal(run.analysis.items[0].blessingIntent.basis,'archived-reading');
  assert.ok(run.piece);
  const other=await composeFromTexts([{...row,transcript:'我把钥匙交给下一班。'}],cfg);
  assert.equal(other.analysis.items[0].blessingIntent.status,'unconfirmed');
  assert.equal(other.piece,null);
});
