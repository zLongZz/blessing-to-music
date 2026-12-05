import { anchor } from '../src/semantic-evidence.mjs';

// A clause can look like a first-person assertion while still being another person's words.
export function speechScope(text, unit) {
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

export function speakerStatements(text, units) {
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

export function addressCues(text,units){
  const address=/^(?:哥|姐|爸|妈|兄弟|嫂子|姐夫|哥哥|姐姐|妹妹|弟弟|爸爸|妈妈|姑妈|舅舅|舅妈|爷爷|奶奶|外婆|外公|阿姨|叔叔|同桌|妹夫|闺女)$/u;
  return units.filter(u=>address.test(u.quote)&&speechScope(text,u)==='direct' &&
    /^[，,！!]/u.test(text.slice(u.end))).map(u=>anchor(text,units,u));
}

// Evidence-only fields use the words as spoken. E.g. “她” stays “她”, never an inferred kinship.
export function literalDetails(text, units, candidate, refs) {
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
