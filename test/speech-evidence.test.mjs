import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { analyzeTexts,composeFromTexts,selectTexts } from '../src/text-to-music.mjs';
const config={scene:'婚礼',purpose:'祝福'};
const anonymous=text=>analyzeTexts(text,config);

test('greeting and wishes work with no record ID, role, speaker count or invented event', async()=>{
  for(const text of ['百年好合！','新婚快乐！','祝你们白头偕老。']){
    const {analysis,plan,piece}=await composeFromTexts(text,config);
    const item=analysis.items[0],top=item.elements[item.selected];
    assert.equal(item.selfReports,null);assert.equal(item.roleSource,null);
    assert.equal(top.theme,'婚礼祝愿');assert.equal(top.path,'intent');assert.equal(top.semanticBasis,'直接用语');
    assert.equal(top.operationBasis,'作曲假设');assert.ok(piece);
    assert.ok(item.elements.every(c=>c.path==='intent'));assert.deepEqual(plan.unscored,[]);
  }
});
test('duplicates, mixed IDs, reorder, explicit collisions and optional metadata',async()=>{
  const text='谢谢你！', other='新婚快乐！';
  const list=[text,text,{text:other},{id:'fixed',transcript:'百年好合！'}];
  const first=selectTexts(list,{count:4,seed:'test'});
  assert.equal(new Set(first.audit.ids).size,4);
  assert.deepEqual(first.audit.ids,selectTexts([...list].reverse(),{count:4,seed:'test'}).audit.ids);
  const existing=selectTexts([text]).rows[0].id;
  assert.equal(new Set(selectTexts([text,{id:existing,text:other}]).audit.ids).size,2);
  const a=(await anonymous([{text},{text,role:'新郎父亲'}])).items;
  assert.deepEqual(a[0].elements,a[1].elements);
  assert.equal(a[1].roleSource,'输入附带的标签');assert.equal(a[1].selfReports,null);
});
test('verbatim self-descriptions for direct speakers, including a reciprocal introduction and a multi-turn text',async()=>{
  const raw='我是新娘的大学室友。\n我是新郎的同事，祝你们白头偕老。';
  const item=(await anonymous(raw)).items[0];
  assert.deepEqual(item.selfReports.map(x=>x.description),['新娘的大学室友','新郎的同事']);
  assert.deepEqual(item.selfReports.map(x=>x.evidence.turn),[1,2]);
  for(const {evidence:e} of item.selfReports)assert.equal(raw.slice(e.start,e.end),e.quote);
  const mutual=(await anonymous('我和新娘是大学同学。')).items[0].selfReports[0];
  assert.equal((await anonymous('作为新娘的父亲，我今天真高兴。')).items[0].selfReports[0].description,'新娘的父亲');
  assert.equal((await anonymous('作为新娘的父亲，他今天真高兴。')).items[0].selfReports,null);
  assert.equal(mutual.description,'大学同学');assert.equal(mutual.relativeTo,'新娘');
  assert.equal((await anonymous('我们是新郎的同事。')).items[0].selfReports[0].speaker,'我们');
});
test('address, reported speech, third persons, negation, conditionals and questions do not identify speaker',async()=>{
  const rows=['哥，谢谢你。','她是新娘的同学。','我不是新郎的同事。','我替小林念一句：我是新娘的室友。','她说，“我是新娘的姐姐”。',
    '他回我："我是新娘的室友"。','如果有一天，我是新娘的室友。','我是新娘的姐姐吗？','我们一起上过学。','我妈说，我是新郎的同学。','当年，我是新郎的同学。','你以为，我是新娘的姐姐。'];
  const {items}=await anonymous(rows);
  assert.ok(items.every(i=>i.selfReports===null));
  assert.equal(items[0].addressCues[0].quote,'哥');
  for(const text of ['愿你们以后也能听见这里的钟声。','今天没有钟声。','不知道有没有钟声。']){
    assert.ok((await anonymous(text)).items[0].elements.every(e=>e.theme!=='现场的声音'));
  }
});
test('a genuine quote does not admit unsupported interpretations into the song plan',async()=>{
  const raw='祝你们新婚快乐！';
  const extract={elements:[
    {path:'intent',theme:'祝愿',tags:['祝福'],meaning:'向两人祝愿',operation:'sustain',evidence:['祝你们新婚快乐']},
    {path:'emotion',theme:'父亲不舍',tags:['离别'],meaning:'新娘父亲对女儿离家感到不舍',operation:'withdraw',evidence:['祝你们新婚快乐']},
    {path:'story',theme:'同窗',tags:[],meaning:'也许是昔日同学',operation:'echo',evidence:['祝你们新婚快乐']}
  ]};
  const seq=[];
  const reader=async({stage,transcript})=>{
    seq.push(stage);
    if(stage==='extract'){assert.equal(transcript,raw);return extract;}
    if(stage==='verify'){
      const input=JSON.parse(transcript);assert.equal(input.text,raw);
      assert.ok(!Object.hasOwn(input,'roles')&&!Object.hasOwn(input,'scene'));
      return {reviews:['supported','unsupported','uncertain'].map((verdict,index)=>({index,verdict,reason:'依据原话核对'}))};
    }
    const {candidates}=JSON.parse(transcript);assert.equal(candidates[0].elements.length,1);
    return {choices:[{id:candidates[0].id,ref:0,reason:'原文祝贺'}]};
  };
  const out=await composeFromTexts([{text:raw,role:'工作人员'}],config,{reader});
  assert.deepEqual(seq,['extract','verify','arrange']);
  assert.equal(out.analysis.items[0].held.length,2);
  assert.equal(out.plan.groups.length,1);assert.equal(out.plan.groups[0].theme,'祝愿');
});
test('additional reader fields preserve original pronouns and time wording, including emoji offsets',async()=>{
  const raw='🌸昨天她给我留了座位。';const e={theme:'留座',meaning:'有人留座',path:'story',tags:[],operation:null,
    evidence:['昨天她给我留了座位'],actor:'新娘姐姐',target:'新郎',time:'2026-11-26',mode:'编造',
    fieldEvidence:{actor:'她',target:'我',time:'昨天'}};
  const reader=async({stage})=>stage==='extract'?{elements:[e]}:{reviews:[{index:0,verdict:'supported',reason:'原句有明确动作'}]};
  const item=(await analyzeTexts(raw,config,{reader})).items[0],c=item.elements[0];
  assert.equal(c.actor,'她');assert.equal(c.target,'我');assert.equal(c.time,'昨天');
  assert.equal(c.mode,undefined);assert.equal(c.fieldEvidence.time.start,2);assert.equal(item.selfReports,null);
});
test('all 90 original transcripts work anonymously and saved interpretations retain exact textual anchors',async()=>{
  const corpus=(await readFile(new URL('../examples/blessing-corpus-v1.jsonl',import.meta.url),'utf8')).trim().split('\n').map(JSON.parse);
  const a=await anonymous(corpus.map(r=>r.transcript)),b=await anonymous(corpus);
  assert.equal(a.items.length,90);
  for(const [i,item] of a.items.entries()){
    assert.deepEqual(item.elements,b.items[i].elements);
    for(const e of item.elements){
      assert.ok(e.evidence.length && e.operationBasis==='作曲假设');
      for(const q of e.evidence)assert.equal(item.text.slice(q.start,q.end),q.quote);
    }
  }
});
test('plain UTF-8 text file is one message with original offsets and no required guest labels',async()=>{
  const work=await mkdtemp(join(tmpdir(),'anonymous-input-'));
  try{
    const input=join(work,'words.txt'),conf=join(work,'config.json'),output=join(work,'out');
    const raw='  我是新娘的同学。\n新婚快乐！\n';
    await writeFile(input,raw);await writeFile(conf,JSON.stringify(config));
    execFileSync(process.execPath,['src/text-to-music-cli.mjs','--input',input,'--config',conf,'--out',output]);
    const a=JSON.parse(await readFile(join(output,'analysis.json'),'utf8'));
    assert.equal(a.items.length,1);assert.equal(a.items[0].text,raw);assert.equal(a.items[0].selfReports[0].evidence.start,2);
  }finally{await rm(work,{recursive:true,force:true});}
});
