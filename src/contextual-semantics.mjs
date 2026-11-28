import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { anchor, digest, operators, paths, textUnits } from './semantic-evidence.mjs';
import { selectTexts } from './text-selection.mjs';
import { addressCues, literalDetails, speakerStatements, speechScope } from './speech-evidence.mjs';

// These rules flag explicit Chinese expressions. Free-form interpretations use the same evidence contract.
const expressions = [
  {theme:'婚礼祝愿', path:'intent', operation:'sustain', tags:['祝愿','祝福','道喜'], pattern:/^(?:(?:真心)?(?:祝|愿)(?:你们(?:俩|两位)?|你俩|两位|二位|大家)?\s*)?(?:新婚快乐|百年好合|白头偕老|永结同心|永远幸福|幸福美满)(?:啊|呀|啦|哦|噢)?$/u},
  {theme:'当面表达喜悦', path:'emotion', operation:'acknowledge', tags:['喜悦','高兴','开心'], pattern:/^我(?:今天|现在)?(?:真|特别|很|由衷地)?(?:替你们|为你们|替你俩)?(?:高兴|开心)(?:呀|啊|了)?$/u},
  {theme:'感谢', path:'intent', operation:'acknowledge', tags:['感谢','感恩','致谢','答谢'], pattern:/^(?:我(?:们)?(?:最想|想|要|特别|真的|真心|一直)?|也|真心|特别|最想)?(?:谢谢|多谢|感谢|向.{1,10}致谢)/u},
  {theme:'重温往事', path:'story', operation:'echo', tags:['回忆','回顾','纪念','记忆','重温'], pattern:/^(?:我(?:们)?(?:一直|还|至今|仍然)?记得|还记得|那一年|当年|第一次)/u},
  {theme:'发出邀请', path:'intent', operation:'invite', tags:['邀约','邀请','相约','重聚','再会'], pattern:/^(?:欢迎(?:大家|你们|你|各位)|(?:下次|明年|下回|改天).{0,12}(?:一起|一块|再来|再聚|再见)|我(?:们)?邀请)/u},
  {theme:'交接', path:'story', operation:'exchange', tags:['交接','交棒','交班','接班','传承'], pattern:/(?:我把|我们把|把).{1,14}(?:交给|递给|移交给)|^(?:我来接班|我们接过|我接过)/u},
  {theme:'告别', path:'intent', operation:'sustain', tags:['告别','送别','惜别','道别'], pattern:/^(?:我们)?(?:就此|在这里|今天)?(?:告别|说声再见|说再见|道一声珍重)|^后会有期/u},
  {theme:'彼此回应', path:'dialogue', operation:'resume', tags:['倾听','回应','接话','对话'], pattern:/(?:又|还|再|随后)(?:接着问|回头问|接着说|接起了.{0,5}话)/u},
  {theme:'共同完成', path:'story', operation:'converge', tags:['团结','共同','协作','集合','会合'], pattern:/(?:我们|大家|两组人)(?:终于|一起|共同|一同).{0,5}(?:完成|汇合|会合|合上|唱完|拼好)/u},
  {theme:'期待未来', path:'intent', operation:'invite', tags:['希望','期待','展望','未来','祝愿','祝福'], pattern:/^(?:我(?:们)?(?:真心)?希望|希望|我盼着|愿(?:你|我们|大家|每)|祝(?:你|各位|大家))/u},
  {theme:'心情释然', path:'emotion', operation:'sustain', tags:['释然','安心','放心','宽慰'], pattern:/(?:我|我们|心里)(?:才|总算|终于|一下子).{0,3}(?:放心|安心|松了口气|踏实)/u},
  {theme:'现场的声音', path:'imagery', operation:'accent', tags:['声音','声景','听觉','声响','记录现场'], pattern:/(?:钟声|铃声|汽笛|哨声|脚步声|雨声|咔哒|叮铃)/u}
];
const band = (value, name) => {
  const data = typeof value === 'string' ? {name:value} : value;
  assert.ok(typeof data?.name === 'string' && data.name.trim(), name + '须提供名称');
  for (const field of ['description','audience']) {
    assert.ok(data[field] === undefined || typeof data[field] === 'string', field+' 须为文本');
  }
  const focus = data.focus ?? [];
  assert.ok(Array.isArray(focus) && focus.every(f => typeof f === 'string' && f.trim()), 'focus 须为有优先顺序的词组数组');
  return {name:data.name.trim(),description:data.description ?? '',audience:data.audience ?? '',focus:[...focus]};
};
export function weddingContext(selection = {mode:'random',count:[28,32]}) {
  return {scene:'婚礼',purpose:'祝福',selection,profile:'wedding'};
}

function ruleElements(row, units) {
  const elements = [];
  for (const rule of expressions) {
    const evidence = [];
    for (const unit of units) {
      if (!rule.pattern.test(unit.quote) || speechScope(row.text,unit)!=='direct') continue;
      // A bare verb in negated, quoted or counterfactual material cannot establish a present action.
      const before = row.text.slice(0,unit.start).split(/[。！？!?；;\n]/u).at(-1);
      if (['imagery','story','emotion'].includes(rule.path) &&
          /(?:希望|盼望|但愿|祝愿|祝你|愿你|将来能|要能|不知道(?:会不会|有没有))/.test(before+unit.quote))continue;
      if (rule.path==='imagery' && /(?:没有|没听到|没响|没有响|想象中|好像有|会不会有)/.test(unit.quote))continue;
      if (/假如|如果|要是|要不是|并非|说过[：:]|原话是[：:]/u.test(before + unit.quote) ||
          /没(?:有)?(?:把|交给|递给|听见|听到)|不打算|并未|并没|不是|不曾|不会|别以为/u.test(unit.quote)) continue;
      evidence.push(anchor(row.text,units,unit));
    }
    if (evidence.length) elements.push({theme:rule.theme, path:rule.path, tags:rule.tags, operation:rule.operation,
      meaning:evidence[0].quote, evidence, source:'显式文字线索'});
  }
  return elements;
}

const extractPrompt = `从原文中抽取可独立引用的事件、表达意图、情感、回应或意象。逐项保留证据。不得补写人物故事或假设仪式目的。
只返回 {"elements":[...]}。每项含 theme（开放主题）、meaning、path（${paths.join('/')}）、tags（简短概念数组）、evidence（逐字引文数组，同一引文重复时给 {quote,start}，start 为 UTF-16 偏移）。可用 fieldEvidence 保存 actor、target、time、mode、cause、replyTo 的逐字原文；前四项须在主引文内。缺少依据就省略。用原文代词。只将称呼记录为称呼，不推定说话人的亲属关系、性别或人数。
可提议 operation：echo 呼应再现，exchange 交换，withdraw 让位，resume 接续，reveal 揭示，converge 会合，parallel 并行，acknowledge 突出确认，invite 开放回应，sustain 延长收束，accent 局部重音；没有合适操作写 null。区分愿望、事实、否定、引语，保留不确定性。没有依据时返回空数组。`;

function checkedElements(row, units, result) {
  assert.ok(Array.isArray(result?.elements),'读解结果须包含 elements');
  return result.elements.map(e => {
    assert.ok(typeof e.theme==='string' && e.theme.trim() && typeof e.meaning==='string' && e.meaning.trim(), '缺少主题或释义');
    assert.ok(paths.includes(e.path) && Array.isArray(e.tags) && e.tags.every(t=>typeof t==='string' && t.trim()), '无效的路径或标签');
    assert.ok(e.operation == null || Object.hasOwn(operators,e.operation),'未定义的作曲操作');
    assert.ok(Array.isArray(e.evidence) && e.evidence.length, '缺少证据');
    const item={theme:e.theme.trim(),meaning:e.meaning,path:e.path,tags:[...e.tags],
      evidence:e.evidence.map(q=>anchor(row.text,units,q)),operation:e.operation ?? null,source:'全文读解'};
    item.fieldEvidence=literalDetails(row.text,units,e,item.evidence);
    for(const key of ['actor','target','time','mode']){
      if(item.fieldEvidence[key])item[key]=item.fieldEvidence[key].quote;
    }
    return item;
  });
}

// Check entailment against the original words, without access to the brief, roles, or score.
async function reviewInterpretations(row, elements, verify) {
  if(!elements.length)return {accepted:[],held:[]};
  const candidates=elements.map((e,index)=>({index,theme:e.theme,meaning:e.meaning,tags:e.tags,
    excerpts:e.evidence,fieldEvidence:e.fieldEvidence}));
  const instructions='逐项判断候选解释的主题、释义、概念标签、字段归属、因果与接话，是否由所引原句在完整上下文的含义支持。引文真实并不自动支持解释。若存在无据身份、把称谓当自报、愿望当事实、转述当亲历、否定当肯定、前后相邻当因果或合说当齐声，标 unsupported。多义且无法决定标 uncertain。逐项只返回 {"reviews":[{"index":0,"verdict":"supported|uncertain|unsupported","reason":"中文理由"}]}。';
  const answer=await verify({stage:'verify',instructions,transcript:JSON.stringify({text:row.text,candidates})});
  assert.ok(Array.isArray(answer?.reviews)&&answer.reviews.length===elements.length,'语义核对器须逐项返回证据判定');
  const accepted=[],held=[],seen=new Set();
  for(const v of answer.reviews){
    assert.ok(Number.isInteger(v.index)&&v.index>=0&&v.index<elements.length&&!seen.has(v.index),'证据判定编号无效');
    assert.ok(['supported','uncertain','unsupported'].includes(v.verdict)&&typeof v.reason==='string'&&v.reason.trim(),'证据判定无效');
    seen.add(v.index);
  }
  for(const v of [...answer.reviews].sort((a,b)=>a.index-b.index)){
    const item={...elements[v.index],evidenceReview:{verdict:v.verdict,reason:v.reason}};
    if(v.verdict==='supported')accepted.push(item);
    else held.push(item);
  }
  return {accepted,held};
}

function priority(element, context) {
  const labels=[element.theme,...element.tags,...(element.contextTags??[])].map(s=>s.toLowerCase());
  const text=[element.meaning,...element.evidence.map(e=>e.quote)].join(' ').toLowerCase();
  const focus=context.focus.map(s=>s.toLowerCase());
  // Explicit priorities run from left to right; name and description provide lower-priority cues.
  const matches = focus.findIndex(f=>labels.some(t=>t.includes(f)||f.includes(t))||text.includes(f));
  if(matches>=0) return {rank:focus.length-matches+1,match:context.focus[matches]};
  const brief=[context.name,context.description,context.audience].join(' ').toLowerCase();
  const hit=labels.find(t=>t.length>=2 && brief.includes(t));
  return {rank:hit?1:0,match:hit??null};
}

async function weddingMaterial(rows) {
  const {analyzeBlessing}=await import('./blessing-semantics.mjs');
  const saved=JSON.parse(await readFile(new URL('../examples/blessing-readings-v1.json',import.meta.url),'utf8'));
  const byHash=new Map(saved.map(r=>[r.sha256,r]));
  const result=new Map();
  for(const row of rows){
    const reading=byHash.get(digest(row.text));
    if(!reading)continue;
    const old=analyzeBlessing({id:row.id,transcript:row.text},{reading});
    if(!old.music)continue;
    result.set(row.id,{theme:old.theme,path:old.event?'story':'intent',tags:[old.theme],contextTags:['祝福'],meaning:old.takeaway.text,
      evidence:old.takeaway.evidence,operation:old.operation,source:'婚礼题库读解',details:{
        event:old.event,process:old.process,outcome:old.outcome,claims:old.claims
      }});
  }
  return result;
}

async function arrangeWithReader(reader, items, scene, purpose) {
  const candidates=items.filter(i=>i.elements.some(e=>e.operation)).map(i=>({id:i.id,elements:i.elements
    .filter(e=>e.operation).map(e=>({ref:e.ref,meaning:e.meaning,theme:e.theme,quotes:e.evidence.map(q=>q.quote)}))}));
  if(!candidates.length)return null;
  const prompt='按创作场景、受众、目的与优先项，从每条已有候选中选择最贴合的一个，用其 ref；不适合时选 null。不得新造事实或候选。只返回 {"choices":[{"id":"文本编号","ref":数字或null,"reason":"选择理由"}]}，每份所列文本恰好一次。另给 hookId，写出最适合作副歌核心的一个已选文本 id，或 null。';
  const answer=await reader({stage:'arrange',instructions:prompt,transcript:JSON.stringify({scene,purpose,candidates})});
  assert.ok(Array.isArray(answer?.choices) && answer.choices.length===candidates.length,'编排选择数目不符');
  const byId=new Map(answer.choices.map(c=>[c.id,c]));
  for(const {id,elements} of candidates){
    const choice=byId.get(id);
    assert.ok(choice && (choice.ref===null || elements.some(e=>e.ref===choice.ref)) && typeof choice.reason==='string' && choice.reason.trim(),'编排引用无效');
    const item=items.find(i=>i.id===id);
    item.selected=choice.ref;item.choiceReason=choice.reason;item.selectionSource='全文语境读解';
  }
  if(answer.hookId!=null){
    assert.ok(byId.has(answer.hookId)&&byId.get(answer.hookId).ref!==null,'副歌引用须为已选素材');
  }
  return answer.hookId??null;
}

/** Text facts are extracted independently of the brief; the brief ranks the supported candidates. */
export async function analyzeTexts(inputs, config, {reader,verify=reader}={}) {
  const scene=band(config?.scene,'场景'), purpose=band(config?.purpose,'目的');
  const profile=config.profile ?? (['婚礼','婚礼现场','婚宴'].includes(scene.name)?'wedding':'general');
  assert.ok(['general','wedding'].includes(profile),'可省略 profile，婚礼题库专用配置为 wedding');
  const {rows,audit}=selectTexts(inputs,config.selection);
  const legacy=profile==='wedding' && rows.length ? await weddingMaterial(rows) : new Map();
  const items=[];
  for(const row of rows){
    const units=textUnits(row.text);
    const {accepted:material,held}=reader
      ? await reviewInterpretations(row,checkedElements(row,units,await reader({stage:'extract',transcript:row.text,instructions:extractPrompt})),verify)
      : {accepted:ruleElements(row,units),held:[]};
    if(legacy.has(row.id))material.unshift(legacy.get(row.id));
    const elements=material.map((e,ref)=>({...e,ref,
      semanticBasis:e.source==='显式文字线索'?'直接用语':'原文支持的解释',
      operationBasis:e.operation?'作曲假设':null,purpose:priority(e,purpose),scene:priority(e,scene)}));
    const eligible=elements.filter(e=>e.operation).sort((a,b)=>b.purpose.rank-a.purpose.rank ||
      b.scene.rank-a.scene.rank || a.ref-b.ref);
    const top=eligible[0];
    items.push({id:row.id,text:row.text,roles:row.roles,roleSource:row.roles.length?'输入附带的标签':null,
      selfReports:speakerStatements(row.text,units),addressCues:addressCues(row.text,units),
      elements,held,selected:top?.ref??null,
      selectionSource:'透明优先规则',choiceReason:top ? (top.purpose.match || top.scene.match ?
        [top.purpose.match,top.scene.match].filter(Boolean).join('、') : '无语境词命中，采用首个有文本依据的候选') : '没有有证据的可编谱候选'});
  }
  const hookId=reader?await arrangeWithReader(reader,items,scene,purpose):null;
  return {version:'2.1',scene,purpose,profile,hookId,selection:audit,items};
}
