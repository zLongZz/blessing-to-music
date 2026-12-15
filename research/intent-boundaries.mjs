// These are conservative evidence boundaries, not inferred personal identities.
// Explicit speaker labels can split a line. A line break never authorizes a join.
const addressed = /^(?:[小老阿][\p{Script=Han}]{1,2}|[\p{Script=Han}]{0,3}(?:老师|先生|女士|同学|师傅|师兄|师姐|叔叔|阿姨|爷爷|奶奶|舅舅|哥哥|姐姐|弟弟|妹妹|爸爸|妈妈)|哥|姐|爸|妈|大姐|大哥|兄弟|嫂子|队长|新郎|新娘|外公|外婆|[A-Z][A-Za-z]{0,14})$/u;

export function interactionScopes(text,units) {
  let zone=0, address='';
  const labels=units.map((u,i)=>{
    if(i===0 || units[i-1].turn!==u.turn){zone++;address='';}
    const right=text.slice(u.end);
    if (!u.quoted && /^[ \t]*[：:]/u.test(right)) {
      const label=/(?:^|\s)(?:[\p{Script=Han}]{1,8}|[A-Za-z][A-Za-z0-9_-]{0,20}|(?:发言人|说话人|来宾|嘉宾)?\s*\d{1,3}|【[^【】]{1,16}】|\[[^\[\]]{1,16}\])$/u.exec(u.quote);
      if (label && !/(?:说|问|写道|转述|原话|表示|想说|告诉我|希望|祝愿)$/u.test(u.quote)) {
        zone++; address='';
        // A speaker suffix glued to preceding material is not a safe citation.
        if (label.index>0) return null;
      }
    }
    if (!u.quoted && addressed.test(u.quote) && /^[ \t]*[，,！!]/u.test(right) && address!==u.quote) {
      zone++;
      address=u.quote;
    }
    return zone;
  });
  return span=>{
    const index=units.findIndex(u=>u.end>span.start && u.start<span.end);
    if(index<0)return null;
    for(let j=index+1;j<units.length && units[j].start<span.end;j++)if(labels[j]!==labels[index])return null;
    return labels[index];
  };
}
