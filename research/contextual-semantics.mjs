import { directFrame, uncertainIntent, intentFrame, isReunion, allowSpan } from './intent-frames.mjs';
import { interactionScopes } from './intent-boundaries.mjs';
import { scopeVeto } from './discourse-scope.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { anchor, digest, operators, paths, textUnits } from '../src/semantic-evidence.mjs';
import { selectTexts } from '../src/text-selection.mjs';
import { addressCues, literalDetails, speakerStatements, speechScope } from './speech-evidence.mjs';

// These rules flag explicit Chinese expressions. Free-form interpretations use the same evidence contract.
const expressions = [
  {theme:'毕业祝愿', path:'intent', operation:'sustain', tags:['祝愿','祝贺'], pattern:/^(?:祝(?:大家|各位|你们))?毕业快乐[啊呀啦]*$/u},
  {theme:'婚礼祝愿', path:'intent', operation:'sustain', tags:['祝愿','祝福','道喜'], pattern:/^(?:(?:真心)?(?:祝|愿)(?:你们(?:俩|两位)?|你俩|两位|二位|大家)?\s*)?(?:新婚快乐|百年好合|白头偕老|永结同心|永远幸福|幸福美满)(?:啊|呀|啦|哦|噢)?$/u},
  {theme:'当面表达喜悦', path:'emotion', operation:'acknowledge', tags:['喜悦','高兴','开心'], pattern:/^我(?:今天|现在)?(?:真|特别|很|由衷地)?(?:替你们|为你们|替你俩)?(?:高兴|开心)(?:呀|啊|了)?$/u},
  {theme:'感谢', path:'intent', operation:'acknowledge', tags:['感谢','感恩','致谢','答谢'], pattern:/^(?:我(?:们)?(?:最想|想|要|特别|真的|真心|一直)?|也|真心|特别|最想)?(?:谢谢|多谢|感谢|向.{1,10}致谢)/u},
  {theme:'重温往事', path:'story', operation:'echo', tags:['回忆','回顾','纪念','记忆','重温'], pattern:/^(?:我(?:们)?(?:一直|还|至今|仍然)?记得|还记得|那一年|当年|第一次)/u},
  {theme:'发出邀请', path:'intent', operation:'invite', tags:['邀约','邀请','相约','重聚','再会'], pattern:/^(?:欢迎(?:大家|你们|你|各位)|(?:下次|明年|下回|改天).{0,12}(?:一起|一块|再来|再聚|再见)|我(?:们)?邀请)/u},
  {theme:'交接', path:'story', operation:'exchange', tags:['交接','交棒','交班','接班','传承'], pattern:/(?:我把|我们把|把).{1,14}(?:交给|递给|移交给)|^(?:我来接班|我们接过|我接过)/u},
  {theme:'告别', path:'intent', operation:'sustain', tags:['告别','送别','惜别','道别'], pattern:/^(?:我们)?(?:就此|在这里|今天)?(?:告别|说声再见|说再见|道一声珍重)|^后会有期/u},
  {theme:'彼此回应', path:'dialogue', operation:'resume', tags:['倾听','回应','接话','对话'], pattern:/^(?:我们一问一答|我答一句|我接着回答)$|(?:又|还|再|随后)(?:接着问|回头问|接着说|接起了.{0,5}话)/u},
  {theme:'共同完成', path:'story', operation:'converge', tags:['团结','共同','协作','集合','会合'], pattern:/(?:我们|大家|两组人)(?:终于|一起|共同|一同).{0,5}(?:完成|汇合|会合|合上|唱完|拼好)/u},
  {theme:'期待未来', path:'intent', operation:'invite', tags:['希望','期待','展望','未来','祝愿','祝福'], pattern:/^(?:我(?:们)?(?:真心)?希望|希望|我盼着|愿(?:你|我们|大家|每)|祝(?:你|各位|大家))/u},
  {theme:'心情释然', path:'emotion', operation:'sustain', tags:['释然','安心','放心','宽慰'], pattern:/(?:我|我们|心里)(?:才|总算|终于|一下子).{0,3}(?:放心|安心|松了口气|踏实)/u},
  {theme:'现场的声音', path:'imagery', operation:'accent', tags:['声音','声景','听觉','声响','记录现场'], pattern:/(?:钟声|铃声|汽笛|哨声|脚步声|雨声|咔哒|叮铃)/u}
];
// Research-only additions keep existing scored arrangements reproducible.
const blessingExpressions = [
  {theme:'问候与祝愿',path:'intent',operation:'sustain',tags:['祝福','祝愿'],
    pattern:/^(?:(?:真心)?祝(?:你们|大家|各位|你|您)?|愿(?:你们|大家|各位|你|您))?(?:生日快乐|节日快乐|新年快乐|一路顺风|早日康复|考试顺利|旅途愉快|乔迁之喜|万事如意)[啊呀啦]*$/u},
  {theme:'一路相伴',path:'story',operation:'echo',tags:['回忆','相伴'],
    pattern:/^(?:(?:我们|咱们)?这么多年|这些年)(?:我们|咱们)?(?:都)?一起(?:熬过来|走过来|走过|撑过来)了?$/u},
  {theme:'关怀叮嘱',path:'intent',operation:'resume',tags:['牵挂','关怀','叮嘱'],
    pattern:/^(?:(?:往后|以后|到了那边|也|你|要|请|一定要|可要|记得|别忘了))*?(?:累了就(?:回家|回来)吃饭|照顾好?自己|给我打(?:个)?电话|常联系|常回家看看)(?:吧|啊|呀|哦)?$/u},
  {theme:'面向未来的祝愿',path:'intent',operation:'sustain',tags:['祝愿','祝福'],
    pattern:/^(?:也|真心)?(?:祝愿?|愿|希望)(?:明天更好|幸福|陪伴长久|总有笑声)/u}
];
const band = (value, name) => {
  const data = typeof value === 'string' ? {name:value} : value;
  assert.ok(typeof data?.name === 'string' && data.name.trim(), name + '须提供名称');
  for (const field of ['description','audience']) {
    assert.ok(data[field] === undefined || typeof data[field] === 'string', field+' 须为文本');
  }
  const focus = data.focus ?? [];
  assert.ok(Array.isArray(focus) && focus.every(f => typeof f === 'string' && f.trim()), 'focus 须为有优先顺序的词组数组');
  assert.ok(data.id === undefined || (typeof data.id === 'string' && data.id.trim()), '语境 id 须为非空文本');
  const tags = data.tags ?? [];
  assert.ok(Array.isArray(tags) && tags.every(tag => typeof tag === 'string' && tag.trim()), '语境 tags 须为文本数组');
  return {name:data.name.trim(),description:data.description ?? '',audience:data.audience ?? '',focus:[...focus],
    ...(data.id === undefined ? {} : {id:data.id.trim()}), ...(tags.length ? {tags:[...tags]} : {})};
};
export function weddingContext(selection = {mode:'random',count:[28,32]}) {
  return {scene:'婚礼',purpose:'祝福',selection,profile:'wedding'};
}

function contextualFutureWishes(text, units) {
  const elements = [];
  for (const [index, next] of units.entries()) {
    const time = units[index - 1];
    if (!time || time.turn !== next.turn || !/^(?:以后|往后|未来|今后|将来)(?:的日子(?:里)?)?$/u.test(time.quote)) continue;
    if (!/^[，,]\s*$/u.test(text.slice(time.end,next.start)) ||
        speechScope(text,time) !== 'direct' || speechScope(text,next) !== 'direct') continue;
    const support = /^(?:.{1,12}时(?:候)?)?(?:也|总|仍|都会)?有人(?:(?:给|替|为)(?:你们|你|您)留(?:一)?盏(?:明)?灯|陪(?:你们|你|您)(?:说话|走一段路)|听(?:你们|你|您)说话)$/u;
    if (!support.test(next.quote) || scopeVeto(text,units,index-1,'wish') || scopeVeto(text,units,index,'wish')) continue;
    const span = anchor(text,units,{start:time.start,quote:text.slice(time.start,next.end)});
    elements.push({theme:'含蓄祝愿',path:'intent',tags:['祝愿','关怀'],operation:'sustain',blessingRole:'wish',
      meaning:span.quote,evidence:[span],source:'显式文字线索'});
  }
  return elements;
}

function ruleElements(row, units, research = false) {
  const elements = research ? contextualFutureWishes(row.text,units) : [];
  for (const rule of research ? [...expressions,...blessingExpressions] : expressions) {
    if (research && ['期待未来','发出邀请'].includes(rule.theme)) {
      for (const index of units.keys()) {
        const frame=intentFrame(row.text,units,index,rule);
        if (frame) elements.push(frame);
      }
      continue;
    }
    const evidence = [];
    for (const [index,unit] of units.entries()) {
      if (research && literalRoles.get(rule.theme)==='wish' && !directFrame(row.text,units,index)) continue;
      const role=rule.path==='dialogue' ? 'response' : literalRoles.get(rule.theme) ?? 'context';
      if (research && ((rule.path==='intent' && uncertainIntent(row.text,unit)) ||
          (role!=='context' && scopeVeto(row.text,units,index,role)))) continue;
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
  if (!research) return elements;
  // Use the longest contiguous direct wish when a formula and a fuller
  // optative share the same start. Retain the formula's thematic tags.
  const framed = new Map(elements.filter(e=>e.blessingRole==='wish' && e.fieldEvidence)
    .map(e=>[e.evidence[0].start,e]));
  return elements.flatMap(e=>{
    if (e.fieldEvidence || literalRoles.get(e.theme)!=='wish')return [e];
    const remaining=e.evidence.filter(span=>{
      const f=framed.get(span.start);
      if(!f || f.evidence[0].end<span.end)return true;
      f.tags=[...new Set([...f.tags,...e.tags])];
      if(f.evidence[0].end===span.end)f.theme=e.theme;
      return false;
    });
    return remaining.length?[{...e,evidence:remaining,meaning:remaining[0].quote}]:[];
  });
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
    assert.ok(e.blessingRole === undefined || blessingRoles.includes(e.blessingRole),'祝福片段作用无效');
    const item={...(e.blessingRole ? {blessingRole:e.blessingRole} : {}),theme:e.theme.trim(),meaning:e.meaning,path:e.path,tags:[...e.tags],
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
    excerpts:e.evidence,blessingRole:e.blessingRole,fieldEvidence:e.fieldEvidence}));
  const instructions='逐项判断候选解释的主题、释义、概念标签、字段归属、祝福片段作用、因果与接话，是否由所引原句在完整上下文的含义支持。引文真实并不自动支持解释。若存在无据身份、把称谓当自报、愿望当事实、转述当亲历、否定当肯定、前后相邻当因果或合说当齐声，标 unsupported。多义且无法决定标 uncertain。逐项只返回 {"reviews":[{"index":0,"verdict":"supported|uncertain|unsupported","reason":"中文理由"}]}。';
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

// Only direct, present event declarations or distinctive greetings establish a setting.
const sceneCues = [
  ['婚礼', /^今天是(?:我们(?:俩)?的|你们(?:俩)?的)婚礼$/u],
  ['毕业典礼', /^今天是(?:我们的|本届的?)?毕业典礼$/u],
  ['婚礼', /^欢迎(?:大家|各位)(?:来到|参加)(?:今天的|我们的|这场)?婚礼[啊呀啦]*$/u],
  ['毕业典礼', /^欢迎(?:大家|各位)(?:来到|参加)(?:本届|今天的|我们的)?毕业典礼[啊呀啦]*$/u],
  ['交接会', /^欢迎(?:大家|各位)(?:来到|参加)(?:今天的)?(?:社区|阅览室|社区阅览室)?交接会$/u],
  ['追思会', /^欢迎(?:大家|各位)(?:来到|参加)(?:今天的|这场)?追思会$/u]
];

function omittedContext(value) {
  return value == null || (typeof value === 'string' && !value.trim());
}

export function arrangementBrief(config) {
  const brief = {...config.music,...config.arrangement};
  const legacy = ['baseSpec','tracks','maxGroups','placements','protectedSections'].some(key => key in brief);
  assert.ok(!(legacy && (config.task==='blessing' || brief.research!==undefined)), '科研编排不支持既有整谱或传统编排选项');
  if (!legacy && brief.research === undefined && (config.task === 'blessing' || omittedContext(config.scene) || omittedContext(config.purpose)))
    return {...brief,research:{}};
  return brief;
}

function resolveBand(value, label, signals) {
  if (!omittedContext(value))
    return {...band(value,label), source:'user'};
  const names = [...new Set(signals.map(signal => signal.name))];
  const inferred = names.length === 1;
  const tags = inferred ? [...new Set(signals.flatMap(signal => signal.tags ?? []))] : [];
  return {...band({name:inferred ? names[0] : '未指定'+label,tags},label),
    source:inferred ? 'text' : 'unspecified', evidence:signals};
}

function inferScene(rows) {
  const signals = [];
  for (const {id,text} of rows) {
    const units = textUnits(text);
    for (const unit of units) {
      if (speechScope(text,unit) !== 'direct') continue;
      const prefix = text.slice(0,unit.start).split(/[。！？!?；;\n]/u).at(-1);
      if (/当年|那年|那次|去年|回忆|记得|假如|如果|并非|并不是|不要说|没说|明天|下次|转述|说过|举例/u.test(prefix)) continue;
      for (const [name,pattern] of sceneCues) {
        if (pattern.test(unit.quote)) signals.push({name,sourceId:id,...anchor(text,units,unit)});
      }
    }
  }
  return signals;
}

const blessingRoles = ['wish','care','memory','gratitude','invitation','context'];
const literalRoles = new Map([
  ['问候与祝愿','wish'],['毕业祝愿','wish'],['婚礼祝愿','wish'],['面向未来的祝愿','wish'],['关怀叮嘱','care'],
  ['一路相伴','memory'],['重温往事','memory'],['感谢','gratitude'],['发出邀请','invitation']
]);

function interpretRole(element) {
  if (element.blessingRole) return element.blessingRole;
  if (element.theme === '期待未来') {
    const goodWish = element.evidence.every(({quote}) =>
      !/交表|提交|打卡|填表|登记|参观|签到|倒霉|去死|不(?:再)?(?:幸福|平安|顺利|快乐|健康)/u.test(quote) &&
      /平安|顺遂|快乐|幸福|安康|顺利|健康|如愿|陪伴|彼此|好好|梦想|自在|从容|喜欢的地方|照亮|留一盏灯|留一盏明灯|一切都好|万事|顺心|顺风|安好|有光|得偿|越走越|前程|如意|所愿|美好|一路顺风/u.test(quote));
    return goodWish ? 'wish' : 'context';
  }
  return literalRoles.get(element.theme) ?? 'context';
}

function cleanSpan(text,units,span,role) {
  if (!text || text.slice(span.start,span.end) !== span.quote ||
      /�|<(?:unk|inaudible)>|被截断|听不清|无法识别|听不见的片段|inaudible/iu.test(span.quote)) return false;
  const covered = units.filter(unit=>unit.start < span.end && unit.end > span.start);
  if (['wish','invitation','care','gratitude'].includes(role) &&
      covered.some(unit=>scopeVeto(text,units,units.indexOf(unit),role))) return false;
  if (!covered.length || covered.some(unit=>!allowSpan(text,unit,role,span.quote) || unit.turn !== covered[0].turn)) return false;
  const prefix = text.slice(0,covered[0].start).split(/[。！？!?；;\n]/u).at(-1);
  return !/转述|说过|原话是|台词|假如|如果|举例/u.test(prefix) &&
    !(/当年|那次|去年/u.test(prefix) && /^(愿|祝|新婚快乐|毕业快乐)/u.test(span.quote)) &&
    !/(?:希望|愿|祝).{0,8}(?:倒霉|去死|不得好死|倒大霉)/u.test(span.quote);
}

function assessBlessing(item,scope) {
  const events = item.elements.flatMap(e=>e.scoreEvidence.map(quote=>({ref:e.ref,role:e.blessingRole,quote})));
  const contextualWish = e => item.elements[e.ref].theme === '含蓄祝愿';
  const direct = events.filter(e => e.role === 'wish' && !contextualWish(e));
  // The optional wedding archive contains full-transcript readings with cited spans.
  // Its provenance applies only to an exact text match, independently of the scene label.
  const archived = item.elements.find(e=>e.source === '婚礼题库读解' && e.archiveDigest &&
    typeof item.text === 'string' && e.archiveDigest === digest(item.text) && e.scoreEvidence.length);
  const archiveEvidence = archived ? events.filter(e=>e.ref === archived.ref) : [];
  const context = events.filter(e => e.role === 'wish' && contextualWish(e));
  for (const cue of events) {
    const reunion = cue.role === 'invitation' && isReunion(cue.quote.quote);
    if (cue.role !== 'care' && !reunion) continue;
    const support = events.find(e => scope(e.quote) === scope(cue.quote) && e.quote.start !== cue.quote.start &&
      ['memory','gratitude','care'].includes(e.role));
    if (support) context.push(support,cue);
  }
  const basis = [...direct,...context,...archiveEvidence];
  // Preserve independent source roles, even where an archived reading shares a start.
  const unique = new Map();
  for (const event of basis) {
    const key = [event.quote.turn,event.quote.start,event.role].join('/');
    if(!unique.has(key) || unique.get(key).quote.end < event.quote.end) unique.set(key,event);
  }
  const evidence = [...unique.values()].sort((a,b)=>a.quote.start-b.quote.start);
  const referents = basis.flatMap(({ref,quote}) => {
    const element = item.elements[ref];
    const target = element.fieldEvidence?.target?.quote ?? /^(?:也|真心)?(?:希望|祝愿?|愿)(你们俩|你们|大家|各位|你|我们)/u.exec(quote.quote)?.[1];
    return target ? [target] : [];
  });
  return {status:direct.length ? 'explicit' : context.length || archived ? 'contextual' : 'unconfirmed',
    basis:direct.length ? 'direct-excerpt' : archived ? 'archived-reading' : context.length ? 'same-turn-context' : 'insufficient',
    meaning:archived?.meaning ?? evidence.map(e=>e.quote.quote).join(' / '),evidence,targets:[...new Set(referents)],
    speakers:(item.selfReports ?? []).map(row => row.speaker),
    eventTopics:[...new Set(events.flatMap(e => /毕业快乐/u.test(e.quote.quote) ? ['毕业'] :
      /新婚快乐/u.test(e.quote.quote) ? ['新婚'] : []))]};
}

// In archived narratives a speaker can act out a past invitation.
// Require both a quoted-dialogue introduction and a reply in the story,
// bracketed by archive citations. An unanchored present offer stays eligible.
function enactedOffer(text,span,story) {
  if (!story || !story.evidence.some(q=>q.end<=span.start && q.turn===span.turn) ||
      !story.evidence.some(q=>q.start>=span.end && q.turn===span.turn)) return false;
  const lead=text.slice(0,span.start).split(/[。！？!?；;\n]/u).at(-1);
  const next=text.slice(span.end);
  return /(?:说|问|提议|建议|叫)(?:走|来|咱|我们|一起|去|不如|要不)[^。！？!?；;\n]{0,36}$/u.test(lead) &&
    /^[。！？!?；;]\s*(?:他|她|对方|人家)(?:却|还|就|又|马上|当时|也)?(?:说|问|嫌|笑|摇头|点头|拒绝|同意|答应|回答|回了|不肯)/u.test(next);
}

export function addBlessingRoles(item) {
  const units = textUnits(item.text ?? '');
  const scope=interactionScopes(item.text ?? '', units);
  const story=item.elements.find(e=>e.source==='婚礼题库读解' && e.path==='story' && e.archiveDigest===digest(item.text));
  const elements = item.elements.map(element => {
    const blessingRole = interpretRole(element);
    const scoreEvidence = element.evidence.filter(span=>cleanSpan(item.text,units,span,blessingRole) && scope(span)!==null &&
      !(blessingRole==='invitation' && element.source==='显式文字线索' && enactedOffer(item.text,span,story)));
    const operation = blessingRole === 'wish' ? 'sustain' :
      element.theme === '期待未来' && blessingRole === 'context' ? null : element.operation;
    return {...element,blessingRole,scoreEvidence,operation:scoreEvidence.length ? operation : null};
  });
  const updated = {...item,elements};
  const blessingIntent = assessBlessing(updated,scope);
  const turns = new Set(blessingIntent.evidence.map(e=>scope(e.quote)));
  if (turns.size) {
    for (const e of elements) {
      e.scoreEvidence = e.scoreEvidence.filter(span=>turns.has(scope(span)));
      if (!e.scoreEvidence.length) e.operation = null;
    }
  }
  for (const e of elements) {
    if (e.source==='显式文字线索' && e.scoreEvidence.length && e.evidence.length!==e.scoreEvidence.length)
      e.meaning=e.scoreEvidence[0].quote;
  }
  return {...updated,blessingIntent};
}

function priority(element, context) {
  if (context.source === 'unspecified') return {rank:0,match:null};
  const labels=[element.theme,...element.tags,...(element.contextTags??[])].map(s=>s.toLowerCase());
  const text=[element.meaning,...(element.scoreEvidence??element.evidence).map(e=>e.quote)].join(' ').toLowerCase();
  const focus=context.focus.map(s=>s.toLowerCase());
  // Explicit priorities run from left to right; name and description provide lower-priority cues.
  const matches = focus.findIndex(f=>labels.some(t=>t.includes(f)||f.includes(t))||text.includes(f));
  if(matches>=0) return {rank:focus.length-matches+1,match:context.focus[matches]};
  const brief=[context.name,context.description,context.audience,...(context.tags ?? [])].join(' ').toLowerCase();
  const hit=labels.find(t=>t.length>=2 && brief.includes(t));
  return {rank:hit?1:0,match:hit??null};
}

// Replay old research files from their accepted evidence; never promote a held reader verdict.
export function upgradeBlessingAnalysis(analysis) {
  if (analysis.blessingSchema === 1) return analysis;
  assert.ok(analysis.blessingSchema == null && !analysis.items.some(i=>i.blessingIntent || i.elements.some(e=>'scoreEvidence' in e)),
    '分析格式不完整或版本未知，请从原文重新分析');
  const items = analysis.items.map(item => {
    const updated = addBlessingRoles(item);
    if (item.selected !== null && !updated.elements[item.selected]?.operation)
      updated.selected = updated.elements.findIndex(e=>e.operation);
    if (updated.selected === -1) updated.selected = null;
    return updated;
  });
  const scene = analysis.scene.source === 'text' ?
    resolveBand(undefined,'场景',inferScene(items.filter(item=>typeof item.text === 'string'))) : analysis.scene;
  const upgraded = {...analysis,items,scene,arrangementMode:'research',blessingSchema:1,
    task:{name:'祝福器乐创作',source:'tool'},upgradeSource:'saved-evidence'};
  if (scene !== analysis.scene) {
    // Preserve the inferred provenance while refreshing the scene rank of old evidence.
    for (const item of items)
      item.elements = item.elements.map(element=>({...element,scene:priority(element,scene)}));
  }
  return upgraded;
}

/** Re-rank accepted evidence for a different commission without reinterpreting the text. */
export function retargetAnalysis(analysis, config = {}) {
  if (config.scene === undefined && config.purpose === undefined) return analysis;
  const scene = config.scene === undefined ? analysis.scene : resolveBand(config.scene, '场景', []);
  const purpose = config.purpose === undefined ? analysis.purpose : resolveBand(config.purpose, '目的', []);
  const items = analysis.items.map(item => {
    const elements = item.elements.map(element => ({...element, scene:priority(element, scene), purpose:priority(element, purpose)}));
    const reviewHeld = item.selected === null && item.selectionSource === '全文语境读解';
    const top = reviewHeld ? null : elements.filter(element => element.operation).sort((a,b) =>
      b.purpose.rank - a.purpose.rank || b.scene.rank - a.scene.rank || a.ref - b.ref)[0];
    return {...item, elements, selected:top?.ref ?? null,
      selectionSource:reviewHeld ? item.selectionSource : '语境重排',
      choiceReason:reviewHeld ? item.choiceReason : top ?
        [top.purpose.match, top.scene.match].filter(Boolean).join('、') || '按原候选顺序选取' : '无可用候选'};
  });
  return {...analysis, scene, purpose, items, hookId:null};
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
    result.set(row.id,{archiveDigest:reading.sha256,theme:old.theme,path:old.event?'story':'intent',tags:[old.theme],contextTags:['祝福'],meaning:old.takeaway.text,
      evidence:old.takeaway.evidence,operation:old.operation,source:'婚礼题库读解',details:{
        event:old.event,process:old.process,outcome:old.outcome,claims:old.claims
      }});
  }
  return result;
}

async function arrangeWithReader(reader, items, scene, purpose) {
  const candidates=items.filter(i=>i.elements.some(e=>e.operation)).map(i=>({id:i.id,elements:i.elements
    .filter(e=>e.operation).map(e=>({ref:e.ref,meaning:e.meaning,theme:e.theme,quotes:(e.scoreEvidence??e.evidence).map(q=>q.quote)}))}));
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
export async function analyzeTexts(inputs, config = {}, {reader,verify=reader}={}) {
  const {rows,audit}=selectTexts(inputs,config.selection);
  const missingScene = omittedContext(config.scene);
  const scene = resolveBand(config.scene,'场景',missingScene ? inferScene(rows) : []);
  const research = arrangementBrief(config).research !== undefined;
  const profile=config.profile ?? (!research && scene.source === 'user' && ['婚礼','婚礼现场','婚宴'].includes(scene.name)?'wedding':'general');
  assert.ok(['general','wedding'].includes(profile),'可省略 profile，婚礼题库专用配置为 wedding');
  const legacy=profile==='wedding' && rows.length ? await weddingMaterial(rows) : new Map();
  const readings=[];
  for(const row of rows){
    const units=textUnits(row.text);
    const {accepted:material,held}=reader
      ? await reviewInterpretations(row,checkedElements(row,units,await reader({stage:'extract',transcript:row.text,instructions:research ? extractPrompt+' 为片段标记 blessingRole: wish（祝愿）、care（关怀）、memory、gratitude、invitation 或 context。结合完整发言核验含蓄关怀，转述、事务通知不能充当直接祝福。' : extractPrompt})),verify)
      : {accepted:ruleElements(row,units,research),held:[]};
    if(legacy.has(row.id))material.unshift(legacy.get(row.id));
    readings.push({row,units,material,held});
  }
  const rawItems = readings.map(({row,units,material,held}) => {
    const elements=material.map((e,ref)=>({...e,ref,
      semanticBasis:e.source==='显式文字线索'?'直接用语':'原文支持的解释',
      operationBasis:e.operation?'作曲假设':null}));
    const base={id:row.id,text:row.text,...(research ? {sourceDigest:digest(row.text)} : {}),roles:row.roles,roleSource:row.roles.length?'输入附带的标签':null,
      selfReports:speakerStatements(row.text,units),addressCues:addressCues(row.text,units),elements,held};
    return research ? addBlessingRoles(base) : base;
  });
  const intents = rawItems.filter(item=>item.blessingIntent?.status !== 'unconfirmed')
    .flatMap(item=>item.elements.filter(e=>e.path === 'intent' && e.operation)
      .flatMap(e=>(e.scoreEvidence??e.evidence).map(span=>({name:e.theme,sourceId:item.id,tags:e.tags,...span}))));
  const purpose = resolveBand(config.purpose,'目的',intents);
  const items = rawItems.map(item => {
    const elements = item.elements.map(e=>({...e,purpose:priority(e,purpose),scene:priority(e,scene)}));
    const top = elements.filter(e=>e.operation).sort((a,b)=>b.purpose.rank-a.purpose.rank ||
      b.scene.rank-a.scene.rank || a.ref-b.ref)[0];
    return {...item,elements,selected:top?.ref??null,selectionSource:'透明优先规则',
      choiceReason:top ? [top.purpose.match,top.scene.match].filter(Boolean).join('、') ||
        '无语境词命中，采用首个有文本依据的候选' : '没有有证据的可编谱候选'};
  });
  const hookId=reader?await arrangeWithReader(reader,items,scene,purpose):null;
  return {version:research ? '2.2' : '2.1',scene,purpose,profile,hookId,selection:audit,items,...(research ? {arrangementMode:'research',task:{name:'祝福器乐创作',source:'tool'},blessingSchema:1} : {})};
}
