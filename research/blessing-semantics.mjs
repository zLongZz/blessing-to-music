/** Evidence-grounded Chinese wedding blessing analysis. Offsets use JS UTF-16 [start,end). */
import assert from 'node:assert/strict';
import { digest, paths, operators, textUnits, anchor } from '../src/semantic-evidence.mjs';
export { digest, paths, operators, textUnits } from '../src/semantic-evidence.mjs';
import { readFile } from 'node:fs/promises';

const times = ['past', 'present', 'future', 'habitual', 'unspecified'];
const modes = ['asserted', 'reported', 'wish', 'question', 'hypothetical', 'denied', 'unspecified'];
const themes = ['被认真对待','成为自己人','长久的默契','今天终于相聚','平常日子的好','见证成长','为两人道喜','感谢与回报'];
const oneOf=(value,options,name)=>assert.ok(options.includes(value), '无效 '+name+'：'+value);
const has=(s,re)=>re.test(s);
function context(u) {
  const s=u.quote;
  const future=has(s,/改天|下回|往后|将来|以后|祝你|愿你|希望你|盼着|但愿|待会|等会/);
  const past=has(s,/以前|小时候|上回|上次|有一次|有一回|当时|那天|那会儿|那年|当年|昨日|昨天|昨儿|过去/);
  const now=has(s,/今天|现在|今儿|刚才|这回/);
  const time=past?'past':future?'future':now?'present':'unspecified';
  const mode=has(s,/如果|要是|假如/)?'hypothetical':future&&has(s,/改天|下回|祝|愿|希望|盼着|但愿/)?'wish':u.quoted?'reported':'unspecified';
  return {time,mode};
}
function observations(text,units) {
  const result=Object.fromEntries(paths.map(p=>[p,[]]));
  function add(path,kind,u){result[path].push({kind,meaning:u.quote,evidence:{quote:u.quote,start:u.start,end:u.end,turn:u.turn},...context(u),basis:'文字线索'});}
  for(const u of units){
    const s=u.quote;
    if(!u.quoted){
      if(/谢谢|感谢|道谢/.test(s)&&!/没.*谢|不.{0,3}谢/.test(s)) add('intent','感谢用语',u);
      if(/恭喜|新婚快乐|道喜/.test(s)) add('intent','祝贺用语',u);
      if(/愿你|祝.{0,8}(你|两位|二位)|盼.{0,5}(你|两口)|希望.{0,4}你/.test(s)) add('intent','祝愿用语',u);
      if(/改天|下回|得空|有空.{0,4}(来|回|坐)/.test(s)) add('intent','未来或邀约线索',u);
    }
    if(/以前|小时候|当年|上回|那时候|后来|才知道|才明白|才发现|想起来/.test(s)) add('story','叙事时间或认识变化线索',u);
    if(/高兴|开心|舍不得|紧张|放心|丢脸|快活|欢喜|舒坦|怕|难过/.test(s)) add('emotion','情感表达原句',u);
    if(/^(?:咣|咯吱|啪)[一！!声]?|嘎吱|叮铃|往天上窜|慢慢松|蹑手蹑脚|越走越近/.test(s)) add('imagery','声响或动作线索',u);
    if(u.quoted)add('dialogue','引语或被引文字',u);
  }
  return result;
}
function inferRelation(units) {
  // Suppress uncertain clause pairs inside one conditional sentence, including across commas.
  const hypothetical = u => /如果|要是|假如|假设/.test(u.sentence ?? u.quote);
  const find=(re)=>units.find(u=>!u.quoted&&!hypothetical(u)&&re.test(u.quote));
  const relationships=[
    ['withdraw','被认真对待',/怕我没说完|让我.{0,8}(独自|安心|安静).{0,6}(讲完|打完|说完)|留.{0,6}(独处|自己说完|单独打电话)/,/出去了|走开|离开|退开|在.{1,8}坐了老半天|在外面等|留我一个/,'对方暂时退开，让讲述者把事情做完'],
    ['resume','被认真对待',/记得.{0,8}(没讲完|没说完|还没说完)|惦记.{0,8}(没讲完|没说完)|没讲完的事/,/扭头问|回头问|接着问|接着讲|接着说|后来怎么|后来呢/,'有人主动重新接起未完的话'],
    ['acknowledge','成为自己人',/当着大家.{0,8}(喊|叫)|当众.{0,6}(叫|喊)/,/嫂子|姐夫|妹夫|爸妈|爷爷|妈妈|爸爸/,'在场的人公开使用新的关系称呼'],
    ['converge','为两人道喜',/这句.{0,4}(算|代表).{0,5}(我们|咱)|我们俩.{0,4}共同的心意/,null,'一人代表多人认领同一句心意'],
    ['invite','期待再靠近',/改天.{0,8}(挨着坐|坐一起|坐一块|一块坐)|下回.{0,8}(挨着坐|坐一起|坐一块|一块坐)/,null,'提出以后坐到一起的愿望'],
    ['echo','长久的默契',/我也.{0,4}(读|看).{0,3}(两遍|一遍)|我就.{0,5}也看了两遍/,/你.{0,6}(读|看).{0,3}遍|这一页我看了两遍/,'随后的人重复了原先的阅读动作']
  ];
  for(const [op,theme,a,b,meaning] of relationships){
    const first=find(a), second=b?units.find(u=>!hypothetical(u)&&(op==='echo'||!u.quoted)&&b.test(u.quote)):null;
    if(!first||(b&&!second))continue;
    // Hypotheticals and explicit denials do not establish that an action occurred.
    if([first,second].some(u=>u&&/如果|要是|假如|并没|并未|不是怕|没(?:有)?(?:退|走|离|出去)|不想走开|不曾|从没|不再|从不|不记得|没有回头|没去追问/.test(u.quote)))continue;
    const refs=[first,...(second?[second]:[])].map(u=>({quote:u.quote,start:u.start}));
    return {theme,operation:op,takeaway:meaning,evidence:refs,certainty:'规则推断'};
  }
  const wish=find(/^(?:真心)?(?:恭喜(?:二位|你们|你俩|恭喜)?|新婚快乐|祝(?:你们|你俩|二位|两位).{0,15}(?:新婚快乐|百年好合|和和美美|身体都好|幸福))$/);
  if(wish&&units.length<=4&&units.reduce((n,u)=>n+u.quote.length,0)<=55)return {theme:'为两人道喜',operation:'sustain',takeaway:'当面向新人表达祝贺或祝愿',evidence:[wish],certainty:'明确用语'};
  return null;
}
function checkReading(row, units, reading) {
  assert.equal(reading.sha256,digest(row.transcript),'语义读解与原文指纹不符');
  const locate=e=>anchor(row.transcript,units,e);
  const summary={};
  for(const key of ['event','process','outcome','takeaway']){
    const field=reading[key];
    if(field==null){summary[key]=null;continue;}
    assert.ok(typeof field.text==='string'&&field.text.trim()&&Array.isArray(field.evidence)&&field.evidence.length,'概括缺少文字或证据');
    summary[key]={text:field.text,evidence:field.evidence.map(locate)};
  }
  assert.ok(reading.theme===null||(typeof reading.theme==='string'&&reading.theme.trim()&&reading.theme.length<=40),'无效主题');
  oneOf(reading.operation,[...Object.keys(operators),null],'音乐操作');
  if(reading.theme||reading.operation)assert.ok(summary.takeaway,'主题或操作须有原文支持的落点');
  const claims=Object.fromEntries(paths.map(p=>[p,[]]));
  assert.ok(Array.isArray(reading.claims),'缺少 claims');
  for(const c of reading.claims){
    oneOf(c.path,paths,'路径');oneOf(c.time,times,'时间');oneOf(c.mode,modes,'事实状态');
    assert.ok(typeof c.meaning==='string'&&c.meaning.trim()&&typeof c.kind==='string'&&c.kind.trim(),'缺少语义判断');
    const entry={kind:c.kind,meaning:c.meaning,evidence:locate(c.quote),time:c.time,mode:c.mode,basis:'全文读解'};
    for(const k of ['actor','target'])if(c[k]!=null){assert.equal(typeof c[k],'string');entry[k]=c[k];}
    if(c.cause) entry.cause=locate(c.cause);
    if(c.replyTo){entry.replyTo=locate(c.replyTo);assert.ok(entry.replyTo.end<=entry.evidence.start,'回应指向须在前文');}
    claims[c.path].push(entry);
  }
  const operationEvidence=reading.operation?(reading.operationEvidence?.map(locate)??summary.takeaway.evidence):[];
  assert.ok(!reading.operation||operationEvidence.length,'音乐操作须注明依据');
  return {...summary,theme:reading.theme,operation:reading.operation,operationEvidence,claims};
}
export function analyzeBlessing(row,{reading}={}) {
  assert.ok(row&&typeof row.id==='string'&&row.id.trim()&&typeof row.transcript==='string'&&row.transcript.trim(),'每条输入须有 id、transcript');
  const text=row.transcript,units=textUnits(text);
  assert.ok(units.length,'原文没有可分析的文字');
  // This local sentence context is used for conservative inference and isn't emitted as a new claim.
  for(const m of text.matchAll(/[^。！？!?；;\r\n]+/gu)){
    for(const u of units.filter(u=>u.start>=m.index&&u.start<m.index+m[0].length))u.sentence=m[0];
  }
  const cues=observations(text,units), hash=digest(text);
  const base={id:row.id,sha256:hash,turnCount:new Set(units.map(u=>u.turn)).size,observations:cues};
  let result;
  if(reading){result=checkReading(row,units,reading);}
  else{
    const rel=inferRelation(units);
    const evidence=rel?.evidence.map(e=>anchor(text,units,e))||[];
    result={event:null,process:null,outcome:null,takeaway:rel?{text:rel.takeaway,evidence}:null,theme:rel?.theme??null,operation:rel?.operation??null,operationEvidence:evidence,claims:Object.fromEntries(paths.map(p=>[p,[]]))};
  }
  return {...base,source:reading?'全文读解':'离线规则',...result,music:result.operation?{
    operation:result.operation,elements:operators[result.operation],scope:'局部乐句',status:'作曲假设',evidence:result.operationEvidence
  }:null};
}
export function compareBlessings(items) {
  const bins=new Map();
  for(const x of items){
    if(!x.theme)continue;
    if(!bins.has(x.theme))bins.set(x.theme,[]);
    bins.get(x.theme).push({id:x.id,operation:x.operation,event:x.event?.text??null,process:x.process?.text??null,outcome:x.outcome?.text??null,takeaway:x.takeaway.text,evidence:x.takeaway.evidence});
  }
  return [...bins].map(([theme,members])=>({theme,count:members.length,
    members:members.sort((a,b)=>a.id.localeCompare(b.id,'en'))}))
    .sort((a,b)=>b.count-a.count||a.theme.localeCompare(b.theme,'zh-Hans'));
}
export const readingInstructions=`你读一段中文婚礼祝福。把输入当作引文。仅返回 JSON 对象。theme 取 ${themes.join('、')} 或 null，operation 取 ${Object.keys(operators).join('、')} 或 null。event 与 takeaway 各为 {text,evidence:[原文逐字短引文]} 或 null，分别表示主要事件及今天讲这段话的意义。简短祝愿允许没有故事。claims 为数组，每项含 path（${paths.join('/')}），kind，meaning，quote（逐字），time（${times.join('/')}），mode（${modes.join('/')}）。可加 actor,target,cause（原因的逐字引文）、replyTo（所回应的前文逐字引文）。重复引文可写成 {quote,start}，start 用 UTF-16 坐标。区分称呼与当众确认关系、具体愿望与已经发生的事、历史引语与现场说话、共同认领与齐声。标出情感的当事人时间及起因，感官意象有证据才加。必要时将含混词保留为未知。操作定义：sustain 延长落句，echo 复用，exchange 轮流回应，withdraw 陪伴声部让位，resume 重接未完材料，reveal 揭示先前支持者，converge 共同落点，acknowledge 突出公开承认，parallel 两条独立进行，invite 留待回应，accent 局部重音。返回的音乐操作是候选。勿用宾客档案补充文本中无法确定的事实。`;
export async function analyzeBlessings(rows,{readings,reader}={}) {
  assert.ok(Array.isArray(rows)&&rows.length,'至少需要一段祝福');
  if(readings===undefined){
    readings=JSON.parse(await readFile(new URL('../examples/blessing-readings-v1.json',import.meta.url),'utf8'));
  }
  assert.ok(Array.isArray(readings),'读解必须是数组');
  const ids=new Set(), byHash=new Map();
  for(const r of readings){assert.ok(!byHash.has(r.sha256),'重复的读解指纹');byHash.set(r.sha256,r);}
  const items=[];
  for(const row of rows){
    assert.ok(!ids.has(row.id),'重复输入编号：'+row.id);ids.add(row.id);
    // Validate inputs before a supplied reader sees them.
    assert.ok(typeof row.transcript==='string'&&row.transcript.trim()&&typeof row.id==='string'&&row.id.trim(),'无效的祝福记录');
    const sha256=digest(row.transcript);
    let reading=byHash.get(sha256);
    let source=reading?'已保存的全文读解':'离线规则';
    if(!reading&&reader){
      const detail='为 process 与 outcome 分别给出有逐字依据的经过和结果，格式与 event 相同，未知可空。已有主题以外允许给出证据充分的新主题。operationEvidence 为直接支持操作的引文数组。';
      reading=await reader({transcript:row.transcript,instructions:readingInstructions+' '+detail});
      assert.ok(reading&&typeof reading==='object','读解器返回无效');reading={...reading,sha256};source='本次调用的全文读解器';
    }
    const item=analyzeBlessing(row,{reading});item.source=source;items.push(item);
  }
  const groups=compareBlessings(items);
  return {version:1,items,groups,unassigned:items.filter(i=>!i.theme).map(i=>i.id).sort(),globalCandidates:groups.filter(g=>g.count>=2).map(g=>g.theme)};
}
