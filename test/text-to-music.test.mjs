import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeTexts,selectTexts,composeFromTexts,composeTextSeries,weddingContext } from '../src/text-to-music.mjs';
import { encodeMidiV2 } from '../src/music-function-v2.mjs';
const load=async p=>(await readFile(new URL(p,import.meta.url),'utf8')).trim().split('\n').map(l=>JSON.parse(l));
const station=await load('./fixtures/community/station.jsonl');
const wedding=await load('../examples/blessing-corpus-v1.jsonl');
const basic={scene:'社区阅览室交接会',purpose:'感谢守夜的人'};
const notes=p=>p.piece.midi.tracks.map(t=>t.notes.map(n=>[n.ticks,n.durationTicks,n.midi,n.velocity]));
const chosen=result=>result.items.map(i=>i.elements[i.selected]?.theme??null);

test('changing only purpose preserves evidence and verse notes, changes chorus notes',async()=>{
  const a=await composeFromTexts(station,basic);
  const b=await composeFromTexts(station,{...basic,purpose:'邀请大家再来'});
  const raw=r=>r.analysis.items.map(i=>i.elements.map(({purpose,scene,...rest})=>rest));
  assert.deepEqual(raw(a),raw(b));
  assert.deepEqual(chosen(a.analysis),['感谢','感谢','交接']);
  assert.deepEqual(chosen(b.analysis),['发出邀请','发出邀请','交接']);
  const cut=a.piece.midi.header.ppq*16;
  assert.deepEqual(notes(a).map(t=>t.filter(n=>n[0]<cut)),notes(b).map(t=>t.filter(n=>n[0]<cut)));
  assert.notDeepEqual(notes(a),notes(b));
});
test('changing only the setting changes emphasis when evidenced by the same words',async()=>{
  const t=[station[2]];
  const a=await analyzeTexts(t,{scene:'夜班交接会',purpose:'留下一段现场记录'});
  const b=await analyzeTexts(t,{scene:'河岸声音档案展',purpose:'留下一段现场记录'});
  assert.deepEqual(chosen(a),['交接']);assert.deepEqual(chosen(b),['现场的声音']);
  assert.equal(b.items[0].elements[b.items[0].selected].evidence[0].quote,'汽笛从河岸传来');
});
test('all, fixed, range, role filter, first, shortfall, no input and zero count have explicit results',async()=>{
  assert.equal(selectTexts(station).rows.length,3);
  assert.equal(selectTexts(station,{mode:'first',count:1}).rows[0].id,'G01');
  const filt=selectTexts(station,{count:5,roles:['志愿者'],seed:'a'});
  assert.equal(filt.audit.shortfall,3);assert.equal(filt.audit.selected,2);
  assert.equal(selectTexts(station,{count:[2,6],roles:['管理员'],seed:'a'}).audit.shortfall,1);
  assert.deepEqual(selectTexts(station,{roles:['其他人']}).rows,[]);
  assert.throws(()=>selectTexts(station,{count:[2,0]}));
  assert.throws(()=>selectTexts([station[0],station[0]]));
  assert.equal((await composeFromTexts(station,{...basic,selection:{count:0}})).piece,null);
  assert.equal((await composeFromTexts([],basic)).piece,null);
});
test('range and five-round draws replay after rearranging corpus and do not repeat within a round',async()=>{
  const profile=weddingContext({mode:'random',count:[28,32],rounds:5,seed:'series-proof'});
  assert.equal((await analyzeTexts([wedding[0]],{scene:'婚礼',purpose:'祝福'})).profile,'wedding');
  const a=await composeTextSeries(wedding,profile);
  const b=await composeTextSeries([...wedding].reverse(),profile);
  const ids=r=>r.rounds.map(x=>x.analysis.selection.ids);
  assert.deepEqual(ids(a),ids(b));assert.equal(new Set(ids(a).map(JSON.stringify)).size,5);
  for(const x of a.rounds){
    assert.ok(x.analysis.items.length>=28&&x.analysis.items.length<=32);
    assert.equal(new Set(x.analysis.selection.ids).size,x.analysis.items.length);
    assert.equal(encodeMidiV2(x.piece.midi).toString('ascii',0,4),'MThd');
    assert.ok(x.analysis.items.every(i=>i.elements.some(e=>e.source==='婚礼题库读解')));
  }
});
test('unsupported purpose does not invent incidents and a new context cannot import wedding-specific facts',async()=>{
  const a=await composeFromTexts([{id:'X',text:'编号七。装订完毕。'}],{scene:'月球馆',purpose:'赞美一场胜利'});
  assert.equal(a.piece,null);assert.deepEqual(a.plan.unscored,['X']);
  for(const text of ['他念了一句：“谢谢你”。','如果我把钥匙交给你，就能下班了。','我没把钥匙交给你。']){
    const b=await analyzeTexts([{id:'Y',text}],basic);
    assert.equal(b.items[0].selected,null,text);
  }
  const b=await analyzeTexts([wedding[0]],{scene:'朗读会',purpose:'纪念'});
  assert.ok(b.items.every(i=>i.elements.every(e=>e.source!=='婚礼题库读解')));
});
test('open theme, free-form purpose, reader evidence and choice validation',async()=>{
  const text='潮水退到第三级台阶。';
  const verify=async()=>({reviews:[{index:0,verdict:'supported',reason:'水位后退直接写在原文里'}]});
  const run=reader=>composeFromTexts([{id:'T',text}],{scene:'港口测绘展',purpose:'把岸线的移动写成歌'},{reader,verify});
  const element={theme:'潮痕',meaning:'以台阶为参照记录水位后退',path:'imagery',tags:['潮痕'],operation:'withdraw',evidence:['退到第三级台阶']};
  const arrange={choices:[{id:'T',ref:0,reason:'以退潮作为可听的退让手势'}],hookId:'T'};
  const p=await run(async ({stage,transcript})=>{
    if(stage==='extract'){assert.equal(transcript,text);return {elements:[element]};}
    assert.equal(JSON.parse(transcript).purpose.name,'把岸线的移动写成歌');return arrange;
  });
  assert.equal(p.plan.sections.at(-1).theme,'潮痕');
  await assert.rejects(run(async ({stage})=>stage==='extract'?{elements:[{...element,evidence:['灯塔熄灭']}]}:arrange),/引文不匹配/);
  await assert.rejects(run(async ({stage})=>stage==='extract'?{elements:[element]}:{choices:[{id:'T',ref:9,reason:'超界'}]}),/编排引用无效/);
});
test('music controls change tempo or tonal center independently of source readings',async()=>{
  const a=await composeFromTexts(station,{...basic,music:{bpm:80,tonicMidi:60}});
  const b=await composeFromTexts(station,{...basic,music:{bpm:120,tonicMidi:62}});
  assert.deepEqual(a.analysis,b.analysis);assert.ok(a.piece.duration>b.piece.duration);
  assert.equal(notes(b)[0][0][2]-notes(a)[0][0][2],2);
});
