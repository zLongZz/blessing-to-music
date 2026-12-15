import { parsePhrase, pitchForDegree, resolveScale } from './music-function-v2.mjs';

// Optional, local orchestration. The source themes, allocated bars and cadence
// of the lead are immutable. Every edit replaces or removes one existing entry.
const duration = notes => notes.reduce((n, [,beats]) => n + beats, 0);
const notation = notes => notes.map(([pitch,beats]) => pitch+':'+beats).join(' ');
const real = notes => notes.filter(([pitch]) => pitch !== '-');
const same = (a,b) => a.start===b.start && a.end===b.end && a.quote===b.quote && a.turn===b.turn;
const valid = (item,q) => typeof item?.text === 'string' && q?.quote && Number.isInteger(q.start) &&
  Number.isInteger(q.end) && q.start >= 0 && q.end <= item.text.length && item.text.slice(q.start,q.end) === q.quote;

// Only use approved literal spans belonging to this action. A target field
// from another clause (including one uttered by the same speaker) cannot vote.
function sources(section, byId) {
  const evidence = [];
  for (const {id,ref,quotes} of section.lyricMaterial ?? []) {
    const item = byId.get(id), el = item?.elements?.[ref];
    if (item?.selected == null || item.blessingIntent?.status === 'unconfirmed' ||
        !el || el.operation !== section.operation || el.blessingRole !== section.blessingRole) continue;
    for (const quote of quotes ?? []) {
      if (!valid(item,quote) || !(el.scoreEvidence ?? el.evidence ?? []).some(q=>same(q,quote))) continue;
      const field = el.fieldEvidence?.target;
      const target = valid(item,field) && field.turn===quote.turn &&
        field.start>=quote.start && field.end<=quote.end ? field : null;
      evidence.push({sourceId:id,ref,quote,...(target ? {target} : {})});
    }
  }
  return evidence;
}

// No semantic parsing here: these are exact pronominal addressees from the
// upstream reader. Unknown or heterogeneous groups receive the plain ending.
function address(evidence) {
  const classes = new Set(evidence.map(({target})=>{
    const pronoun = target?.quote;
    if (['我们','咱们','咱俩','你我'].includes(pronoun)) return 'shared';
    if (['你们','你们俩','你俩','两位','二位','各位','大家'].includes(pronoun)) return 'plural';
    return 'plain';
  }));
  return classes.size===1 ? [...classes][0] : 'plain';
}

function propose(spec, section, evidence, entries, solo, width) {
  const {operation:op,blessingRole:role,bars,embeddedCare} = section;
  const barOf = e => Math.floor(e.at/width);
  const available = entries.filter(e=>e.phrase!=='wishEnding' && e.phrase!=='cadence' &&
    !(embeddedCare && barOf(e) === bars-1));
  const theme = real(parsePhrase(spec.phrases.theme));
  const skip = reason=>({reason});
  if (op==='acknowledge' && role==='gratitude') {
    const entry = available.find(e=>barOf(e)===1);
    if (!entry || theme.length<3) return skip('感谢段缺少可用的第二小节或三音动机');
    const tail = theme.slice(-3);
    return solo ?
      {entry,gesture:'gratitude-restate',notes:[...tail,...tail],reason:'独奏在第二小节重申主题尾部'} :
      {entry,gesture:'gratitude-answer',notes:theme.slice(0,3),reason:'回应声部在第二小节接回主题开头'};
  }
  if (op==='invite' && role==='invitation') {
    const entry = solo ? available.findLast(e=>e.phrase==='answer') : available.at(-1);
    if (!entry) return skip('没有可供邀约留空的回应');
    const notes = parsePhrase(spec.phrases[entry.phrase]);
    // Leave a quarter of the answer slot open, without changing the next onset.
    return {entry,gesture:'open-answer',notes:[...notes,['-',duration(notes)/3]],reason:'缩短末次应答，留出接话的空隙'};
  }
  if (op==='withdraw' && !solo) {
    if (available.length<2) return skip('保留唯一的回应');
    return {entry:available[0],gesture:'leave-space',remove:true,reason:'略去第一处实际回应，保留后续接话'};
  }
  if (op==='resume') {
    const entry = solo ? available.find(e=>e.phrase==='answer') : available[0];
    if (!entry || theme.length<2) return skip('没有可接续的动机或应答位置');
    return {entry,gesture:'resume-tail',notes:theme.slice(-2),reason:'用主题末两音接回前句'};
  }
  if (op==='sustain' && role==='wish') {
    const entry = available.at(-1);
    if (!entry || (solo && bars<3)) return skip('保留短句或独奏的原始终止');
    const phrase = parsePhrase(spec.phrases[entry.phrase]);
    if (solo) {
      // Keep every pitch and the initial presentation of the motif intact.
      if (barOf(entry)===0 || phrase.length<2 || phrase.slice(-2).some(([p])=>p==='-'))
        return skip('独奏末句没有连续实音');
      const extra = phrase.at(-2)[1]/4;
      phrase.at(-2)[1] -= extra;
      phrase.at(-1)[1] += extra;
      return {entry,gesture:'wish-solo',notes:phrase,reason:'从前一音借出四分之一时值，延留句尾'};
    }
    // The first-person plural recalls the lead; a plural addressee gets a
    // paired response. All three come to rest on the same cadence degree.
    const relation = address(evidence);
    const cadence = real(parsePhrase(spec.phrases.cadence));
    const answer = real(phrase);
    const end = cadence.at(-1)[0];
    if (relation==='shared' && theme.length>=2)
      return {entry,gesture:'wish-shared',notes:[[theme[0][0],1],[theme[1][0],1],[end,2]],
        reason:'共同祝愿由回应声部接回主奏开头，再落到终止音'};
    if (relation==='plural' && answer.length>=2)
      return {entry,gesture:'wish-plural',notes:[[answer[0][0],1],[answer[1][0],1],[end,2]],
        reason:'面向多人的祝愿保留两音应答，再延留终止音'};
    const approach = cadence.at(-2)?.[0] ?? answer[0][0];
    return {entry,gesture:'wish-hold',notes:[[approach,1],[end,3]],reason:'缩短引入音并延留终止音'};
  }
  return skip('保留原有写法');
}

function validate(section,part,entry,notes,stretch,width) {
  const scale = resolveScale(section.mode);
  const limit = (Math.floor(entry.at/width)+1)*width;
  let at = entry.at + (entry.delay ?? 0);
  for (const [pitch,count] of notes) {
    const beats = count*stretch;
    if (pitch !== '-') {
      const key = pitchForDegree(pitch,section.key,scale)+(entry.transpose ?? 0);
      if (key<part.range[0] || key>part.range[1] || key<12 || key>127 ||
          key+part.writtenTranspose<12 || key+part.writtenTranspose>131) return '变奏超出原声部音域';
      if (beats*(entry.gate ?? .93)<1/480 || at+beats*(entry.gate ?? .93)>limit+1e-8)
        return '变奏时值不足或延迟将越过小节';
    }
    at += beats;
  }
  return null;
}

export function applyMusicGestures(raw, sections, parts, brief, analysis) {
  if (brief.research?.expression!=='expressive') return {spec:raw,trace:[]};
  const trace = [], removed = new Set();
  const byId = new Map((analysis?.items ?? []).map(item=>[item.id,item]));
  const locks = new Set(brief.performance?.protectedTracks ?? []);
  const solo = parts.length===1;
  const part = parts.find(p=>p.role===(solo?'lead':'reply'));
  const spec = {...raw,phrases:{...raw.phrases},entries:raw.entries.slice()};
  let offset = 0;
  for (const [index,s] of sections.entries()) {
    const start = offset;
    offset += s.bars;
    const evidence = sources(s,byId);
    const row = {sectionIndex:index,operation:s.operation,role:s.blessingRole,evidence,
      status:'skipped',applied:false,track:part?.id ?? null,bar:null,startBeat:null,endBeat:null,gesture:null};
    trace.push(row);
    if (!evidence.length) {row.reason='未核实同一操作的原话依据';continue;}
    if (!part || locks.has(part.id) || !spec.tracks[part.id][1]) {row.reason='回应声部缺失、锁定或静音';continue;}
    const width=s.beats/s.bars;
    const entries=raw.entries.filter(e=>e.section===index && e.track===part.id);
    const proposal=propose(raw,s,evidence,entries,solo,width);
    const {entry,notes,reason,gesture,remove}=proposal;
    row.reason=reason;
    if (!entry) continue;
    const bar=Math.floor(entry.at/width);
    const startBeat=s.startBeat+bar*width;
    Object.assign(row,{gesture,bar:start+bar+1,startBeat,endBeat:startBeat+width,from:entry.phrase});
    if (remove) {
      removed.add(entry);
      row.to=null;
    } else {
      const old=parsePhrase(raw.phrases[entry.phrase]);
      const span=duration(old)*entry.stretch, stretch=span/duration(notes);
      if (notes.length===old.length && notes.every(([p,d],i)=>p===old[i][0] &&
          Math.abs(d*stretch-old[i][1]*entry.stretch)<1e-9)) {row.reason='与原乐句相同';continue;}
      const issue=validate(s,part,entry,notes,stretch,width);
      if (issue) {row.reason=issue;continue;}
      const phrase='gesture_'+index;
      spec.phrases[phrase]=notation(notes);
      spec.entries[raw.entries.indexOf(entry)]={...entry,phrase,stretch};
      row.to=phrase;
    }
    row.applied=true;
    row.status='applied';
  }
  if (removed.size) spec.entries=spec.entries.filter(e=>!removed.has(e));
  return {spec,trace};
}
