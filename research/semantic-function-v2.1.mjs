/**
 * 通用语义函数 V2.1 · 独立 ES 模块。已用 Node.js 24 验证。
 *
 * import { analyzeTexts, weddingContext } from './semantic-function-v2.1.mjs';
 * const result = await analyzeTexts(['祝你们新婚快乐！'], weddingContext({mode:'all'}));
 * const draw = await analyzeTexts(rows, {scene:'婚礼', purpose:'祝福',
 *   selection:{mode:'random', count:15, seed:'trial-01'}});
 * rows 允许使用字符串，或 {id?, text, roles?}。原题库的 transcript 字段同样受支持。
 * 场景和目的也可给出 {name, description?, audience?, focus?}。每段留言为一个抽样单位。
 * 已知婚礼原文按 SHA-256 匹配已保存的读解；其他文本默认采用保守的显式中文规则。
 * 如需对新文本做开放式读解，可注入 await analyzeTexts(rows, config, {reader, verify})。
 * createReader 是可选的调用端适配器。默认完全离线。
 * 返回 selection、items（含原文、证据、候选及取舍）、scene、purpose、profile、hookId。
 * 证据坐标为 JavaScript UTF-16 左闭右开。作曲入口为 planTextMusic(result)。
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';

/** Shared vocabulary and exact UTF-16 source spans for text-to-music interpretation. */

const digest = text => createHash('sha256').update(text, 'utf8').digest('hex');
const paths = ['intent', 'story', 'emotion', 'dialogue', 'imagery'];

const operators = {
  sustain:['M.句尾','R.名义时值'], echo:['M.动机变换','G.材料复用'], exchange:['V.材料分配','R.起音与休止'],
  withdraw:['V.进入退出','R.起音与休止'], resume:['V.进入退出','G.材料接续'],
  reveal:['V.角色','D.逐音力度','M.动机变换'], converge:['V.声部依赖','M.句尾'],
  acknowledge:['V.角色','R.起音与休止'], parallel:['V.声部依赖','R.名义时值'],
  invite:['F.收束','M.句尾'], accent:['I.发音与连接','R.起音与休止']
};

function textUnits(text) {
  const parts=[]; let turn=1, quoted=0, asciiQuote=false;
  // Start at every newline and preserve turn numbers without assuming speaker identity.
  for(const m of text.matchAll(/\r\n|\n|[^\r\n，,。！？!?；;：:“”‘’「」『』"]+|[“”‘’「」『』"]|[，,。！？!?；;：:]/gu)){
    const value=m[0];
    if(value.includes('\n')) {turn++;continue;}
    if(value==='"'){asciiQuote=!asciiQuote;continue;}
    if(/[“‘「『]/u.test(value)){quoted++;continue;}
    if(/[”’」』]/u.test(value)){quoted=Math.max(0,quoted-1);continue;}
    if(/^[，,。！？!?；;：:]$/u.test(value)||!value.trim())continue;
    const start=m.index+value.indexOf(value.trim());
    parts.push({quote:value.trim(),start,end:start+value.trim().length,turn,quoted:quoted>0||asciiQuote});
  }
  return parts;
}
function anchor(text,units,spec) {
  const quote=typeof spec==='string'?spec:spec?.quote;
  assert.ok(typeof quote==='string'&&quote.trim(),'缺少证据原句');
  const start=typeof spec==='object' && spec!==null && spec.start!==undefined?spec.start:text.indexOf(quote);
  if(typeof spec==='string'||spec.start===undefined)assert.equal(text.indexOf(quote,start+1),-1,'重复引文需指定 start：'+quote);
  assert.ok(Number.isSafeInteger(start)&&start>=0&&text.slice(start,start+quote.length)===quote,'引文不匹配：'+quote);
  const unit=units.find(u=>u.end>start&&u.start<start+quote.length);
  assert.ok(unit,'引文须包含文字');
  return {quote,start,end:start+quote.length,turn:unit.turn};
}

const isCount = n => Number.isSafeInteger(n) && n >= 0;
function fingerprint(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function randomSize(min, max, seed) {
  const width = BigInt(max - min + 1);
  const space = 1n << 64n;
  for (let attempt = 0; ; attempt++) {
    const n = BigInt('0x' + fingerprint('size', seed, attempt).slice(0, 16));
    if (n < space - space % width) return min + Number(n % width);
  }
}

/** One record is the sampling unit even if several people speak in it. */
function selectTexts(inputs, options = {}) {
  if (typeof inputs === 'string') inputs = [inputs];
  assert.ok(Array.isArray(inputs), 'texts 须为数组');
  assert.ok(options.rounds===undefined || options.rounds===1, '多轮抽取请调用 composeTextSeries');
  const {mode = options.count === undefined ? 'all' : 'random', count, roles, seed} = options;
  assert.ok(['all','random','first'].includes(mode), '抽取方式须为 all、random 或 first');
  assert.ok(!roles || (Array.isArray(roles) && roles.every(r => typeof r === 'string' && r.trim())), 'roles 须为身份数组');
  assert.ok(seed === undefined || typeof seed === 'string' || Number.isSafeInteger(seed), 'seed 须为字符串或整数');
  assert.ok(mode === 'random' || seed === undefined, 'seed 仅用于随机抽取');
  const ids = new Set();
  for (const row of inputs) {
    if (row?.id == null) continue;
    assert.ok(typeof row.id === 'string' && row.id.trim(), '已提供的文本编号须为非空字符串');
    assert.ok(!ids.has(row.id), '文本编号重复：' + row.id);
    ids.add(row.id);
  }
  const occurrences = new Map();
  const records = inputs.map(row => {
    const text = typeof row === 'string' ? row : row?.text ?? row?.transcript;
    assert.ok(typeof text === 'string' && text.trim(), '每段输入须有原文');
    let id = row.id;
    if (id == null) {
      const base = 'T-' + fingerprint('text',text).slice(0,20);
      let n = occurrences.get(base) ?? 0;
      do { n++; id = base + (n === 1 ? '' : '-' + n); } while (ids.has(id));
      occurrences.set(base,n);
      ids.add(id);
    }
    const recordRoles = row.roles ?? (row.role ? [row.role] : []);
    assert.ok(Array.isArray(recordRoles) && recordRoles.every(r => typeof r === 'string' && r.trim()), '文本角色须为字符串数组');
    return {id, text, roles:[...recordRoles]};
  });
  const eligible = roles?.length ? records.filter(r => r.roles.some(role => roles.includes(role))) : records;
  let low = eligible.length, high = eligible.length;
  if (mode === 'all') {
    assert.ok(count === undefined, '全选时无需指定数量');
  } else {
    [low,high] = Array.isArray(count) ? count : [count,count];
    assert.ok((!Array.isArray(count) || count.length === 2) && isCount(low) && isCount(high) && low <= high, '数量须为非负整数或 [最少,最多]');
    assert.ok(mode === 'random' || low === high, '范围数量采用随机模式');
  }
  let ordered = eligible, size = Math.min(high, eligible.length), usedSeed = null;
  if (mode === 'random') {
    usedSeed = String(seed ?? randomBytes(12).toString('hex'));
    size = randomSize(Math.min(low, eligible.length), size, usedSeed);
    // Hash-ranking keeps a draw independent of the order in which a corpus was supplied.
    ordered = eligible.map(r => ({r,rank:fingerprint('record',usedSeed,r.id)}))
      .sort((a,b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.r.id.localeCompare(b.r.id)).map(x => x.r);
  }
  const rows = ordered.slice(0,size);
  return {rows, audit:{mode,seed:usedSeed,requested:count ?? 'all',roles:roles ?? [],
    available:records.length,eligible:eligible.length,selected:rows.length,
    shortfall:Math.max(0,low-eligible.length),ids:rows.map(r => r.id)}};
}

// A clause can look like a first-person assertion while still being another person's words.
function speechScope(text, unit) {
  const before=text.slice(0,unit.start);
  const prefix=before.split(/[。！？!?；;\n]/u).at(-1);
  const rest=text.slice(unit.end).match(/^[^。！？!?；;\n]*/u)[0];
  const terminator=text[unit.end+rest.length];
  const clause=prefix+unit.quote;
  if(unit.quoted || /(?:说|喊|念|写道|转述|台词|原话)[：:]\s*$/u.test(before) ||
     /(?:他|她|他们|她们|有人|别人|对方|朋友|同事|爸|妈)(?:曾|也|还|当时|刚才)?(?:说|喊|问|写道|念道)[，,：:]/u.test(prefix) ||
     /(?:转述|代读|照着念|替.{1,8}(?:念|读)|(?:说|原话是|回复|打比方)[，,：:]|学.{0,4}说话)/u.test(prefix)) return 'reported';
  if(/要不是|假如|如果|假设|要是|想象|演一遍|扮演|假装|排练|台词|也许|说不定|以为|不确定/u.test(clause))return 'hypothetical';
  if(terminator==='？'||terminator==='?')return 'question';
  return 'direct';
}

// Match only a complete, explicit self-description. Retain the exact speaker-relative wording.
const selfIntroduction=/^(我(?:们)?)(?:是|作为)(.{1,32})$/u;
const mutualIntroduction=/^(我(?:们)?)和(新郎|新娘|你们俩|你|他|她)是(.{1,15})$/u;
const relationship=/^(?:(?:新郎|新娘|他|她|你|你们(?:俩|两个)?|两位)(?:的)?|你们俩共同的)?(?:大学|高中|初中|小学|幼儿园|以前的|多年的|曾经的|多年|老|亲|堂|表|小|大|远房|一起长大的){0,3}(?:室友|同桌|同学|同事|队友|邻居|朋友|发小|伴娘|伴郎|哥哥|姐姐|弟弟|妹妹|哥|姐|弟|妹|爸爸|妈妈|父亲|母亲|姑妈|舅舅|表亲|老师|学生|师兄|师姐|师弟|师妹)$/u;

function speakerStatements(text, units) {
  const declarations=[];
  for(const [index,u] of units.entries()) {
    const direct=selfIntroduction.exec(u.quote);
    const mutual=mutualIntroduction.exec(u.quote);
    const next=units[index+1];
    const introductoryRole=/^作为(.{1,32})$/u.exec(u.quote)?.[1];
    const nextSpeaker=next && /^[，,]\s*$/u.test(text.slice(u.end,next.start))
      && speechScope(text,next)==='direct' && /^(我们|我)/u.exec(next.quote)?.[0];
    const role=direct?.[2]??mutual?.[3]??(nextSpeaker?introductoryRole:null);
    if(!role || !relationship.test(role) || speechScope(text,u)!=='direct')continue;
    if(/(?:以前|那时候|当年|到时候|将来|以后)[，,：:]\s*$/u.test(text.slice(0,u.start)))continue;
    const citation=introductoryRole?{start:u.start,quote:text.slice(u.start,next.end)}:u;
    const declaration={speaker:direct?.[1]??mutual?.[1]??nextSpeaker,description:role,evidence:anchor(text,units,citation)};
    if(mutual)declaration.relativeTo=mutual[2];
    declarations.push(declaration);
  }
  return declarations.length?declarations:null;
}

function addressCues(text,units){
  const address=/^(?:哥|姐|爸|妈|兄弟|嫂子|姐夫|哥哥|姐姐|妹妹|弟弟|爸爸|妈妈|姑妈|舅舅|舅妈|爷爷|奶奶|外婆|外公|阿姨|叔叔|同桌|妹夫|闺女)$/u;
  return units.filter(u=>address.test(u.quote)&&speechScope(text,u)==='direct' &&
    /^[，,！!]/u.test(text.slice(u.end))).map(u=>anchor(text,units,u));
}

// Evidence-only fields use the words as spoken. E.g. “她” stays “她”, never an inferred kinship.
function literalDetails(text, units, candidate, refs) {
  const details={};
  for(const key of ['actor','target','time','mode','cause','replyTo']){
    const span=candidate.fieldEvidence?.[key];
    if(!span)continue;
    const cited=anchor(text,units,span);
    if(key==='replyTo'){
      if(!refs.some(q=>q.start>=cited.end))continue;
    }else if(key!=='cause'&&!refs.some(q=>q.start<=cited.start && q.end>=cited.end)){
      continue;
    }
    details[key]=cited;
  }
  return details;
}

const weddingAnalysis = (() => {
  /** Evidence-grounded Chinese wedding blessing analysis. Offsets use JS UTF-16 [start,end). */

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
  function analyzeBlessing(row,{reading}={}) {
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
  return { analyzeBlessing };
})();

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
function weddingContext(selection = {mode:'random',count:[28,32]}) {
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
    if (!support.test(next.quote)) continue;
    const span = anchor(text,units,{start:time.start,quote:text.slice(time.start,next.end)});
    elements.push({theme:'含蓄祝愿',path:'intent',tags:['祝愿','关怀'],operation:'sustain',blessingRole:'wish',
      meaning:span.quote,evidence:[span],source:'显式文字线索'});
  }
  return elements;
}

function ruleElements(row, units, research = false) {
  const elements = research ? contextualFutureWishes(row.text,units) : [];
  for (const rule of research ? [...expressions,...blessingExpressions] : expressions) {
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
    if (research && rule.theme === '期待未来') {
      for (const span of evidence) {
        const index = units.findIndex(unit=>unit.start === span.start);
        const next = units[index+1];
        if (next && next.turn === span.turn && /(?:后|时|以后|之后)$/u.test(span.quote) &&
            /^[，,]\s*$/u.test(row.text.slice(span.end,next.start)) && speechScope(row.text,next) === 'direct') {
          Object.assign(span,anchor(row.text,units,{start:span.start,quote:row.text.slice(span.start,next.end)}));
        }
        elements.push({theme:rule.theme,path:rule.path,tags:rule.tags,operation:rule.operation,
          meaning:span.quote,evidence:[span],source:'显式文字线索'});
      }
      continue;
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

function arrangementBrief(config) {
  const brief = {...config.music,...config.arrangement};
  const legacy = ['baseSpec','tracks','maxGroups','placements','protectedSections'].some(key => key in brief);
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

function cleanSpan(text,units,span) {
  if (!text || text.slice(span.start,span.end) !== span.quote ||
      /�|<(?:unk|inaudible)>|被截断|听不清|无法识别|听不见的片段|inaudible/iu.test(span.quote)) return false;
  const covered = units.filter(unit=>unit.start < span.end && unit.end > span.start);
  if (!covered.length || covered.some(unit=>speechScope(text,unit) !== 'direct' || unit.turn !== covered[0].turn)) return false;
  const prefix = text.slice(0,covered[0].start).split(/[。！？!?；;\n]/u).at(-1);
  return !/转述|说过|原话是|台词|假如|如果|举例/u.test(prefix) &&
    !(/当年|那次|去年/u.test(prefix) && /^(愿|祝|新婚快乐|毕业快乐)/u.test(span.quote)) &&
    !/(?:希望|愿|祝).{0,8}(?:倒霉|去死|不得好死|倒大霉)/u.test(span.quote);
}

function assessBlessing(item) {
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
    const reunion = cue.role === 'invitation' && /^(?:明年|下次|下回|改天).*?(?:回来|再来|再聚|重聚|再会|再见)/u.test(cue.quote.quote) &&
      !/开会|登记|交表|提交|签到|考勤/u.test(cue.quote.quote);
    if (cue.role !== 'care' && !reunion) continue;
    const support = events.find(e => e.quote.turn === cue.quote.turn && e.quote.start !== cue.quote.start &&
      ['memory','gratitude','care'].includes(e.role));
    if (support) context.push(support,cue);
  }
  const basis = [...direct,...context,...archiveEvidence];
  const evidence = [...new Map(basis.map(event => [event.quote.start,event])).values()].sort((a,b)=>a.quote.start-b.quote.start);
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

function addBlessingRoles(item) {
  const units = textUnits(item.text ?? '');
  const elements = item.elements.map(element => {
    const scoreEvidence = element.evidence.filter(span=>cleanSpan(item.text,units,span));
    const blessingRole = interpretRole(element);
    const operation = blessingRole === 'wish' ? 'sustain' :
      element.theme === '期待未来' && blessingRole === 'context' ? null : element.operation;
    return {...element,blessingRole,scoreEvidence,operation:scoreEvidence.length ? operation : null};
  });
  const updated = {...item,elements};
  const blessingIntent = assessBlessing(updated);
  const turns = new Set(blessingIntent.evidence.map(e=>e.quote.turn));
  if (turns.size) {
    for (const e of elements) {
      e.scoreEvidence = e.scoreEvidence.filter(span=>turns.has(span.turn));
      if (!e.scoreEvidence.length) e.operation = null;
    }
  }
  return {...updated,blessingIntent};
}

function priority(element, context) {
  if (context.source === 'unspecified') return {rank:0,match:null};
  const labels=[element.theme,...element.tags,...(element.contextTags??[])].map(s=>s.toLowerCase());
  const text=[element.meaning,...element.evidence.map(e=>e.quote)].join(' ').toLowerCase();
  const focus=context.focus.map(s=>s.toLowerCase());
  // Explicit priorities run from left to right; name and description provide lower-priority cues.
  const matches = focus.findIndex(f=>labels.some(t=>t.includes(f)||f.includes(t))||text.includes(f));
  if(matches>=0) return {rank:focus.length-matches+1,match:context.focus[matches]};
  const brief=[context.name,context.description,context.audience,...(context.tags ?? [])].join(' ').toLowerCase();
  const hit=labels.find(t=>t.length>=2 && brief.includes(t));
  return {rank:hit?1:0,match:hit??null};
}

// Replay old research files from their accepted evidence; never promote a held reader verdict.
function upgradeBlessingAnalysis(analysis) {
  if (analysis.blessingSchema === 1) return analysis;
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
function retargetAnalysis(analysis, config = {}) {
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
  const {analyzeBlessing}=weddingAnalysis;
  const saved=archivedWeddingReadings;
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
async function analyzeTexts(inputs, config = {}, {reader,verify=reader}={}) {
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
    const base={id:row.id,text:row.text,roles:row.roles,roleSource:row.roles.length?'输入附带的标签':null,
      selfReports:speakerStatements(row.text,units),addressCues:addressCues(row.text,units),elements,held};
    return research ? addBlessingRoles(base) : base;
  });
  const intents = rawItems.filter(item=>item.blessingIntent?.status !== 'unconfirmed')
    .flatMap(item=>item.elements.filter(e=>e.path === 'intent' && e.operation)
      .flatMap(e=>e.evidence.map(span=>({name:e.theme,sourceId:item.id,tags:e.tags,...span}))));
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

/** Optional adapter for a caller-chosen chat-completions endpoint with JSON object output. */
function createReader({url,model,token,request=fetch}){
  if(!url||!model)throw new Error('请设置完整请求地址和模型名称');
  const endpoint=new URL(url);
  const local=['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if(endpoint.protocol!=='https:'&&!(local&&endpoint.protocol==='http:'))throw new Error('远程读解服务须使用 HTTPS');
  return async ({transcript,instructions})=>{
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const result=await request(endpoint,{
      method:'POST',headers,signal:AbortSignal.timeout(90_000),
      body:JSON.stringify({model,messages:[{role:'system',content:instructions},
        {role:'user',content:JSON.stringify({transcript})}],response_format:{type:'json_object'}})
    });
    if(!result.ok)throw new Error('全文读解服务返回 HTTP '+result.status);
    const body=await result.json();
    const raw=body.choices?.[0]?.message?.content;
    if(typeof raw!=='string')throw new Error('全文读解服务未返回 JSON 文本');
    return JSON.parse(raw);
  };
}
function interpretText(input){
  const reader=createReader({url:process.env.TEXT_MUSIC_CHAT_URL,model:process.env.TEXT_MUSIC_MODEL,
    token:process.env.TEXT_MUSIC_CHAT_TOKEN});
  return reader(input);
}

// 已保存的模拟语料读解，以原文的 SHA-256 溯源。每行对应一条读解。
const archivedWeddingReadings = [
  {"id":"W001","sha256":"b4b359a767adbbe3ee872f067b7f3a731793e9b6136c271261f5838ac8899267","theme":"成为自己人","operation":"withdraw","event":{"text":"你俩一块儿回头了","evidence":[{"quote":"你俩一块儿回头了","start":11}]},"process":{"text":"旧同桌让位","evidence":[{"quote":"你俩一块儿回头了","start":11},{"quote":"坐一辈子的同桌","start":63},{"quote":"我这旧同桌挪个位","start":75}]},"outcome":{"text":"两种关系重新定位","evidence":[{"quote":"坐一辈子的同桌","start":63},{"quote":"我这旧同桌挪个位","start":75}]},"takeaway":{"text":"老同桌借挪位把一辈子的同桌这个位置交给新人","evidence":[{"quote":"你俩一块儿回头了","start":11},{"quote":"坐一辈子的同桌","start":63},{"quote":"我这旧同桌挪个位","start":75}]},"operationEvidence":[{"quote":"你俩一块儿回头了","start":11},{"quote":"坐一辈子的同桌","start":63},{"quote":"我这旧同桌挪个位","start":75}],"claims":[]},
  {"id":"W002","sha256":"4720f0c3e39f84f440b73b36f2f99fadd4a47b5ffe5b8cebe3b86d0ee4f34904","theme":"平常日子的好","operation":"sustain","event":{"text":"早上不到六点就醒了","evidence":[{"quote":"早上不到六点就醒了","start":42}]},"process":{"text":"以饭食表达牵挂","evidence":[{"quote":"早上不到六点就醒了","start":42},{"quote":"有滋有味地过日子","start":60},{"quote":"我就放心了","start":69}]},"outcome":{"text":"希望日子过好","evidence":[{"quote":"有滋有味地过日子","start":60},{"quote":"我就放心了","start":69}]},"takeaway":{"text":"姑妈把对两人生活的心愿放进劝他们好好吃饭的话里","evidence":[{"quote":"早上不到六点就醒了","start":42},{"quote":"有滋有味地过日子","start":60},{"quote":"我就放心了","start":69},{"quote":"姑妈今天真高兴","start":34}]},"operationEvidence":[{"quote":"早上不到六点就醒了","start":42},{"quote":"有滋有味地过日子","start":60},{"quote":"我就放心了","start":69}],"claims":[]},
  {"id":"W003","sha256":"91c0f4b61c2060cf7b45fcc06bb044098508efa87f265c8fed7980de9e2ea32b","theme":"为两人道喜","operation":"sustain","event":null,"process":{"text":"直接祝愿","evidence":[{"quote":"祝你们身体都好","start":18},{"quote":"手头也一直宽裕","start":26}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"祝你们身体都好","start":18},{"quote":"手头也一直宽裕","start":26}]},"takeaway":{"text":"初次正经交谈就向两人祝健康和宽裕","evidence":[{"quote":"祝你们身体都好","start":18},{"quote":"手头也一直宽裕","start":26}]},"operationEvidence":[{"quote":"祝你们身体都好","start":18},{"quote":"手头也一直宽裕","start":26}],"claims":[]},
  {"id":"W004","sha256":"1dde2253854f7e1e386fde361db826ac127012efdd6fcceb0e9ed0dd288f7b57","theme":"今天终于相聚","operation":"exchange","event":{"text":"我在后头翻包","evidence":[{"quote":"我在后头翻包","start":24}]},"process":{"text":"商量保留照片","evidence":[{"quote":"我在后头翻包","start":24},{"quote":"翻包的人都在笑","start":39},{"quote":"有一大堆这样笑眯眯的人在里头","start":78}]},"outcome":{"text":"留下共同记忆","evidence":[{"quote":"翻包的人都在笑","start":39},{"quote":"有一大堆这样笑眯眯的人在里头","start":78}]},"takeaway":{"text":"笑着入镜的人也值得留在新人日后的相册里","evidence":[{"quote":"我在后头翻包","start":24},{"quote":"翻包的人都在笑","start":39},{"quote":"有一大堆这样笑眯眯的人在里头","start":78}]},"operationEvidence":[{"quote":"我在后头翻包","start":24},{"quote":"翻包的人都在笑","start":39},{"quote":"有一大堆这样笑眯眯的人在里头","start":78}],"claims":[]},
  {"id":"W005","sha256":"04e00db61452fce82eaa6df2aa9f0c0a806cff6f5d121bf3354bc6958e01cb93","theme":"见证成长","operation":"echo","event":{"text":"我给你剪过一回头发","evidence":[{"quote":"我给你剪过一回头发","start":26}]},"process":{"text":"过去与今天对照","evidence":[{"quote":"我给你剪过一回头发","start":26},{"quote":"爸看出来了","start":354},{"quote":"叫我看看你们","start":408}]},"outcome":{"text":"重新看见成长","evidence":[{"quote":"爸看出来了","start":354},{"quote":"叫我看看你们","start":408}]},"takeaway":{"text":"父亲回忆剪坏刘海，今天想多看看女儿和她的伴侣","evidence":[{"quote":"我给你剪过一回头发","start":26},{"quote":"爸看出来了","start":354},{"quote":"叫我看看你们","start":408}]},"operationEvidence":[{"quote":"我给你剪过一回头发","start":26},{"quote":"爸看出来了","start":354},{"quote":"叫我看看你们","start":408}],"claims":[]},
  {"id":"W006","sha256":"1c7ac6f079e3b0940ba8537781f1cabdf684b161181dea30f7ba5b8190dfb60e","theme":"见证成长","operation":"parallel","event":{"text":"一跑起来叮铃哐啷","evidence":[{"quote":"一跑起来叮铃哐啷","start":81}]},"process":{"text":"并置两份记忆","evidence":[{"quote":"一跑起来叮铃哐啷","start":81},{"quote":"今天可看清了","start":127},{"quote":"让叔看看你俩站一块儿","start":144}]},"outcome":{"text":"重新看见成长","evidence":[{"quote":"今天可看清了","start":127},{"quote":"让叔看看你俩站一块儿","start":144}]},"takeaway":{"text":"各自从儿时细节说起，今天想看清两人站在一起的样子","evidence":[{"quote":"一跑起来叮铃哐啷","start":81},{"quote":"今天可看清了","start":127},{"quote":"让叔看看你俩站一块儿","start":144}]},"operationEvidence":[{"quote":"一跑起来叮铃哐啷","start":81},{"quote":"今天可看清了","start":127},{"quote":"让叔看看你俩站一块儿","start":144}],"claims":[]},
  {"id":"W007","sha256":"7fae810243b4cddc26e5a50c16b0b71ac637fbd871d42944396d4826949cc0be","theme":"长久的默契","operation":"echo","event":{"text":"这一页我看了两遍 … 我就坐下也看了两遍","evidence":[{"quote":"这一页我看了两遍","start":26},{"quote":"我就坐下也看了两遍","start":36}]},"process":{"text":"重复对方的动作","evidence":[{"quote":"这一页我看了两遍","start":26},{"quote":"我就坐下也看了两遍","start":36},{"quote":"想悄悄分给别人一点","start":58},{"quote":"今天可分得够多的","start":68}]},"outcome":{"text":"理解分享的心意","evidence":[{"quote":"想悄悄分给别人一点","start":58},{"quote":"今天可分得够多的","start":68}]},"takeaway":{"text":"两人先后重读一页，对方把快乐悄悄分给人的习惯延续到婚礼","evidence":[{"quote":"这一页我看了两遍","start":26},{"quote":"我就坐下也看了两遍","start":36},{"quote":"想悄悄分给别人一点","start":58},{"quote":"今天可分得够多的","start":68}]},"operationEvidence":[{"quote":"这一页我看了两遍","start":26},{"quote":"我就坐下也看了两遍","start":36},{"quote":"想悄悄分给别人一点","start":58},{"quote":"今天可分得够多的","start":68}],"claims":[{"path":"dialogue","kind":"纸条上的引文","meaning":"纸条转述先前的阅读行为","quote":{"quote":"这一页我看了两遍","start":26},"time":"past","mode":"reported"},{"path":"story","kind":"动作复现","meaning":"读到纸条的人也重读了那一页","quote":{"quote":"我就坐下也看了两遍","start":36},"time":"past","mode":"asserted"},{"path":"emotion","kind":"今天的感受","meaning":"讲述者明确为两人高兴","quote":{"quote":"真替你们俩高兴","start":93},"time":"present","mode":"asserted","actor":"讲述者","target":"新人"}]},
  {"id":"W008","sha256":"2658fc72d4d6d3384875d07074b7a79b1a94e9a3171c1a9c67cc630011dadd56","theme":"为两人道喜","operation":"sustain","event":{"text":"不是你拎个快递","evidence":[{"quote":"不是你拎个快递","start":39}]},"process":{"text":"平日与今天对照","evidence":[{"quote":"不是你拎个快递","start":39},{"quote":"今儿都这么好看","start":58},{"quote":"我还真想多看两眼","start":71}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"今儿都这么好看","start":58},{"quote":"我还真想多看两眼","start":71}]},"takeaway":{"text":"讲述者平时在楼下碰见两人，今天见他们打扮好，想再多看两眼","evidence":[{"quote":"不是你拎个快递","start":39},{"quote":"今儿都这么好看","start":58},{"quote":"我还真想多看两眼","start":71},{"quote":"平时楼下碰见","start":32}]},"operationEvidence":[{"quote":"不是你拎个快递","start":39},{"quote":"今儿都这么好看","start":58},{"quote":"我还真想多看两眼","start":71}],"claims":[]},
  {"id":"W009","sha256":"298a2382c64987aa156f8ff8975091d8420e0c17b6fbe2b7a4fc6a00234ef4f8","theme":"成为自己人","operation":"acknowledge","event":{"text":"跟着来蹭他们那帮人的饭","evidence":[{"quote":"跟着来蹭他们那帮人的饭","start":4}]},"process":{"text":"由生到熟","evidence":[{"quote":"跟着来蹭他们那帮人的饭","start":4},{"quote":"还交着你这么个朋友","start":19}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"还交着你这么个朋友","start":19}]},"takeaway":{"text":"同桌吃饭使随行人也成为朋友","evidence":[{"quote":"跟着来蹭他们那帮人的饭","start":4},{"quote":"还交着你这么个朋友","start":19}]},"operationEvidence":[{"quote":"跟着来蹭他们那帮人的饭","start":4},{"quote":"还交着你这么个朋友","start":19}],"claims":[]},
  {"id":"W010","sha256":"1e00de5dbc891ffa9bc498d36c9996032cc6443c77120d4a73295092dbd8307d","theme":"今天终于相聚","operation":"echo","event":{"text":"喊人跳皮筋","evidence":[{"quote":"喊人跳皮筋","start":19}]},"process":{"text":"动作唤起旧事","evidence":[{"quote":"喊人跳皮筋","start":19},{"quote":"这么些年没好好见面","start":30},{"quote":"还能来喝你的喜酒","start":40}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"这么些年没好好见面","start":30},{"quote":"还能来喝你的喜酒","start":40}]},"takeaway":{"text":"熟悉的招手把儿时和难得的重逢连起来","evidence":[{"quote":"喊人跳皮筋","start":19},{"quote":"这么些年没好好见面","start":30},{"quote":"还能来喝你的喜酒","start":40}]},"operationEvidence":[{"quote":"喊人跳皮筋","start":19},{"quote":"这么些年没好好见面","start":30},{"quote":"还能来喝你的喜酒","start":40}],"claims":[]},
  {"id":"W011","sha256":"db72893703abd893170fca17eb0dd8aaa7870c96f4c15e77c9840ebcacd76f30","theme":"被认真对待","operation":"exchange","event":{"text":"为着这件衣服","evidence":[{"quote":"为着这件衣服","start":25}]},"process":{"text":"认真回应","evidence":[{"quote":"为着这件衣服","start":25},{"quote":"远远的我就能瞅见你","start":164},{"quote":"都没她这一次管用","start":219}]},"outcome":{"text":"心意被理解","evidence":[{"quote":"远远的我就能瞅见你","start":164},{"quote":"都没她这一次管用","start":219}]},"takeaway":{"text":"一次认真看过才说的好看，让母亲踏实穿喜欢的衣服","evidence":[{"quote":"为着这件衣服","start":25},{"quote":"远远的我就能瞅见你","start":164},{"quote":"都没她这一次管用","start":219},{"quote":"妈还得跟你们说个正经的","start":257}]},"operationEvidence":[{"quote":"为着这件衣服","start":25},{"quote":"远远的我就能瞅见你","start":164},{"quote":"都没她这一次管用","start":219}],"claims":[]},
  {"id":"W012","sha256":"7bf2fead691ff38f7e0e7479864d5f875382321c9df583f5cade96c87f670132","theme":"平常日子的好","operation":"exchange","event":{"text":"刚看你俩分那块点心","evidence":[{"quote":"刚看你俩分那块点心","start":24}]},"process":{"text":"接过话头","evidence":[{"quote":"刚看你俩分那块点心","start":24},{"quote":"天天都有今天这么好的胃口","start":11},{"quote":"给你俩留两个虾饺","start":109}]},"outcome":{"text":"愿望落在生活里","evidence":[{"quote":"天天都有今天这么好的胃口","start":11},{"quote":"给你俩留两个虾饺","start":109}]},"takeaway":{"text":"先用吃点心送上祝愿，后一句又提出给两人留虾饺","evidence":[{"quote":"刚看你俩分那块点心","start":24},{"quote":"天天都有今天这么好的胃口","start":11},{"quote":"给你俩留两个虾饺","start":109},{"quote":"难得啊，他主动开口","start":44}]},"operationEvidence":[{"quote":"刚看你俩分那块点心","start":24},{"quote":"天天都有今天这么好的胃口","start":11},{"quote":"给你俩留两个虾饺","start":109}],"claims":[]},
  {"id":"W013","sha256":"4d091023e67b6c471fc5a0e5757d92f5362ce044724902d4699f72bad3d7ced7","theme":"被认真对待","operation":"echo","event":{"text":"想练出个关门没声音的本事 … 顺手那么一接","evidence":[{"quote":"想练出个关门没声音的本事","start":92},{"quote":"顺手那么一接","start":219}]},"process":{"text":"过去与今天呼应","evidence":[{"quote":"想练出个关门没声音的本事","start":92},{"quote":"顺手那么一接","start":219},{"quote":"还惦记着我能多睡会儿","start":187},{"quote":"还是我认识的人","start":232}]},"outcome":{"text":"辨认出一贯的体贴","evidence":[{"quote":"还惦记着我能多睡会儿","start":187},{"quote":"还是我认识的人","start":232}]},"takeaway":{"text":"从轻轻关门到接过水杯，认出同一个人的体贴","evidence":[{"quote":"想练出个关门没声音的本事","start":92},{"quote":"顺手那么一接","start":219},{"quote":"还惦记着我能多睡会儿","start":187},{"quote":"还是我认识的人","start":232}]},"operationEvidence":[{"quote":"想练出个关门没声音的本事","start":92},{"quote":"顺手那么一接","start":219},{"quote":"还惦记着我能多睡会儿","start":187},{"quote":"还是我认识的人","start":232}],"claims":[{"path":"imagery","kind":"声音与动作","meaning":"关门动作减慢，锁舌仍然发声","quote":{"quote":"再慢慢松，前面做得特别好，最后锁舌弹回来，啪","start":120},"time":"past","mode":"asserted"},{"path":"story","kind":"跨时呼应","meaning":"婚礼上递接水杯唤起室友体谅别人的记忆","quote":{"quote":"你伸手过去接她那杯水","start":206},"time":"present","mode":"asserted"},{"path":"emotion","kind":"当时的感受","meaning":"讲述者并不介意短暂被吵醒","quote":{"quote":"也挺乐意醒那么一下","start":170},"time":"past","mode":"asserted","actor":"讲述者","cause":{"quote":"还惦记着我能多睡会儿","start":187}}]},
  {"id":"W014","sha256":"29682a87cf8c5ed182a5e120d9febbc48886c4142b5aa814a935ec5ff0221cf8","theme":"今天终于相聚","operation":"exchange","event":{"text":"有一张没弯腰","evidence":[{"quote":"有一张没弯腰","start":45}]},"process":{"text":"纠正与接话","evidence":[{"quote":"有一张没弯腰","start":45},{"quote":"能一块儿来喝你们的喜酒","start":94},{"quote":"想讨一张正经的合影","start":4}]},"outcome":{"text":"希望留下共同记忆","evidence":[{"quote":"能一块儿来喝你们的喜酒","start":94},{"quote":"想讨一张正经的合影","start":4}]},"takeaway":{"text":"几次互相拆台都围绕这回一群人能团聚合影的高兴","evidence":[{"quote":"有一张没弯腰","start":45},{"quote":"能一块儿来喝你们的喜酒","start":94},{"quote":"想讨一张正经的合影","start":4}]},"operationEvidence":[{"quote":"有一张没弯腰","start":45},{"quote":"能一块儿来喝你们的喜酒","start":94},{"quote":"想讨一张正经的合影","start":4}],"claims":[]},
  {"id":"W015","sha256":"69245c5ed23e93bbd273976b21b525d6ca8d0849532fe5383704896235cd66d3","theme":"见证成长","operation":"echo","event":{"text":"伸手给我拍拍","evidence":[{"quote":"伸手给我拍拍","start":18}]},"process":{"text":"过去与今天呼应","evidence":[{"quote":"伸手给我拍拍","start":18},{"quote":"今天吃上你的喜糖了","start":31},{"quote":"我听见了啊","start":60}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"今天吃上你的喜糖了","start":31},{"quote":"我听见了啊","start":60}]},"takeaway":{"text":"从童年拍瓜到今天吃喜糖，也接住新人喊的一声叔叔","evidence":[{"quote":"伸手给我拍拍","start":18},{"quote":"今天吃上你的喜糖了","start":31},{"quote":"我听见了啊","start":60}]},"operationEvidence":[{"quote":"伸手给我拍拍","start":18},{"quote":"今天吃上你的喜糖了","start":31},{"quote":"我听见了啊","start":60}],"claims":[]},
  {"id":"W016","sha256":"c95fcbd73c4318fcf8bbb1a6cb2de792611178d31d385c42d0fcb30a26f010a1","theme":"成为自己人","operation":"acknowledge","event":{"text":"我在家练过","evidence":[{"quote":"我在家练过","start":57}]},"process":{"text":"公开称呼","evidence":[{"quote":"我在家练过","start":57},{"quote":"当着大家这么喊你了","start":47}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"当着大家这么喊你了","start":47}]},"takeaway":{"text":"讲述者终于能在亲友面前称对方为嫂子","evidence":[{"quote":"我在家练过","start":57},{"quote":"当着大家这么喊你了","start":47}]},"operationEvidence":[{"quote":"我在家练过","start":57},{"quote":"当着大家这么喊你了","start":47}],"claims":[{"path":"intent","kind":"当众确认称谓","meaning":"在家练过的嫂子这一称呼，现在可以当众使用","quote":{"quote":"嫂子，这回可算能当着大家这么喊你了","start":39},"time":"present","mode":"asserted","actor":"讲述者","target":"嫂子"},{"path":"dialogue","kind":"切换受话对象","meaning":"确认对嫂子的称呼后转向哥哥","quote":{"quote":"哥，过来点，我也想抱抱你","start":72},"time":"present","mode":"wish","actor":"讲述者","target":"哥哥"}]},
  {"id":"W017","sha256":"03cd118d83bd62bf35d669b7882216227f3dfaa76a120787cb58c7d8c7138e05","theme":"长久的默契","operation":"echo","event":{"text":"那天雾大","evidence":[{"quote":"那天雾大","start":62}]},"process":{"text":"重新理解经历","evidence":[{"quote":"那天雾大","start":62},{"quote":"最喜欢的就是这张","start":172},{"quote":"给今天的相册里混进一张傻的","start":260}]},"outcome":{"text":"留下共同记忆","evidence":[{"quote":"最喜欢的就是这张","start":172},{"quote":"给今天的相册里混进一张傻的","start":260}]},"takeaway":{"text":"雾里没拍成风景的合照反而成了要留进婚礼相册的回忆","evidence":[{"quote":"那天雾大","start":62},{"quote":"最喜欢的就是这张","start":172},{"quote":"给今天的相册里混进一张傻的","start":260}]},"operationEvidence":[{"quote":"那天雾大","start":62},{"quote":"最喜欢的就是这张","start":172},{"quote":"给今天的相册里混进一张傻的","start":260}],"claims":[]},
  {"id":"W019","sha256":"51d2217c763f51012695d66e0d15f97ff0432e6cc4c7f765077149bbe30550be","theme":"今天终于相聚","operation":"sustain","event":{"text":"你结婚，我得来","evidence":[{"quote":"你结婚，我得来","start":0}]},"process":{"text":"亲自到场","evidence":[{"quote":"你结婚，我得来","start":0},{"quote":"这趟就值了","start":17}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"这趟就值了","start":17}]},"takeaway":{"text":"亲自看见两人高兴就是特地来的意义","evidence":[{"quote":"你结婚，我得来","start":0},{"quote":"这趟就值了","start":17},{"quote":"看见你俩这么高兴","start":8}]},"operationEvidence":[{"quote":"你结婚，我得来","start":0},{"quote":"这趟就值了","start":17}],"claims":[]},
  {"id":"W020","sha256":"1ea776da28f5e8409a1679922ce1d37e84b888a4249c2efa7db3ccee7f04a426","theme":"长久的默契","operation":"resume","event":{"text":"回头冲我挤了一下眼睛","evidence":[{"quote":"回头冲我挤了一下眼睛","start":387}]},"process":{"text":"被熟悉动作回应","evidence":[{"quote":"回头冲我挤了一下眼睛","start":387},{"quote":"还是有点舍不得","start":369},{"quote":"我心里一下子松快了","start":398}]},"outcome":{"text":"亲密得到确认","evidence":[{"quote":"还是有点舍不得","start":369},{"quote":"我心里一下子松快了","start":398}]},"takeaway":{"text":"舍不得妹妹的情绪被一个熟悉的眼神接住","evidence":[{"quote":"回头冲我挤了一下眼睛","start":387},{"quote":"还是有点舍不得","start":369},{"quote":"我心里一下子松快了","start":398}]},"operationEvidence":[{"quote":"回头冲我挤了一下眼睛","start":387},{"quote":"还是有点舍不得","start":369},{"quote":"我心里一下子松快了","start":398}],"claims":[{"path":"emotion","kind":"当时到此刻的变化","meaning":"说到妹妹结婚时还有些不舍","quote":{"quote":"还是有点舍不得","start":369},"time":"present","mode":"asserted","actor":"讲述者","target":"妹妹"},{"path":"emotion","kind":"受到动作回应","meaning":"熟悉的一眼让讲述者松快","quote":{"quote":"我心里一下子松快了","start":398},"time":"present","mode":"asserted","actor":"讲述者","cause":{"quote":"回头冲我挤了一下眼睛","start":387}}]},
  {"id":"W021","sha256":"f9063cb861aef01da762af2448f95ec9f0cbd7f4cb7633c6cf7b17a1cdf8be82","theme":"今天终于相聚","operation":"acknowledge","event":{"text":"自己去厨房端个碗","evidence":[{"quote":"自己去厨房端个碗","start":54}]},"process":{"text":"重温相伴经历","evidence":[{"quote":"自己去厨房端个碗","start":54},{"quote":"这样的日子我又赶上了","start":259},{"quote":"正经客人","start":279}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"这样的日子我又赶上了","start":259},{"quote":"正经客人","start":279}]},"takeaway":{"text":"从前自己拿碗的熟客，今天郑重地敬新人一杯","evidence":[{"quote":"自己去厨房端个碗","start":54},{"quote":"这样的日子我又赶上了","start":259},{"quote":"正经客人","start":279}]},"operationEvidence":[{"quote":"自己去厨房端个碗","start":54},{"quote":"这样的日子我又赶上了","start":259},{"quote":"正经客人","start":279}],"claims":[]},
  {"id":"W022","sha256":"4371215a0b7f57c8588e93fc3d10f0d111c725453266ffcf46d507268792d263","theme":"今天终于相聚","operation":"parallel","event":{"text":"有个阿姨挽着我的手","evidence":[{"quote":"有个阿姨挽着我的手","start":61}]},"process":{"text":"汇合多人的见证","evidence":[{"quote":"有个阿姨挽着我的手","start":61},{"quote":"老远跑来","start":100},{"quote":"这个忙帮得真高兴","start":154}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"老远跑来","start":100},{"quote":"这个忙帮得真高兴","start":154}]},"takeaway":{"text":"引路的人想让新人记住那么多人远道来看他们","evidence":[{"quote":"有个阿姨挽着我的手","start":61},{"quote":"老远跑来","start":100},{"quote":"这个忙帮得真高兴","start":154}]},"operationEvidence":[{"quote":"有个阿姨挽着我的手","start":61},{"quote":"老远跑来","start":100},{"quote":"这个忙帮得真高兴","start":154}],"claims":[]},
  {"id":"W023","sha256":"533bd5ce6ee11e7bd836e392fcdc945972383fccb2c4c531e3df75081e4171be","theme":"被认真对待","operation":"invite","event":{"text":"我戴来了","evidence":[{"quote":"我戴来了","start":10}]},"process":{"text":"回应对方的关注","evidence":[{"quote":"我戴来了","start":10},{"quote":"过来跟外婆照张相","start":20},{"quote":"我这一天就美了","start":54}]},"outcome":{"text":"希望留下共同记忆","evidence":[{"quote":"过来跟外婆照张相","start":20},{"quote":"我这一天就美了","start":54}]},"takeaway":{"text":"外婆戴着被夸过的帽子，盼与新人好好合影","evidence":[{"quote":"我戴来了","start":10},{"quote":"过来跟外婆照张相","start":20},{"quote":"我这一天就美了","start":54}]},"operationEvidence":[{"quote":"我戴来了","start":10},{"quote":"过来跟外婆照张相","start":20},{"quote":"我这一天就美了","start":54}],"claims":[]},
  {"id":"W024","sha256":"f9e15ac92bbabeae6dcb472b27a2e948c9f80b5ba68cbf9f60b94ced2ac73cf6","theme":"平常日子的好","operation":"reveal","event":{"text":"那箱面本来就是买给两个人吃的","evidence":[{"quote":"那箱面本来就是买给两个人吃的","start":68}]},"process":{"text":"后来才理解","evidence":[{"quote":"那箱面本来就是买给两个人吃的","start":68},{"quote":"摸黑都知道对方爱用的那只碗放在哪一格","start":119}]},"outcome":{"text":"心意被理解","evidence":[{"quote":"摸黑都知道对方爱用的那只碗放在哪一格","start":119}]},"takeaway":{"text":"从共用的小厨房把熟悉彼此日常的愿望送给两人","evidence":[{"quote":"那箱面本来就是买给两个人吃的","start":68},{"quote":"摸黑都知道对方爱用的那只碗放在哪一格","start":119}]},"operationEvidence":[{"quote":"那箱面本来就是买给两个人吃的","start":68},{"quote":"摸黑都知道对方爱用的那只碗放在哪一格","start":119}],"claims":[]},
  {"id":"W027","sha256":"e8221fade5abcdffe10f01e58f85cb5bcccad2043eca5aaf58bf146ca6390ccc","theme":"感谢与回报","operation":"sustain","event":null,"process":{"text":"感谢并祝愿","evidence":[{"quote":"谢谢你带我进组啊","start":2},{"quote":"祝你俩新婚快乐","start":11}]},"outcome":{"text":"表达谢意","evidence":[{"quote":"谢谢你带我进组啊","start":2},{"quote":"祝你俩新婚快乐","start":11}]},"takeaway":{"text":"先向一人致谢，再向两位新人道喜","evidence":[{"quote":"谢谢你带我进组啊","start":2},{"quote":"祝你俩新婚快乐","start":11}]},"operationEvidence":[{"quote":"谢谢你带我进组啊","start":2},{"quote":"祝你俩新婚快乐","start":11}],"claims":[{"path":"intent","kind":"感谢","meaning":"向被称作哥的人感谢带自己进组","quote":{"quote":"谢谢你带我进组啊","start":2},"time":"present","mode":"asserted","actor":"讲述者","target":"被称作哥的人"},{"path":"intent","kind":"祝愿","meaning":"转而向新人双方表达祝愿","quote":{"quote":"祝你俩新婚快乐","start":11},"time":"future","mode":"wish","actor":"讲述者","target":"新人两位"}]},
  {"id":"W028","sha256":"138444a7c642a516b962abc7165b68fbe7ac461a0f2d7bbdebb541fd22365d34","theme":"成为自己人","operation":"invite","event":{"text":"先拿回去试试吧","evidence":[{"quote":"先拿回去试试吧","start":72}]},"process":{"text":"发出邀请","evidence":[{"quote":"先拿回去试试吧","start":72},{"quote":"你也跟她一起来看照片呀","start":282},{"quote":"得空就回来","start":321}]},"outcome":{"text":"留待将来","evidence":[{"quote":"你也跟她一起来看照片呀","start":282},{"quote":"得空就回来","start":321}]},"takeaway":{"text":"从给两人找蒸架说起，接着邀请他们一起看照片、常回来坐坐","evidence":[{"quote":"先拿回去试试吧","start":72},{"quote":"你也跟她一起来看照片呀","start":282},{"quote":"得空就回来","start":321},{"quote":"我给你们找了一个","start":21}]},"operationEvidence":[{"quote":"先拿回去试试吧","start":72},{"quote":"你也跟她一起来看照片呀","start":282},{"quote":"得空就回来","start":321}],"claims":[]},
  {"id":"W029","sha256":"105bc80be524b6f5051df0d55f4f61150b7cae40159076d58643534f0a0553e7","theme":"为两人道喜","operation":"accent","event":{"text":"下回打牌你俩拆开坐","evidence":[{"quote":"下回打牌你俩拆开坐","start":11}]},"process":{"text":"玩笑转祝贺","evidence":[{"quote":"下回打牌你俩拆开坐","start":11},{"quote":"今天我是真高兴","start":34},{"quote":"恭喜恭喜","start":42}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"今天我是真高兴","start":34},{"quote":"恭喜恭喜","start":42}]},"takeaway":{"text":"借牌桌的手气打趣，最后认真道喜","evidence":[{"quote":"下回打牌你俩拆开坐","start":11},{"quote":"今天我是真高兴","start":34},{"quote":"恭喜恭喜","start":42}]},"operationEvidence":[{"quote":"下回打牌你俩拆开坐","start":11},{"quote":"今天我是真高兴","start":34},{"quote":"恭喜恭喜","start":42}],"claims":[]},
  {"id":"W030","sha256":"bb498ea99bd3f5f8413fae1b5a72fec9da42b1239370d288905b3d2282d1772e","theme":"成为自己人","operation":"acknowledge","event":{"text":"今天已经叫对三次了","evidence":[{"quote":"今天已经叫对三次了","start":4}]},"process":{"text":"主动学习新称呼","evidence":[{"quote":"今天已经叫对三次了","start":4},{"quote":"我想一次都对","start":26},{"quote":"你让舅妈先挑","start":52}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"我想一次都对","start":26},{"quote":"你让舅妈先挑","start":52}]},"takeaway":{"text":"讲述者想把舅妈这一称呼叫对，下回玩飞行棋还想请她先挑颜色","evidence":[{"quote":"今天已经叫对三次了","start":4},{"quote":"我想一次都对","start":26},{"quote":"你让舅妈先挑","start":52},{"quote":"舅妈，我今天已经叫对三次了","start":0},{"quote":"以后玩飞行棋咱们就有三个颜色了","start":36}]},"operationEvidence":[{"quote":"今天已经叫对三次了","start":4},{"quote":"我想一次都对","start":26},{"quote":"你让舅妈先挑","start":52}],"claims":[]},
  {"id":"W031","sha256":"3e6fa5c71699893b5107158f39117a4c35c6a1a8b6851d5a367dae31a2d10f2d","theme":"长久的默契","operation":"echo","event":{"text":"要等教练喊收车","evidence":[{"quote":"要等教练喊收车","start":21}]},"process":{"text":"约定延续","evidence":[{"quote":"要等教练喊收车","start":21},{"quote":"那顿小馄饨照旧","start":11}]},"outcome":{"text":"希望关系延续","evidence":[{"quote":"那顿小馄饨照旧","start":11}]},"takeaway":{"text":"希望两个人原有的吃馄饨约定在婚后继续","evidence":[{"quote":"要等教练喊收车","start":21},{"quote":"那顿小馄饨照旧","start":11}]},"operationEvidence":[{"quote":"要等教练喊收车","start":21},{"quote":"那顿小馄饨照旧","start":11}],"claims":[]},
  {"id":"W032","sha256":"af25990122fffe022f28cc2588fe109e216c2392313a83a4b9c8bf0e26757d72","theme":"今天终于相聚","operation":"converge","event":{"text":"阿玲吃半截就走了","evidence":[{"quote":"阿玲吃半截就走了","start":49}]},"process":{"text":"错过之后会合","evidence":[{"quote":"阿玲吃半截就走了","start":49},{"quote":"这回都到了","start":111},{"quote":"今天真坐到你的喜桌上了","start":138}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"这回都到了","start":111},{"quote":"今天真坐到你的喜桌上了","start":138}]},"takeaway":{"text":"从前常因当班而凑不齐的几个人，今天终于同桌","evidence":[{"quote":"阿玲吃半截就走了","start":49},{"quote":"这回都到了","start":111},{"quote":"今天真坐到你的喜桌上了","start":138},{"quote":"都得先问一声谁还当班","start":23}]},"operationEvidence":[{"quote":"阿玲吃半截就走了","start":49},{"quote":"这回都到了","start":111},{"quote":"今天真坐到你的喜桌上了","start":138}],"claims":[]},
  {"id":"W033","sha256":"f54339d18f30cda8ec8106b071e4dadfbc7833d4d028a2682d1d02cacb6c2778","theme":"平常日子的好","operation":"reveal","event":{"text":"你就没个地方想带我去","evidence":[{"quote":"你就没个地方想带我去","start":94}]},"process":{"text":"重新理解对方","evidence":[{"quote":"你就没个地方想带我去","start":94},{"quote":"我一下子才听明白","start":105},{"quote":"那也一下就商量好了","start":162}]},"outcome":{"text":"学会共同商量","evidence":[{"quote":"我一下子才听明白","start":105},{"quote":"那也一下就商量好了","start":162}]},"takeaway":{"text":"舅舅用自己的经历讲出主动提议才能一道商量","evidence":[{"quote":"你就没个地方想带我去","start":94},{"quote":"我一下子才听明白","start":105},{"quote":"那也一下就商量好了","start":162},{"quote":"舅舅心里舒坦","start":199}]},"operationEvidence":[{"quote":"你就没个地方想带我去","start":94},{"quote":"我一下子才听明白","start":105},{"quote":"那也一下就商量好了","start":162}],"claims":[]},
  {"id":"W034","sha256":"834b712a2fc8101e860427e256764d3fb32b5fc52b9808589b42ca23b2c3a44b","theme":"成为自己人","operation":"echo","event":{"text":"自觉先去占桌","evidence":[{"quote":"自觉先去占桌","start":56}]},"process":{"text":"角色互换","evidence":[{"quote":"自觉先去占桌","start":56},{"quote":"今天我占着座","start":63},{"quote":"一下结两个","start":95}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"今天我占着座","start":63},{"quote":"一下结两个","start":95}]},"takeaway":{"text":"过去陪朋友的那一位也成了朋友，今天换讲述者占座","evidence":[{"quote":"自觉先去占桌","start":56},{"quote":"今天我占着座","start":63},{"quote":"一下结两个","start":95}]},"operationEvidence":[{"quote":"自觉先去占桌","start":56},{"quote":"今天我占着座","start":63},{"quote":"一下结两个","start":95}],"claims":[]},
  {"id":"W035","sha256":"057c20c07f23c38c4255f89d8e4a55c43cb37b1dc0cbc247413025935365f1fa","theme":"为两人道喜","operation":"parallel","event":{"text":"我光顾看你了","evidence":[{"quote":"我光顾看你了","start":84}]},"process":{"text":"并置两人的关注","evidence":[{"quote":"我光顾看你了","start":84},{"quote":"蹭掉了我给你补","start":157},{"quote":"我正式补一句","start":168}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"蹭掉了我给你补","start":157},{"quote":"我正式补一句","start":168}]},"takeaway":{"text":"前后几句分别关注蹭裤子和口红的小动作，最后补上一句正式祝贺","evidence":[{"quote":"我光顾看你了","start":84},{"quote":"蹭掉了我给你补","start":157},{"quote":"我正式补一句","start":168},{"quote":"拿手蹭了两下裤子","start":16},{"quote":"到底用的哪支","start":123}]},"operationEvidence":[{"quote":"我光顾看你了","start":84},{"quote":"蹭掉了我给你补","start":157},{"quote":"我正式补一句","start":168}],"claims":[]},
  {"id":"W036","sha256":"a8d2038969560035aa911e16c6c09034362235036a2cf3cb702be0e0d2ccc74f","theme":"长久的默契","operation":"reveal","event":{"text":"要是你僵住了他就伸手接你","evidence":[{"quote":"要是你僵住了他就伸手接你","start":63}]},"process":{"text":"预案与实际动作对照","evidence":[{"quote":"要是你僵住了他就伸手接你","start":63},{"quote":"拍他肩上那点碎纸","start":92},{"quote":"特别像你俩平时见面","start":128}]},"outcome":{"text":"辨认出日常默契","evidence":[{"quote":"拍他肩上那点碎纸","start":92},{"quote":"特别像你俩平时见面","start":128}]},"takeaway":{"text":"自然替对方掸去碎纸的动作，比预先设计的姿势更像平时的两人","evidence":[{"quote":"要是你僵住了他就伸手接你","start":63},{"quote":"拍他肩上那点碎纸","start":92},{"quote":"特别像你俩平时见面","start":128}]},"operationEvidence":[{"quote":"要是你僵住了他就伸手接你","start":63},{"quote":"拍他肩上那点碎纸","start":92},{"quote":"特别像你俩平时见面","start":128}],"claims":[{"path":"story","kind":"有条件的预案","meaning":"商量的是僵住时才需要的动作","quote":{"quote":"要是你僵住了他就伸手接你","start":63},"time":"past","mode":"hypothetical"},{"path":"story","kind":"实际发生","meaning":"讲述者在婚礼上看到了掸纸这一动作","quote":{"quote":"拍他肩上那点碎纸","start":92},"time":"present","mode":"asserted"}]},
  {"id":"W037","sha256":"5f994a3ee763cbd75cbf2426b06226d19fab7d02c05b6d19d4779d8e236bdc24","theme":"为两人道喜","operation":"sustain","event":{"text":"刚才跟你爱人见了面","evidence":[{"quote":"刚才跟你爱人见了面","start":12}]},"process":{"text":"直接祝愿","evidence":[{"quote":"刚才跟你爱人见了面","start":12},{"quote":"祝二位往后过得舒心","start":32}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"祝二位往后过得舒心","start":32}]},"takeaway":{"text":"由初见的亲切向两人送上祝愿","evidence":[{"quote":"刚才跟你爱人见了面","start":12},{"quote":"祝二位往后过得舒心","start":32}]},"operationEvidence":[{"quote":"刚才跟你爱人见了面","start":12},{"quote":"祝二位往后过得舒心","start":32}],"claims":[]},
  {"id":"W038","sha256":"8086403edc6278631842f7c81318901ad13a6f29bb24281c027395f226e37fac","theme":"感谢与回报","operation":"reveal","event":{"text":"我才知道傻眼 … 在后面又捡了几次","evidence":[{"quote":"我才知道傻眼","start":133},{"quote":"在后面又捡了几次","start":234}]},"process":{"text":"重历后重新理解","evidence":[{"quote":"我才知道傻眼","start":133},{"quote":"在后面又捡了几次","start":234},{"quote":"当面谢谢那个在后头帮我捡的人","start":328}]},"outcome":{"text":"重新看见付出","evidence":[{"quote":"当面谢谢那个在后头帮我捡的人","start":328}]},"takeaway":{"text":"自己带孩子放风筝后，讲述者终于认识到儿时姐姐的付出","evidence":[{"quote":"我才知道傻眼","start":133},{"quote":"在后面又捡了几次","start":234},{"quote":"当面谢谢那个在后头帮我捡的人","start":328}]},"operationEvidence":[{"quote":"我才知道傻眼","start":133},{"quote":"在后面又捡了几次","start":234},{"quote":"当面谢谢那个在后头帮我捡的人","start":328}],"claims":[{"path":"story","kind":"事后理解","meaning":"讲述者后来觉察姐姐在风筝后面付出的努力","quote":{"quote":"我哪知道你在后面又捡了几次","start":229},"time":"past","mode":"asserted"},{"path":"intent","kind":"当面感谢","meaning":"婚礼上当面向姐姐致谢","quote":{"quote":"今天也想当面谢谢那个在后头帮我捡的人","start":324},"time":"present","mode":"asserted","actor":"讲述者","target":"姐姐"},{"path":"imagery","kind":"上升动作","meaning":"风筝在当年孩子的视角里飞升","quote":{"quote":"它就往天上窜","start":62},"time":"past","mode":"asserted"}]},
  {"id":"W039","sha256":"91881a7a693944ba9ade2f509815ea3a3e1636f858a1bd03c0c7e596c6e3ee9e","theme":"为两人道喜","operation":"sustain","event":{"text":"顾上冲你摆个手","evidence":[{"quote":"顾上冲你摆个手","start":18}]},"process":{"text":"补上先前没说的话","evidence":[{"quote":"顾上冲你摆个手","start":18},{"quote":"总算能好好说一句了","start":32}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"总算能好好说一句了","start":32}]},"takeaway":{"text":"今天补上上一次在终点没有说完整的问候","evidence":[{"quote":"顾上冲你摆个手","start":18},{"quote":"总算能好好说一句了","start":32}]},"operationEvidence":[{"quote":"顾上冲你摆个手","start":18},{"quote":"总算能好好说一句了","start":32}],"claims":[]},
  {"id":"W040","sha256":"db4d53b2fbb114d6de9aa1315f14adc97bbeba67c93bcded4a5777114733ce39","theme":"见证成长","operation":"echo","event":{"text":"我还听错过几次","evidence":[{"quote":"我还听错过几次","start":27}]},"process":{"text":"声音唤回旧事","evidence":[{"quote":"我还听错过几次","start":27},{"quote":"今儿再见面就看你穿上新衣裳嫁人了","start":49}]},"outcome":{"text":"重新见面","evidence":[{"quote":"今儿再见面就看你穿上新衣裳嫁人了","start":49}]},"takeaway":{"text":"听钥匙认邻居的回忆一直留到今日相见","evidence":[{"quote":"我还听错过几次","start":27},{"quote":"今儿再见面就看你穿上新衣裳嫁人了","start":49}]},"operationEvidence":[{"quote":"我还听错过几次","start":27},{"quote":"今儿再见面就看你穿上新衣裳嫁人了","start":49}],"claims":[]},
  {"id":"W041","sha256":"877c53440e8a14cfc3d1e8a13bd511c96d07966f47c25d8157663e5828fef048","theme":"感谢与回报","operation":"echo","event":{"text":"我一从水里抬起头","evidence":[{"quote":"我一从水里抬起头","start":404}]},"process":{"text":"过去与今天呼应","evidence":[{"quote":"我一从水里抬起头","start":404},{"quote":"今天你也这么笑","start":424},{"quote":"妈想跟你说声谢谢","start":3}]},"outcome":{"text":"表达谢意","evidence":[{"quote":"今天你也这么笑","start":424},{"quote":"妈想跟你说声谢谢","start":3}]},"takeaway":{"text":"母亲想起女儿陪她学游泳时的笑，今天在台下又看见了","evidence":[{"quote":"我一从水里抬起头","start":404},{"quote":"今天你也这么笑","start":424},{"quote":"妈想跟你说声谢谢","start":3}]},"operationEvidence":[{"quote":"我一从水里抬起头","start":404},{"quote":"今天你也这么笑","start":424},{"quote":"妈想跟你说声谢谢","start":3}],"claims":[]},
  {"id":"W042","sha256":"9e40c5a6654ebf2e5eea2dc4a500df4af799ffc8b2e3d750a0c436faae6a928c","theme":"见证成长","operation":"sustain","event":{"text":"五点多就醒了","evidence":[{"quote":"五点多就醒了","start":3}]},"process":{"text":"现场见证","evidence":[{"quote":"五点多就醒了","start":3},{"quote":"爸今天是真高兴","start":123},{"quote":"让我好好看看","start":135}]},"outcome":{"text":"表达喜悦","evidence":[{"quote":"爸今天是真高兴","start":123},{"quote":"让我好好看看","start":135}]},"takeaway":{"text":"父亲先是早醒，后来只顾着笑，想好好看看两人","evidence":[{"quote":"五点多就醒了","start":3},{"quote":"爸今天是真高兴","start":123},{"quote":"让我好好看看","start":135},{"quote":"儿子，爸今天是真高兴","start":120}]},"operationEvidence":[{"quote":"五点多就醒了","start":3},{"quote":"爸今天是真高兴","start":123},{"quote":"让我好好看看","start":135}],"claims":[]},
  {"id":"W043","sha256":"438ae786321721ca76143bda690d9d286f4f04c2732a856cb0827a82822a91fe","theme":"为两人道喜","operation":"converge","event":{"text":"他俩锁队了","evidence":[{"quote":"他俩锁队了","start":9}]},"process":{"text":"招呼大家一起道喜","evidence":[{"quote":"他俩锁队了","start":9},{"quote":"来，一起","start":27},{"quote":"新婚快乐","start":33}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"来，一起","start":27},{"quote":"新婚快乐","start":33}]},"takeaway":{"text":"用组队的玩笑发出共同道喜的口令；转写未记录实际重叠时长","evidence":[{"quote":"他俩锁队了","start":9},{"quote":"来，一起","start":27},{"quote":"新婚快乐","start":33}]},"operationEvidence":[{"quote":"他俩锁队了","start":9},{"quote":"来，一起","start":27},{"quote":"新婚快乐","start":33}],"claims":[{"path":"dialogue","kind":"邀约共同发言","meaning":"有人招呼全桌一起道喜，转写未标同时起声","quote":{"quote":"来，一起","start":27},"time":"present","mode":"wish"}]},
  {"id":"W044","sha256":"b89376d84a0078d4d943179ffea21f7c7f5fd22c8ac9a431814e44f6c1372704","theme":"平常日子的好","operation":"echo","event":{"text":"我们坐在阳台上吃西瓜","evidence":[{"quote":"我们坐在阳台上吃西瓜","start":27}]},"process":{"text":"回忆化为祝愿","evidence":[{"quote":"我们坐在阳台上吃西瓜","start":27},{"quote":"你俩往后有空","start":294},{"quote":"想说什么就说什么","start":324}]},"outcome":{"text":"愿望落在生活里","evidence":[{"quote":"你俩往后有空","start":294},{"quote":"想说什么就说什么","start":324}]},"takeaway":{"text":"盼两人在日常生活里也能自在地坐坐说话","evidence":[{"quote":"我们坐在阳台上吃西瓜","start":27},{"quote":"你俩往后有空","start":294},{"quote":"想说什么就说什么","start":324}]},"operationEvidence":[{"quote":"我们坐在阳台上吃西瓜","start":27},{"quote":"你俩往后有空","start":294},{"quote":"想说什么就说什么","start":324}],"claims":[]},
  {"id":"W046","sha256":"c521750c5504bba7d1e9f3567fb54852990fe70db8f8b72ba8332bf873017a7e","theme":"见证成长","operation":"sustain","event":{"text":"你还够不着桌上的菜","evidence":[{"quote":"你还够不着桌上的菜","start":9}]},"process":{"text":"过去与今天对照","evidence":[{"quote":"你还够不着桌上的菜","start":9},{"quote":"身子好","start":39},{"quote":"家里和和气气的","start":43}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"身子好","start":39},{"quote":"家里和和气气的","start":43}]},"takeaway":{"text":"长辈记得小时候的样子，如今祝两位身体好、家里和气","evidence":[{"quote":"你还够不着桌上的菜","start":9},{"quote":"身子好","start":39},{"quote":"家里和和气气的","start":43}]},"operationEvidence":[{"quote":"你还够不着桌上的菜","start":9},{"quote":"身子好","start":39},{"quote":"家里和和气气的","start":43}],"claims":[]},
  {"id":"W047","sha256":"857238ba006d47763bf78447667dd008c1f083e099d931fddd1026af33802d1c","theme":"今天终于相聚","operation":"converge","event":{"text":"你俩在鱼馆等 … 我们在面馆等","evidence":[{"quote":"你俩在鱼馆等","start":43},{"quote":"我们在面馆等","start":50}]},"process":{"text":"走错之后会合","evidence":[{"quote":"你俩在鱼馆等","start":43},{"quote":"我们在面馆等","start":50},{"quote":"四个人都到齐了","start":127}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"四个人都到齐了","start":127}]},"takeaway":{"text":"曾经在不同地方等的人，如今终于在喜宴上坐齐","evidence":[{"quote":"你俩在鱼馆等","start":43},{"quote":"我们在面馆等","start":50},{"quote":"四个人都到齐了","start":127}]},"operationEvidence":[{"quote":"你俩在鱼馆等","start":43},{"quote":"我们在面馆等","start":50},{"quote":"四个人都到齐了","start":127}],"claims":[]},
  {"id":"W048","sha256":"42cc3dd710122f38cc4f56c3cd77b8d049d3464dd0e81f1f9528d9481696c300","theme":"感谢与回报","operation":"acknowledge","event":{"text":"每次还真给我挪出点时间来","evidence":[{"quote":"每次还真给我挪出点时间来","start":21}]},"process":{"text":"角色互换","evidence":[{"quote":"每次还真给我挪出点时间来","start":21},{"quote":"特意给我留了个位置","start":61},{"quote":"想谢谢你们俩","start":54}]},"outcome":{"text":"表达谢意","evidence":[{"quote":"特意给我留了个位置","start":61},{"quote":"想谢谢你们俩","start":54}]},"takeaway":{"text":"从平时总受照顾，说到今天被特意邀请来见证","evidence":[{"quote":"每次还真给我挪出点时间来","start":21},{"quote":"特意给我留了个位置","start":61},{"quote":"想谢谢你们俩","start":54}]},"operationEvidence":[{"quote":"每次还真给我挪出点时间来","start":21},{"quote":"特意给我留了个位置","start":61},{"quote":"想谢谢你们俩","start":54}],"claims":[]},
  {"id":"W050","sha256":"ae63ae714d65a1833500b178533117b026e81dcba549c55a259cd81515a3d80d","theme":"为两人道喜","operation":"sustain","event":{"text":"我也拍了一张","evidence":[{"quote":"我也拍了一张","start":15}]},"process":{"text":"用实际行动致意","evidence":[{"quote":"我也拍了一张","start":15},{"quote":"回头我发给你们","start":27},{"quote":"新婚快乐","start":37}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"回头我发给你们","start":27},{"quote":"新婚快乐","start":37}]},"takeaway":{"text":"拍好的一张合照连同简短祝福一起送给新人","evidence":[{"quote":"我也拍了一张","start":15},{"quote":"回头我发给你们","start":27},{"quote":"新婚快乐","start":37}]},"operationEvidence":[{"quote":"我也拍了一张","start":15},{"quote":"回头我发给你们","start":27},{"quote":"新婚快乐","start":37}],"claims":[]},
  {"id":"W051","sha256":"95fe4680db3e67dea864780fa659310341a9b3af94912b7e5fa58a536ee86722","theme":"成为自己人","operation":"echo","event":{"text":"手一滑","evidence":[{"quote":"手一滑","start":47}]},"process":{"text":"由生到熟","evidence":[{"quote":"手一滑","start":47},{"quote":"老有这么些乐呵事儿","start":112}]},"outcome":{"text":"希望关系延续","evidence":[{"quote":"老有这么些乐呵事儿","start":112}]},"takeaway":{"text":"从郑重打招呼到能在小群里开玩笑，盼这份自在继续","evidence":[{"quote":"手一滑","start":47},{"quote":"老有这么些乐呵事儿","start":112}]},"operationEvidence":[{"quote":"手一滑","start":47},{"quote":"老有这么些乐呵事儿","start":112}],"claims":[]},
  {"id":"W052","sha256":"00b9a1f7821256ca26f1251a564c21ede2e97a8546a5b3f496308992ede85927","theme":"被认真对待","operation":"exchange","event":{"text":"他是给你打手电那个","evidence":[{"quote":"他是给你打手电那个","start":39}]},"process":{"text":"被纠正后重新认识","evidence":[{"quote":"他是给你打手电那个","start":39},{"quote":"你们俩人都好","start":70},{"quote":"这回记住了","start":61}]},"outcome":{"text":"认清不同人的付出","evidence":[{"quote":"你们俩人都好","start":70},{"quote":"这回记住了","start":61}]},"takeaway":{"text":"有人纠正了谁递碗、谁打手电的记忆，讲述者随后肯定两个人都好","evidence":[{"quote":"他是给你打手电那个","start":39},{"quote":"你们俩人都好","start":70},{"quote":"这回记住了","start":61},{"quote":"那次是我","start":34},{"quote":"我们这些做邻居的心里有数","start":77}]},"operationEvidence":[{"quote":"他是给你打手电那个","start":39},{"quote":"你们俩人都好","start":70},{"quote":"这回记住了","start":61}],"claims":[{"path":"dialogue","kind":"纠正对象","meaning":"纠正对方把两个人所做的事弄混","quote":{"quote":"他是给你打手电那个","start":39},"time":"past","mode":"asserted","replyTo":{"quote":"一双手从车底下给我递空碗","start":20}}]},
  {"id":"W053","sha256":"49d634823f6ec90999c6097f3c0a0984630b57ac87232f7277cb28bf7cb31be9","theme":"长久的默契","operation":"echo","event":{"text":"冲我一抬下巴","evidence":[{"quote":"冲我一抬下巴","start":27}]},"process":{"text":"熟悉动作再次出现","evidence":[{"quote":"冲我一抬下巴","start":27},{"quote":"听你叫我那一声","start":231},{"quote":"还是挺亲的","start":239}]},"outcome":{"text":"亲密得到确认","evidence":[{"quote":"听你叫我那一声","start":231},{"quote":"还是挺亲的","start":239}]},"takeaway":{"text":"今天招呼的方式让旧日熟悉感一下回来","evidence":[{"quote":"冲我一抬下巴","start":27},{"quote":"听你叫我那一声","start":231},{"quote":"还是挺亲的","start":239}]},"operationEvidence":[{"quote":"冲我一抬下巴","start":27},{"quote":"听你叫我那一声","start":231},{"quote":"还是挺亲的","start":239}],"claims":[]},
  {"id":"W054","sha256":"26662f2a7538eecb51058483385907d5579a7b60607f6fd113ea2221e19c41fc","theme":"见证成长","operation":"echo","event":{"text":"在镜子前头转半圈","evidence":[{"quote":"在镜子前头转半圈","start":10}]},"process":{"text":"旧习惯再现","evidence":[{"quote":"在镜子前头转半圈","start":10},{"quote":"你就放心转","start":35},{"quote":"也算沾你的喜气啦","start":58}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"你就放心转","start":35},{"quote":"也算沾你的喜气啦","start":58}]},"takeaway":{"text":"讲述者提起对方来店里照镜子时爱转半圈，今天笑着请她放心转","evidence":[{"quote":"在镜子前头转半圈","start":10},{"quote":"你就放心转","start":35},{"quote":"也算沾你的喜气啦","start":58},{"quote":"你每回进我店里","start":0}]},"operationEvidence":[{"quote":"在镜子前头转半圈","start":10},{"quote":"你就放心转","start":35},{"quote":"也算沾你的喜气啦","start":58}],"claims":[]},
  {"id":"W055","sha256":"18eae0c1f5016b8c638653081b4b866d16fec3cc33e895efa5af3fd7edb0d48f","theme":"平常日子的好","operation":"invite","event":{"text":"两张脸一块儿朝我笑","evidence":[{"quote":"两张脸一块儿朝我笑","start":25}]},"process":{"text":"回忆引出邀请","evidence":[{"quote":"两张脸一块儿朝我笑","start":25},{"quote":"下回还是坐小姨对面啊","start":45}]},"outcome":{"text":"留待将来","evidence":[{"quote":"下回还是坐小姨对面啊","start":45}]},"takeaway":{"text":"小姨喜欢两人同时抬头笑的情景，盼下回再坐对面","evidence":[{"quote":"两张脸一块儿朝我笑","start":25},{"quote":"下回还是坐小姨对面啊","start":45}]},"operationEvidence":[{"quote":"两张脸一块儿朝我笑","start":25},{"quote":"下回还是坐小姨对面啊","start":45}],"claims":[]},
  {"id":"W056","sha256":"1f3344e374ce567d441e543f3eefc03f2b0fcf2300b5a04e0c01e03a42ed6d49","theme":"成为自己人","operation":"reveal","event":{"text":"多添一双筷子的那个","evidence":[{"quote":"多添一双筷子的那个","start":21}]},"process":{"text":"由生到熟","evidence":[{"quote":"多添一双筷子的那个","start":21},{"quote":"最近见他们没有","start":125},{"quote":"没白添","start":147}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"最近见他们没有","start":125},{"quote":"没白添","start":147}]},"takeaway":{"text":"当初跟来吃饭的人后来与两位分别交成了朋友","evidence":[{"quote":"多添一双筷子的那个","start":21},{"quote":"最近见他们没有","start":125},{"quote":"没白添","start":147}]},"operationEvidence":[{"quote":"多添一双筷子的那个","start":21},{"quote":"最近见他们没有","start":125},{"quote":"没白添","start":147}],"claims":[]},
  {"id":"W057","sha256":"77256aebb14b3dc0eab4b2bf9dec39cbf5fba75c32937ab5e358b547ff8bc0b0","theme":"长久的默契","operation":"echo","event":{"text":"下课还是得走过去找他","evidence":[{"quote":"下课还是得走过去找他","start":33}]},"process":{"text":"关系跨时间延续","evidence":[{"quote":"下课还是得走过去找他","start":33},{"quote":"拿起手机还是想发给你","start":60}]},"outcome":{"text":"亲密得到确认","evidence":[{"quote":"拿起手机还是想发给你","start":60}]},"takeaway":{"text":"隔开座位也一直想去找对方，如今仍习惯分享好消息","evidence":[{"quote":"下课还是得走过去找他","start":33},{"quote":"拿起手机还是想发给你","start":60}]},"operationEvidence":[{"quote":"下课还是得走过去找他","start":33},{"quote":"拿起手机还是想发给你","start":60}],"claims":[]},
  {"id":"W058","sha256":"3917eda29c87573bc67ad41708c43b5767153cc415196e5d3c1d23e9ccbb1f4d","theme":"平常日子的好","operation":"reveal","event":{"text":"你还给我买了一个","evidence":[{"quote":"你还给我买了一个","start":143}]},"process":{"text":"重新理解经历","evidence":[{"quote":"你还给我买了一个","start":143},{"quote":"我就是爱跟她溜达","start":287},{"quote":"有好多这种早上","start":326}]},"outcome":{"text":"理解相伴的意义","evidence":[{"quote":"我就是爱跟她溜达","start":287},{"quote":"有好多这种早上","start":326}]},"takeaway":{"text":"早市具体买什么已经不重要，讲述者珍惜的是一起溜达","evidence":[{"quote":"你还给我买了一个","start":143},{"quote":"我就是爱跟她溜达","start":287},{"quote":"有好多这种早上","start":326}]},"operationEvidence":[{"quote":"你还给我买了一个","start":143},{"quote":"我就是爱跟她溜达","start":287},{"quote":"有好多这种早上","start":326}],"claims":[]},
  {"id":"W060","sha256":"795af5e4c7ac970de0ed4c66b188fa9eee59b8be1bb5704ef44483c5be1cc6aa","theme":"成为自己人","operation":"converge","event":{"text":"那次拼桌","evidence":[{"quote":"那次拼桌","start":0}]},"process":{"text":"从拼桌到成为一群人","evidence":[{"quote":"那次拼桌","start":0},{"quote":"再也不用两头发消息凑人了","start":91},{"quote":"给我留个位子啊","start":176}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"再也不用两头发消息凑人了","start":91},{"quote":"给我留个位子啊","start":176}]},"takeaway":{"text":"偶然的一桌饭把两边的人凑成了一群","evidence":[{"quote":"那次拼桌","start":0},{"quote":"再也不用两头发消息凑人了","start":91},{"quote":"给我留个位子啊","start":176}]},"operationEvidence":[{"quote":"那次拼桌","start":0},{"quote":"再也不用两头发消息凑人了","start":91},{"quote":"给我留个位子啊","start":176}],"claims":[]},
  {"id":"W061","sha256":"7df4c5b1d0d2b679476e7100a6dd5538af872a4b98e2fe07d97121dae886dab8","theme":"成为自己人","operation":"acknowledge","event":{"text":"坐那儿陪我扯了半天","evidence":[{"quote":"坐那儿陪我扯了半天","start":70}]},"process":{"text":"补说当时心意","evidence":[{"quote":"坐那儿陪我扯了半天","start":70},{"quote":"我心里特别热乎","start":82},{"quote":"真心疼你们两个","start":135}]},"outcome":{"text":"公开表达亲近","evidence":[{"quote":"我心里特别热乎","start":82},{"quote":"真心疼你们两个","start":135}]},"takeaway":{"text":"上回没说出口的亲近，二叔今天当面说给两人听","evidence":[{"quote":"坐那儿陪我扯了半天","start":70},{"quote":"我心里特别热乎","start":82},{"quote":"真心疼你们两个","start":135},{"quote":"今天二叔得当面说一句","start":124}]},"operationEvidence":[{"quote":"坐那儿陪我扯了半天","start":70},{"quote":"我心里特别热乎","start":82},{"quote":"真心疼你们两个","start":135}],"claims":[]},
  {"id":"W062","sha256":"dc5858553ef8054ea5f2618ef173a6c01bdec2929774174c530d6eafa8ab8423","theme":"被认真对待","operation":"withdraw","event":{"text":"趿拉着拖鞋出去了 … 你才回来","evidence":[{"quote":"趿拉着拖鞋出去了","start":152},{"quote":"你才回来","start":197}]},"process":{"text":"退开给人留空间","evidence":[{"quote":"趿拉着拖鞋出去了","start":152},{"quote":"你才回来","start":197},{"quote":"你是怕我没说完","start":267},{"quote":"那天让我一个人安安心心打完那通电话","start":302}]},"outcome":{"text":"心意被理解","evidence":[{"quote":"你是怕我没说完","start":267},{"quote":"那天让我一个人安安心心打完那通电话","start":302}]},"takeaway":{"text":"讲述者后来把对方的走开理解为给自己留出安心通话的时间，今天终于说出谢谢","evidence":[{"quote":"趿拉着拖鞋出去了","start":152},{"quote":"你才回来","start":197},{"quote":"你是怕我没说完","start":267},{"quote":"那天让我一个人安安心心打完那通电话","start":302},{"quote":"我这才知道","start":261},{"quote":"谢谢你呀","start":328}]},"operationEvidence":[{"quote":"趿拉着拖鞋出去了","start":152},{"quote":"你才回来","start":197},{"quote":"你是怕我没说完","start":267},{"quote":"那天让我一个人安安心心打完那通电话","start":302}],"claims":[{"path":"story","kind":"亲历动作","meaning":"对方先出了门，等讲述者洗好脸才回来","quote":{"quote":"趿拉着拖鞋出去了","start":152},"time":"past","mode":"asserted"},{"path":"story","kind":"转述","meaning":"在隔壁待了很久是后来间接得知的","quote":{"quote":"过了几天我听隔壁的同学说","start":219},"time":"past","mode":"reported"},{"path":"emotion","kind":"过去的感受","meaning":"讲述者事后回忆自己当时觉得丢脸","quote":{"quote":"那会儿觉得丢脸","start":275},"time":"past","mode":"asserted","actor":"讲述者"},{"path":"intent","kind":"迟到的感谢","meaning":"今天把当时没来得及说的感谢当面讲出来","quote":{"quote":"今天我终于能告诉你","start":292},"time":"present","mode":"asserted","actor":"讲述者","target":"当时的朋友","cause":{"quote":"那天让我一个人安安心心打完那通电话","start":302}}]},
  {"id":"W063","sha256":"6af4476db7705e21c287967cf31cc3e397ef178be9a0985f4e0515bd7605f6f4","theme":"今天终于相聚","operation":"sustain","event":{"text":"坐在晚班车上还在想","evidence":[{"quote":"坐在晚班车上还在想","start":2}]},"process":{"text":"期待变成眼前事实","evidence":[{"quote":"坐在晚班车上还在想","start":2},{"quote":"哎，这就坐到了","start":29}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"哎，这就坐到了","start":29}]},"takeaway":{"text":"从车上想象相见到真正坐在新人面前","evidence":[{"quote":"坐在晚班车上还在想","start":2},{"quote":"哎，这就坐到了","start":29}]},"operationEvidence":[{"quote":"坐在晚班车上还在想","start":2},{"quote":"哎，这就坐到了","start":29}],"claims":[]},
  {"id":"W064","sha256":"de300345f9162689777c7a13a3a663a4800529a787149f64293a47c12abc0c64","theme":"为两人道喜","operation":"echo","event":{"text":"一个劲儿地捏 … 我也使劲捏她一下","evidence":[{"quote":"一个劲儿地捏","start":17},{"quote":"我也使劲捏她一下","start":33}]},"process":{"text":"触觉动作互相回应","evidence":[{"quote":"一个劲儿地捏","start":17},{"quote":"我也使劲捏她一下","start":33},{"quote":"我看见啦","start":43},{"quote":"往后家里常有笑声","start":63}]},"outcome":{"text":"共同见证","evidence":[{"quote":"我看见啦","start":43},{"quote":"往后家里常有笑声","start":63}]},"takeaway":{"text":"讲述者和对方的母亲互相捏手来回应眼前的一幕，又祝两人顺顺当当","evidence":[{"quote":"一个劲儿地捏","start":17},{"quote":"我也使劲捏她一下","start":33},{"quote":"我看见啦","start":43},{"quote":"往后家里常有笑声","start":63},{"quote":"你妈今天高兴得呀","start":3},{"quote":"阿姨祝你们俩顺顺当当","start":52}]},"operationEvidence":[{"quote":"一个劲儿地捏","start":17},{"quote":"我也使劲捏她一下","start":33},{"quote":"我看见啦","start":43},{"quote":"往后家里常有笑声","start":63}],"claims":[]},
  {"id":"W065","sha256":"f043058400d31008a283d63603e8971b18054a8067f5df47c232da6fc5b983f3","theme":"长久的默契","operation":"echo","event":{"text":"先往她坐的地方瞅","evidence":[{"quote":"先往她坐的地方瞅","start":79}]},"process":{"text":"熟悉动作再次出现","evidence":[{"quote":"先往她坐的地方瞅","start":79},{"quote":"又看见你那个眼神了","start":99}]},"outcome":{"text":"辨认出日常默契","evidence":[{"quote":"又看见你那个眼神了","start":99}]},"takeaway":{"text":"讲述者在婚礼上又看见打球时那个熟悉的眼神，为对方高兴","evidence":[{"quote":"先往她坐的地方瞅","start":79},{"quote":"又看见你那个眼神了","start":99},{"quote":"咱俩打那么多年球了","start":25},{"quote":"我替你高兴","start":114}]},"operationEvidence":[{"quote":"先往她坐的地方瞅","start":79},{"quote":"又看见你那个眼神了","start":99}],"claims":[]},
  {"id":"W066","sha256":"da4d25879373e0618ca3f204f600745356ce7701164766c8360a40014cd6e966","theme":"被认真对待","operation":"exchange","event":{"text":"隔那么老远你们就抬手招呼我","evidence":[{"quote":"隔那么老远你们就抬手招呼我","start":72}]},"process":{"text":"主动招呼打消顾虑","evidence":[{"quote":"隔那么老远你们就抬手招呼我","start":72},{"quote":"人家可没躲着我","start":93},{"quote":"我也盼着路上碰见你们","start":110}]},"outcome":{"text":"亲密得到确认","evidence":[{"quote":"人家可没躲着我","start":93},{"quote":"我也盼着路上碰见你们","start":110}]},"takeaway":{"text":"一再被远远招手相迎，让讲述者觉得对方乐意听自己说话","evidence":[{"quote":"隔那么老远你们就抬手招呼我","start":72},{"quote":"人家可没躲着我","start":93},{"quote":"我也盼着路上碰见你们","start":110},{"quote":"我说人家乐意听啊","start":56}]},"operationEvidence":[{"quote":"隔那么老远你们就抬手招呼我","start":72},{"quote":"人家可没躲着我","start":93},{"quote":"我也盼着路上碰见你们","start":110}],"claims":[]},
  {"id":"W067","sha256":"82c717392d61add1586afb63ff0455e6f17b9a22179b04af497470e7d8d56252","theme":"为两人道喜","operation":"accent","event":{"text":"我看你紧张半天了","evidence":[{"quote":"我看你紧张半天了","start":18}]},"process":{"text":"现场逗笑","evidence":[{"quote":"我看你紧张半天了","start":18},{"quote":"妹夫，你也乐一个","start":9},{"quote":"祝福你俩","start":34}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"妹夫，你也乐一个","start":9},{"quote":"祝福你俩","start":34}]},"takeaway":{"text":"先逗看起来紧张的妹夫笑，再把祝福送给两人","evidence":[{"quote":"我看你紧张半天了","start":18},{"quote":"妹夫，你也乐一个","start":9},{"quote":"祝福你俩","start":34}]},"operationEvidence":[{"quote":"我看你紧张半天了","start":18},{"quote":"妹夫，你也乐一个","start":9},{"quote":"祝福你俩","start":34}],"claims":[]},
  {"id":"W068","sha256":"7f04d04f4553c26adcefc9a28e6cc57d2ae2b8cbb7ed5d6ff4301c8e97371679","theme":"成为自己人","operation":"acknowledge","event":{"text":"头几次见面 … 我压根儿没叫他","evidence":[{"quote":"头几次见面","start":2},{"quote":"我压根儿没叫他","start":350}]},"process":{"text":"由生到熟","evidence":[{"quote":"头几次见面","start":2},{"quote":"我压根儿没叫他","start":350},{"quote":"说两边我都熟","start":452}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"说两边我都熟","start":452}]},"takeaway":{"text":"从只认识一方走到和两人分别交朋友，今天能说两边都熟","evidence":[{"quote":"头几次见面","start":2},{"quote":"我压根儿没叫他","start":350},{"quote":"说两边我都熟","start":452}]},"operationEvidence":[{"quote":"头几次见面","start":2},{"quote":"我压根儿没叫他","start":350},{"quote":"说两边我都熟","start":452}],"claims":[]},
  {"id":"W069","sha256":"5693b920f78ead9c912645f9428002a20cc52b113ad72e8b4546b9906d0b0558","theme":"今天终于相聚","operation":"converge","event":{"text":"我们一块儿喊你的小名","evidence":[{"quote":"我们一块儿喊你的小名","start":126}]},"process":{"text":"招呼众人合照并道喜","evidence":[{"quote":"我们一块儿喊你的小名","start":126},{"quote":"咱五个人的照片","start":156},{"quote":"祝你们新婚快乐","start":203}]},"outcome":{"text":"希望留下共同记忆","evidence":[{"quote":"咱五个人的照片","start":156},{"quote":"祝你们新婚快乐","start":203}]},"takeaway":{"text":"几位旧友想让新人站在中间，留下五个人的合照并送上祝福","evidence":[{"quote":"我们一块儿喊你的小名","start":126},{"quote":"咱五个人的照片","start":156},{"quote":"祝你们新婚快乐","start":203}]},"operationEvidence":[{"quote":"我们一块儿喊你的小名","start":126},{"quote":"咱五个人的照片","start":156},{"quote":"祝你们新婚快乐","start":203}],"claims":[]},
  {"id":"W070","sha256":"3e380168e486834d60bf56f24e222bf41c918183bb2ce79b390f76d7f7c6f64b","theme":"平常日子的好","operation":"sustain","event":{"text":"那壶茶续了三次水我都没看表","evidence":[{"quote":"那壶茶续了三次水我都没看表","start":35}]},"process":{"text":"把平常的心意明说","evidence":[{"quote":"那壶茶续了三次水我都没看表","start":35},{"quote":"跟你们俩待着就这么舒服","start":49},{"quote":"日子过得舒坦","start":64}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"跟你们俩待着就这么舒服","start":49},{"quote":"日子过得舒坦","start":64}]},"takeaway":{"text":"不看表的自在相处，是想送给两人的生活愿望","evidence":[{"quote":"那壶茶续了三次水我都没看表","start":35},{"quote":"跟你们俩待着就这么舒服","start":49},{"quote":"日子过得舒坦","start":64}]},"operationEvidence":[{"quote":"那壶茶续了三次水我都没看表","start":35},{"quote":"跟你们俩待着就这么舒服","start":49},{"quote":"日子过得舒坦","start":64}],"claims":[]},
  {"id":"W071","sha256":"0fb8b49365dc5d98e133d3f8eafeda99a093ee627c0006533765b0f86d742453","theme":"平常日子的好","operation":"parallel","event":{"text":"他看球，我戴着耳机听歌","evidence":[{"quote":"他看球，我戴着耳机听歌","start":19}]},"process":{"text":"各做各的彼此相伴","evidence":[{"quote":"他看球，我戴着耳机听歌","start":19},{"quote":"好多这样舒舒服服的周末","start":73}]},"outcome":{"text":"愿望落在生活里","evidence":[{"quote":"好多这样舒舒服服的周末","start":73}]},"takeaway":{"text":"把夫妻各做喜欢的事也能舒服相伴的周末送作祝愿","evidence":[{"quote":"他看球，我戴着耳机听歌","start":19},{"quote":"好多这样舒舒服服的周末","start":73}]},"operationEvidence":[{"quote":"他看球，我戴着耳机听歌","start":19},{"quote":"好多这样舒舒服服的周末","start":73}],"claims":[{"path":"story","kind":"并行活动","meaning":"同一段时间两个人各做自己喜欢的事","quote":{"quote":"他看球，我戴着耳机听歌","start":19},"time":"habitual","mode":"asserted"},{"path":"intent","kind":"生活愿望","meaning":"把这种周末的舒适感祝给新人","quote":{"quote":"也祝你俩有好多这样舒舒服服的周末呀","start":68},"time":"future","mode":"wish","actor":"讲述者","target":"新人两位"}]},
  {"id":"W072","sha256":"e8e05bd77a18ed3755ec7eb75cfe410880ced0792fe453ee50cecf17963cc404","theme":"被认真对待","operation":"resume","event":{"text":"她还扭头问我 … 那只鸟到底是谁家的","evidence":[{"quote":"她还扭头问我","start":14},{"quote":"那只鸟到底是谁家的","start":25}]},"process":{"text":"主动接回未完的话","evidence":[{"quote":"她还扭头问我","start":14},{"quote":"那只鸟到底是谁家的","start":25},{"quote":"只有她记得我的话还没讲完","start":39},{"quote":"另一个还记得问","start":88}]},"outcome":{"text":"心意被理解","evidence":[{"quote":"只有她记得我的话还没讲完","start":39},{"quote":"另一个还记得问","start":88}]},"takeaway":{"text":"讲述者珍惜被人记得并追问的体验，也盼两人以后这样交谈","evidence":[{"quote":"她还扭头问我","start":14},{"quote":"那只鸟到底是谁家的","start":25},{"quote":"只有她记得我的话还没讲完","start":39},{"quote":"另一个还记得问","start":88}]},"operationEvidence":[{"quote":"她还扭头问我","start":14},{"quote":"那只鸟到底是谁家的","start":25},{"quote":"只有她记得我的话还没讲完","start":39},{"quote":"另一个还记得问","start":88}],"claims":[{"path":"story","kind":"实际追问","meaning":"事情发生在上一次聚餐","quote":{"quote":"她还扭头问我","start":14},"time":"past","mode":"asserted","actor":"她","target":"讲述者"},{"path":"intent","kind":"未来愿望","meaning":"希望新人之间也会接续被打断的话","quote":{"quote":"往后你俩吃饭","start":57},"time":"future","mode":"wish","actor":"讲述者","target":"新人两位"},{"path":"dialogue","kind":"想象中的追问","meaning":"讲述者举例想象新人以后的交谈","quote":{"quote":"哎，后来怎么啦","start":96},"time":"future","mode":"hypothetical"}]},
  {"id":"W073","sha256":"6604e351c6c8f36077c45f46cd87c01beb035a519d47da8fef0bb44a9085dc16","theme":"平常日子的好","operation":"exchange","event":{"text":"让我捎个好","evidence":[{"quote":"让我捎个好","start":60}]},"process":{"text":"多方叮嘱和打趣","evidence":[{"quote":"让我捎个好","start":60},{"quote":"场地那头的位子给你俩留着","start":78},{"quote":"先好好睡个懒觉","start":109}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"场地那头的位子给你俩留着","start":78},{"quote":"先好好睡个懒觉","start":109}]},"takeaway":{"text":"捎问候和约打球被一句先休息接过去，关心从几个方向表达","evidence":[{"quote":"让我捎个好","start":60},{"quote":"场地那头的位子给你俩留着","start":78},{"quote":"先好好睡个懒觉","start":109}]},"operationEvidence":[{"quote":"让我捎个好","start":60},{"quote":"场地那头的位子给你俩留着","start":78},{"quote":"先好好睡个懒觉","start":109}],"claims":[]},
  {"id":"W074","sha256":"875f66e87abcec1c04f4e01d72988b2cfe3e9ec7721820e12ff8b303dea57e2c","theme":"长久的默契","operation":"echo","event":{"text":"半截绿篷子","evidence":[{"quote":"半截绿篷子","start":43}]},"process":{"text":"猜谜习惯延续","evidence":[{"quote":"半截绿篷子","start":43},{"quote":"今天这张我不考你了","start":123},{"quote":"想好好拍一张你们俩的","start":134}]},"outcome":{"text":"留下共同记忆","evidence":[{"quote":"今天这张我不考你了","start":123},{"quote":"想好好拍一张你们俩的","start":134}]},"takeaway":{"text":"从看半张照片猜地点的游戏，讲到今天想认真给两人拍一张完整照片","evidence":[{"quote":"半截绿篷子","start":43},{"quote":"今天这张我不考你了","start":123},{"quote":"想好好拍一张你们俩的","start":134},{"quote":"你居然知道是哪家卖葱油饼的","start":56}]},"operationEvidence":[{"quote":"半截绿篷子","start":43},{"quote":"今天这张我不考你了","start":123},{"quote":"想好好拍一张你们俩的","start":134}],"claims":[]},
  {"id":"W075","sha256":"228284601fb8e4828619614afbd85aae94b3545315d2b4c882b094747fdc8dad","theme":"成为自己人","operation":"acknowledge","event":{"text":"有事找你告我哥的状","evidence":[{"quote":"有事找你告我哥的状","start":6}]},"process":{"text":"借玩笑确认关系","evidence":[{"quote":"有事找你告我哥的状","start":6},{"quote":"算正式有门路了吧","start":18},{"quote":"我是真替你高兴","start":43}]},"outcome":{"text":"表达喜悦","evidence":[{"quote":"算正式有门路了吧","start":18},{"quote":"我是真替你高兴","start":43}]},"takeaway":{"text":"借向嫂子告状的玩笑，说出对关系正式确定的高兴","evidence":[{"quote":"有事找你告我哥的状","start":6},{"quote":"算正式有门路了吧","start":18},{"quote":"我是真替你高兴","start":43}]},"operationEvidence":[{"quote":"有事找你告我哥的状","start":6},{"quote":"算正式有门路了吧","start":18},{"quote":"我是真替你高兴","start":43}],"claims":[]},
  {"id":"W076","sha256":"fb644e2b2e2b165acb91298f18b1a332c2d14d59089db235092419630678d3ab","theme":"为两人道喜","operation":"exchange","event":{"text":"今天不用开会 … 我猜是可以下班了","evidence":[{"quote":"今天不用开会","start":27},{"quote":"我猜是可以下班了","start":35}]},"process":{"text":"猜测后揭出本意","evidence":[{"quote":"今天不用开会","start":27},{"quote":"我猜是可以下班了","start":35},{"quote":"我本来想说辛苦了","start":45},{"quote":"好好享受今天","start":120}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"我本来想说辛苦了","start":45},{"quote":"好好享受今天","start":120}]},"takeaway":{"text":"几句有关开会和下班的玩笑，最后落在请两位好好享受今天","evidence":[{"quote":"今天不用开会","start":27},{"quote":"我猜是可以下班了","start":35},{"quote":"我本来想说辛苦了","start":45},{"quote":"好好享受今天","start":120},{"quote":"我替你点下班","start":127}]},"operationEvidence":[{"quote":"今天不用开会","start":27},{"quote":"我猜是可以下班了","start":35},{"quote":"我本来想说辛苦了","start":45},{"quote":"好好享受今天","start":120}],"claims":[{"path":"dialogue","kind":"纠正玩笑的解读","meaning":"前两句是猜测，本人随后说明原本想说什么","quote":{"quote":"我本来想说辛苦了","start":45},"time":"present","mode":"asserted","replyTo":{"quote":"我猜是可以下班了","start":35}}]},
  {"id":"W077","sha256":"3f66f43dd67a278e618ddb18ceebb11f60458867066c893756d710614dd67eaf","theme":"长久的默契","operation":"echo","event":{"text":"拿树叶付行吗","evidence":[{"quote":"拿树叶付行吗","start":223}]},"process":{"text":"旧玩笑得到回应","evidence":[{"quote":"拿树叶付行吗","start":223},{"quote":"还想找她玩儿的人","start":312},{"quote":"你俩能天天在一块儿","start":321}]},"outcome":{"text":"亲密得到确认","evidence":[{"quote":"还想找她玩儿的人","start":312},{"quote":"你俩能天天在一块儿","start":321}]},"takeaway":{"text":"儿时玩笑多年后仍能接住，讲述者为新人能每天相伴高兴","evidence":[{"quote":"拿树叶付行吗","start":223},{"quote":"还想找她玩儿的人","start":312},{"quote":"你俩能天天在一块儿","start":321}]},"operationEvidence":[{"quote":"拿树叶付行吗","start":223},{"quote":"还想找她玩儿的人","start":312},{"quote":"你俩能天天在一块儿","start":321}],"claims":[]},
  {"id":"W079","sha256":"960628d63096685bdcacac8e40e1b3227743a56cb544995f806e9be4f9de724d","theme":"成为自己人","operation":"converge","event":{"text":"他哪回来得晚 … 他什么时候到","evidence":[{"quote":"他哪回来得晚","start":46},{"quote":"他什么时候到","start":59}]},"process":{"text":"多人先后认领同一句话","evidence":[{"quote":"他哪回来得晚","start":46},{"quote":"他什么时候到","start":59},{"quote":"我们这些老同学是真开心","start":117},{"quote":"这句算我们两个人的","start":132}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"我们这些老同学是真开心","start":117},{"quote":"这句算我们两个人的","start":132}]},"takeaway":{"text":"从被带来的人到大家等的人，末句由另一位认领共同心意","evidence":[{"quote":"他哪回来得晚","start":46},{"quote":"他什么时候到","start":59},{"quote":"我们这些老同学是真开心","start":117},{"quote":"这句算我们两个人的","start":132}]},"operationEvidence":[{"quote":"他哪回来得晚","start":46},{"quote":"他什么时候到","start":59},{"quote":"我们这些老同学是真开心","start":117},{"quote":"这句算我们两个人的","start":132}],"claims":[{"path":"story","kind":"关系随时间变化","meaning":"从带来的人到缺席时大家会问的人","quote":{"quote":"他什么时候到","start":59},"time":"past","mode":"question"},{"path":"emotion","kind":"当下的喜悦","meaning":"老同学替两人成家高兴","quote":{"quote":"我们这些老同学是真开心","start":117},"time":"present","mode":"asserted","actor":"老同学","target":"新人两位","cause":{"quote":"看你们俩成了一家人","start":107}},{"path":"dialogue","kind":"共同认领","meaning":"后一位发言人把上一句的心意认作两人共有","quote":{"quote":"这句算我们两个人的","start":132},"time":"present","mode":"asserted","actor":"后一句的发言人","replyTo":{"quote":"我们这些老同学是真开心","start":117}}]},
  {"id":"W080","sha256":"05c8dbbacc911b300540e82d3c139e1116ef58db7f3d6f86e0dd533a1910faa7","theme":"成为自己人","operation":"acknowledge","event":{"text":"你叫我一声爷爷","evidence":[{"quote":"你叫我一声爷爷","start":15}]},"process":{"text":"称谓得到回应","evidence":[{"quote":"你叫我一声爷爷","start":15},{"quote":"我高兴了半天","start":23},{"quote":"正儿八经喝上你们的喜酒了","start":35}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"我高兴了半天","start":23},{"quote":"正儿八经喝上你们的喜酒了","start":35}]},"takeaway":{"text":"讲述者记得对方曾喊自己一声爷爷，今天终于喝上喜酒","evidence":[{"quote":"你叫我一声爷爷","start":15},{"quote":"我高兴了半天","start":23},{"quote":"正儿八经喝上你们的喜酒了","start":35}]},"operationEvidence":[{"quote":"你叫我一声爷爷","start":15},{"quote":"我高兴了半天","start":23},{"quote":"正儿八经喝上你们的喜酒了","start":35}],"claims":[]},
  {"id":"W081","sha256":"ca4388c6076df358b94277c8144ad32f42f3cc42191b05db4b4045f46752131a","theme":"为两人道喜","operation":"sustain","event":{"text":"画了两颗剥了一半的喜糖","evidence":[{"quote":"画了两颗剥了一半的喜糖","start":57}]},"process":{"text":"亲手准备礼物","evidence":[{"quote":"画了两颗剥了一半的喜糖","start":57},{"quote":"收好我的小卡","start":137},{"quote":"新婚快乐呀","start":131}]},"outcome":{"text":"表达祝贺","evidence":[{"quote":"收好我的小卡","start":137},{"quote":"新婚快乐呀","start":131}]},"takeaway":{"text":"讲述者用亲手画的小卡向两人道喜","evidence":[{"quote":"画了两颗剥了一半的喜糖","start":57},{"quote":"收好我的小卡","start":137},{"quote":"新婚快乐呀","start":131}]},"operationEvidence":[{"quote":"画了两颗剥了一半的喜糖","start":57},{"quote":"收好我的小卡","start":137},{"quote":"新婚快乐呀","start":131}],"claims":[]},
  {"id":"W082","sha256":"bd094d640b70eb31bd2d357b7abeb92ed257f60587994c1ef928ce0653123240","theme":"今天终于相聚","operation":"sustain","event":{"text":"把咱们分到一桌","evidence":[{"quote":"把咱们分到一桌","start":6}]},"process":{"text":"回顾相识缘分","evidence":[{"quote":"把咱们分到一桌","start":6},{"quote":"还能来喝你俩的喜酒","start":22}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"还能来喝你俩的喜酒","start":22}]},"takeaway":{"text":"同课同桌的缘分延续到今天能来参加婚礼","evidence":[{"quote":"把咱们分到一桌","start":6},{"quote":"还能来喝你俩的喜酒","start":22}]},"operationEvidence":[{"quote":"把咱们分到一桌","start":6},{"quote":"还能来喝你俩的喜酒","start":22}],"claims":[]},
  {"id":"W083","sha256":"2f72b066a9975aa37bb294bc2f0dfd6e87d3afef18f306e2cac0e38e2c2588d6","theme":"被认真对待","operation":"echo","event":{"text":"你也会往旁边挪一点儿","evidence":[{"quote":"你也会往旁边挪一点儿","start":207}]},"process":{"text":"留位动作跨时重现","evidence":[{"quote":"你也会往旁边挪一点儿","start":207},{"quote":"给你留位子了啊","start":176},{"quote":"还记得给我留个位子","start":284}]},"outcome":{"text":"心意被理解","evidence":[{"quote":"给你留位子了啊","start":176},{"quote":"还记得给我留个位子","start":284}]},"takeaway":{"text":"从操场到婚礼，再一次为自己留位让久未常见的朋友安心","evidence":[{"quote":"你也会往旁边挪一点儿","start":207},{"quote":"给你留位子了啊","start":176},{"quote":"还记得给我留个位子","start":284}]},"operationEvidence":[{"quote":"你也会往旁边挪一点儿","start":207},{"quote":"给你留位子了啊","start":176},{"quote":"还记得给我留个位子","start":284}],"claims":[]},
  {"id":"W085","sha256":"6bdff83adca67449bd44b2e196de6302dcdeb1d09258c9a52a5aa5cedf7d4e24","theme":"今天终于相聚","operation":"converge","event":{"text":"总有一个负责拍","evidence":[{"quote":"总有一个负责拍","start":35}]},"process":{"text":"补全合影","evidence":[{"quote":"总有一个负责拍","start":35},{"quote":"跟你们俩好好合了一张影","start":13},{"quote":"我要洗一张摆桌上","start":62}]},"outcome":{"text":"留下共同记忆","evidence":[{"quote":"跟你们俩好好合了一张影","start":13},{"quote":"我要洗一张摆桌上","start":62}]},"takeaway":{"text":"平时总有人没入镜，今天终于留下三个人的合影","evidence":[{"quote":"总有一个负责拍","start":35},{"quote":"跟你们俩好好合了一张影","start":13},{"quote":"我要洗一张摆桌上","start":62}]},"operationEvidence":[{"quote":"总有一个负责拍","start":35},{"quote":"跟你们俩好好合了一张影","start":13},{"quote":"我要洗一张摆桌上","start":62}],"claims":[]},
  {"id":"W086","sha256":"a92933bfde70f01b2d197b9b522158c3bf518e7d4141cf28ea8e40d0307d0c69","theme":"见证成长","operation":"echo","event":{"text":"给你妈理袖口 … 喊你帮她穿根针","evidence":[{"quote":"给你妈理袖口","start":11},{"quote":"喊你帮她穿根针","start":41}]},"process":{"text":"过去与今天呼应","evidence":[{"quote":"给你妈理袖口","start":11},{"quote":"喊你帮她穿根针","start":41},{"quote":"一路捏着那一小截给她送回来","start":93},{"quote":"沈姨心里欢喜","start":158}]},"outcome":{"text":"辨认出一贯的体贴","evidence":[{"quote":"一路捏着那一小截给她送回来","start":93},{"quote":"沈姨心里欢喜","start":158}]},"takeaway":{"text":"理袖口唤起当年穿针后小心捏线的记忆，沈姨为熟悉的体贴高兴","evidence":[{"quote":"给你妈理袖口","start":11},{"quote":"喊你帮她穿根针","start":41},{"quote":"一路捏着那一小截给她送回来","start":93},{"quote":"沈姨心里欢喜","start":158}]},"operationEvidence":[{"quote":"给你妈理袖口","start":11},{"quote":"喊你帮她穿根针","start":41},{"quote":"一路捏着那一小截给她送回来","start":93},{"quote":"沈姨心里欢喜","start":158}],"claims":[]},
  {"id":"W087","sha256":"18e2c5754a821a655a13ff29d67ab806aef1af9efaf5f9fc878b849d3f97158e","theme":"长久的默契","operation":"exchange","event":{"text":"还行算几分啊","evidence":[{"quote":"还行算几分啊","start":30}]},"process":{"text":"调换发问与回答的位置","evidence":[{"quote":"还行算几分啊","start":30},{"quote":"我自己先报","start":82},{"quote":"十分，满分","start":88}]},"outcome":{"text":"表达喜悦","evidence":[{"quote":"我自己先报","start":82},{"quote":"十分，满分","start":88}]},"takeaway":{"text":"过去总追问别人得几分的人，今天主动报出自己的满分","evidence":[{"quote":"还行算几分啊","start":30},{"quote":"我自己先报","start":82},{"quote":"十分，满分","start":88}]},"operationEvidence":[{"quote":"还行算几分啊","start":30},{"quote":"我自己先报","start":82},{"quote":"十分，满分","start":88}],"claims":[]},
  {"id":"W088","sha256":"6e82f2842ca68f05f693c2f5b0d512329a9cc0ae1d81d7e8dcb75cdbcffaffe3","theme":"成为自己人","operation":"exchange","event":{"text":"我多叫一遍也行","evidence":[{"quote":"我多叫一遍也行","start":19}]},"process":{"text":"喊称谓并得到回应","evidence":[{"quote":"我多叫一遍也行","start":19},{"quote":"在一块儿咱家是真热闹","start":92},{"quote":"姐夫，有我呢","start":133}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"在一块儿咱家是真热闹","start":92},{"quote":"姐夫，有我呢","start":133}]},"takeaway":{"text":"来回叫姐夫和认亲的玩笑让新家庭的热闹具体可见","evidence":[{"quote":"我多叫一遍也行","start":19},{"quote":"在一块儿咱家是真热闹","start":92},{"quote":"姐夫，有我呢","start":133}]},"operationEvidence":[{"quote":"我多叫一遍也行","start":19},{"quote":"在一块儿咱家是真热闹","start":92},{"quote":"姐夫，有我呢","start":133}],"claims":[]},
  {"id":"W089","sha256":"6455106f39f37d2117367c764d8b3890f6340d33e02482125b50f1f106f0bc4d","theme":"今天终于相聚","operation":"sustain","event":{"text":"碰一面还真挺不容易的","evidence":[{"quote":"碰一面还真挺不容易的","start":15}]},"process":{"text":"久未见面终于重逢","evidence":[{"quote":"碰一面还真挺不容易的","start":15},{"quote":"今天总算见着你","start":26},{"quote":"也认识了你爱人","start":34}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"今天总算见着你","start":26},{"quote":"也认识了你爱人","start":34}]},"takeaway":{"text":"久别重逢，又有机会认识伴侣，当面表达祝愿","evidence":[{"quote":"碰一面还真挺不容易的","start":15},{"quote":"今天总算见着你","start":26},{"quote":"也认识了你爱人","start":34}]},"operationEvidence":[{"quote":"碰一面还真挺不容易的","start":15},{"quote":"今天总算见着你","start":26},{"quote":"也认识了你爱人","start":34}],"claims":[]},
  {"id":"W090","sha256":"671db04d04caaacaf3486e2b97f67f8b40e687b957c63963de5d868fb84fcdda","theme":"长久的默契","operation":"echo","event":{"text":"三个人就干坐着等下一首","evidence":[{"quote":"三个人就干坐着等下一首","start":73}]},"process":{"text":"积累共同歌单","evidence":[{"quote":"三个人就干坐着等下一首","start":73},{"quote":"把那三首加进咱们的歌单了","start":96},{"quote":"把今天这一首也加进去","start":123}]},"outcome":{"text":"共同记忆延续","evidence":[{"quote":"把那三首加进咱们的歌单了","start":96},{"quote":"把今天这一首也加进去","start":123}]},"takeaway":{"text":"把婚礼这首歌接进三个人一起听过的歌单","evidence":[{"quote":"三个人就干坐着等下一首","start":73},{"quote":"把那三首加进咱们的歌单了","start":96},{"quote":"把今天这一首也加进去","start":123}]},"operationEvidence":[{"quote":"三个人就干坐着等下一首","start":73},{"quote":"把那三首加进咱们的歌单了","start":96},{"quote":"把今天这一首也加进去","start":123}],"claims":[]},
  {"id":"W091","sha256":"bd846d1ee4118ac1dd690fcdb6957c67f01630676e7255c04ec0c98fc70820d9","theme":"被认真对待","operation":"echo","event":{"text":"你扔个球给我","evidence":[{"quote":"你扔个球给我","start":36}]},"process":{"text":"过去与今天呼应","evidence":[{"quote":"你扔个球给我","start":36},{"quote":"我这才算上了场","start":51},{"quote":"领我认一桌人","start":68}]},"outcome":{"text":"被带入群体","evidence":[{"quote":"我这才算上了场","start":51},{"quote":"领我认一桌人","start":68}]},"takeaway":{"text":"初来球场和今天赴宴，两次都有人主动把自己带进群体","evidence":[{"quote":"你扔个球给我","start":36},{"quote":"我这才算上了场","start":51},{"quote":"领我认一桌人","start":68}]},"operationEvidence":[{"quote":"你扔个球给我","start":36},{"quote":"我这才算上了场","start":51},{"quote":"领我认一桌人","start":68}],"claims":[]},
  {"id":"W092","sha256":"dee74a60dac647abbdeb3b3f6024a86bf816bf68782b9ffbe30011188e65a5b3","theme":"成为自己人","operation":"converge","event":{"text":"怕进去谁都不熟","evidence":[{"quote":"怕进去谁都不熟","start":31}]},"process":{"text":"由生到熟","evidence":[{"quote":"怕进去谁都不熟","start":31},{"quote":"坐谁旁边都能聊","start":99},{"quote":"把咱们这群人凑一块儿","start":158}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"坐谁旁边都能聊","start":99},{"quote":"把咱们这群人凑一块儿","start":158}]},"takeaway":{"text":"从怕不认识人到谁都聊得来，大家把这份亲近归功于新人","evidence":[{"quote":"怕进去谁都不熟","start":31},{"quote":"坐谁旁边都能聊","start":99},{"quote":"把咱们这群人凑一块儿","start":158}]},"operationEvidence":[{"quote":"怕进去谁都不熟","start":31},{"quote":"坐谁旁边都能聊","start":99},{"quote":"把咱们这群人凑一块儿","start":158}],"claims":[]},
  {"id":"W093","sha256":"d1fcffa87e9b6c92bdda64f7e603d40758aa29623677dbd32f99aea5014402f9","theme":"平常日子的好","operation":"parallel","event":{"text":"后来一人一床","evidence":[{"quote":"后来一人一床","start":68}]},"process":{"text":"用自身经验致意","evidence":[{"quote":"后来一人一床","start":68},{"quote":"祝你们每天都睡个踏实觉","start":129}]},"outcome":{"text":"表达祝愿","evidence":[{"quote":"祝你们每天都睡个踏实觉","start":129}]},"takeaway":{"text":"用两床被子的笑话送出过日子最实际的祝愿","evidence":[{"quote":"后来一人一床","start":68},{"quote":"祝你们每天都睡个踏实觉","start":129}]},"operationEvidence":[{"quote":"后来一人一床","start":68},{"quote":"祝你们每天都睡个踏实觉","start":129}],"claims":[]},
  {"id":"W094","sha256":"86dcd7b32c75918dcc03de74fec2e5d3d50f4249b768372c441c7be34ea7b461","theme":"期待再靠近","operation":"invite","event":{"text":"两回都坐斜对角","evidence":[{"quote":"两回都坐斜对角","start":8}]},"process":{"text":"提出未来的邀约","evidence":[{"quote":"两回都坐斜对角","start":8},{"quote":"先认真跟你们说声恭喜啊","start":36},{"quote":"改天挨着坐","start":48}]},"outcome":{"text":"留待将来","evidence":[{"quote":"先认真跟你们说声恭喜啊","start":36},{"quote":"改天挨着坐","start":48}]},"takeaway":{"text":"以前两回都坐得远，今天先道喜，把挨着坐留作下次的邀请","evidence":[{"quote":"两回都坐斜对角","start":8},{"quote":"先认真跟你们说声恭喜啊","start":36},{"quote":"改天挨着坐","start":48}]},"operationEvidence":[{"quote":"两回都坐斜对角","start":8},{"quote":"先认真跟你们说声恭喜啊","start":36},{"quote":"改天挨着坐","start":48}],"claims":[{"path":"story","kind":"事实","meaning":"过去两次聚餐都是斜对角","quote":{"quote":"两回都坐斜对角","start":8},"time":"past","mode":"asserted"},{"path":"intent","kind":"当面道喜","meaning":"在今天向两人祝贺","quote":{"quote":"今天先认真跟你们说声恭喜啊","start":34},"time":"present","mode":"asserted","actor":"讲述者","target":"新人两位"},{"path":"intent","kind":"邀请","meaning":"想以后坐在邻座","quote":{"quote":"改天挨着坐","start":48},"time":"future","mode":"wish"}]},
  {"id":"W095","sha256":"0b972a9fc733d3e9c1885205ea1263c5a14a9bea943b482aa66680bc6edaafdb","theme":"被认真对待","operation":"acknowledge","event":{"text":"我藏在第三条最后的那个问题 … 接力赛最后赢了没有","evidence":[{"quote":"我藏在第三条最后的那个问题","start":22},{"quote":"接力赛最后赢了没有","start":67}]},"process":{"text":"举例并公开肯定","evidence":[{"quote":"我藏在第三条最后的那个问题","start":22},{"quote":"接力赛最后赢了没有","start":67},{"quote":"你们两个都是合格听众","start":80}]},"outcome":{"text":"关系得到确认","evidence":[{"quote":"你们两个都是合格听众","start":80}]},"takeaway":{"text":"两人都认真听过发言人的琐事，今天公开称赞两位","evidence":[{"quote":"我藏在第三条最后的那个问题","start":22},{"quote":"接力赛最后赢了没有","start":67},{"quote":"你们两个都是合格听众","start":80}]},"operationEvidence":[{"quote":"我藏在第三条最后的那个问题","start":22},{"quote":"接力赛最后赢了没有","start":67},{"quote":"你们两个都是合格听众","start":80}],"claims":[]},
  {"id":"W096","sha256":"7b0ac109bd4fdcbb27b60e6ca0797a63c6b97d9facaaabae019170c3ce7f6303","theme":"见证成长","operation":"exchange","event":{"text":"我得仰着脸跟你说话","evidence":[{"quote":"我得仰着脸跟你说话","start":33}]},"process":{"text":"并置不同长辈的见证","evidence":[{"quote":"我得仰着脸跟你说话","start":33},{"quote":"我喜欢你这个脾气","start":131},{"quote":"今天咱们照一张吧","start":142}]},"outcome":{"text":"希望留下共同记忆","evidence":[{"quote":"我喜欢你这个脾气","start":131},{"quote":"今天咱们照一张吧","start":142}]},"takeaway":{"text":"先回忆小时候比个头，再讲上次耐心等牌局结束，最后邀大家靠近合影","evidence":[{"quote":"我得仰着脸跟你说话","start":33},{"quote":"我喜欢你这个脾气","start":131},{"quote":"今天咱们照一张吧","start":142},{"quote":"一回比一回高","start":15},{"quote":"等我把这把出完","start":123}]},"operationEvidence":[{"quote":"我得仰着脸跟你说话","start":33},{"quote":"我喜欢你这个脾气","start":131},{"quote":"今天咱们照一张吧","start":142}],"claims":[]},
  {"id":"W098","sha256":"821b00f551d48c73c08dcb1d859dc32cb6a9fc43f0a7f7949387cd0d26e399eb","theme":"今天终于相聚","operation":"converge","event":{"text":"结果是两座桥","evidence":[{"quote":"结果是两座桥","start":72}]},"process":{"text":"走错之后会合","evidence":[{"quote":"结果是两座桥","start":72},{"quote":"人都在","start":119},{"quote":"给你们碰一个","start":123}]},"outcome":{"text":"终于相聚","evidence":[{"quote":"人都在","start":119},{"quote":"给你们碰一个","start":123}]},"takeaway":{"text":"过去报位置还会走错，今天一桌人聚齐了碰杯","evidence":[{"quote":"结果是两座桥","start":72},{"quote":"人都在","start":119},{"quote":"给你们碰一个","start":123}]},"operationEvidence":[{"quote":"结果是两座桥","start":72},{"quote":"人都在","start":119},{"quote":"给你们碰一个","start":123}],"claims":[]},
  {"id":"W099","sha256":"1020e1a714bf30e78a3d0689c2d3b29a4ac89d71177eaf57bc53206658520d87","theme":"成为自己人","operation":"reveal","event":{"text":"她还坐在门边那个小方凳上","evidence":[{"quote":"她还坐在门边那个小方凳上","start":91}]},"process":{"text":"意识到疏忽并调整","evidence":[{"quote":"她还坐在门边那个小方凳上","start":91},{"quote":"厨房里的人挨个儿认一认","start":239},{"quote":"她跟我姨聊得比我欢","start":266}]},"outcome":{"text":"被带入群体","evidence":[{"quote":"厨房里的人挨个儿认一认","start":239},{"quote":"她跟我姨聊得比我欢","start":266}]},"takeaway":{"text":"讲述者曾自顾自走开，后来学着带伴侣认人，让她也能自在加入","evidence":[{"quote":"她还坐在门边那个小方凳上","start":91},{"quote":"厨房里的人挨个儿认一认","start":239},{"quote":"她跟我姨聊得比我欢","start":266}]},"operationEvidence":[{"quote":"她还坐在门边那个小方凳上","start":91},{"quote":"厨房里的人挨个儿认一认","start":239},{"quote":"她跟我姨聊得比我欢","start":266}],"claims":[]}
];

export { analyzeTexts, retargetAnalysis, selectTexts, weddingContext, createReader, interpretText };
export default analyzeTexts;
