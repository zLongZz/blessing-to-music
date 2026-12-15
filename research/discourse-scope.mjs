// Offline cues only. Keep the text and UTF-16 anchors intact. This module never
// creates an act, licenses a score, or removes a saved or reviewed reading.
const reportLead = /(?:她|他|老师|同学|妈妈|爸爸|朋友|别人|对方).{0,8}(?:转达|让我带话|说了句|写下|祝愿道|祝福道|叮嘱|打来电话说|说了声|留了句|给我的话是)[，,：:]\s*$/u;
const relayLead = /(?:(?:托|让|请|叫)我(?:们)?(?:给.{1,8})?(?:捎|带|传|转)(?:个|句|一[句个])?(?:话|口信|祝福)|(?:朗读|引述|转述|转达|代为|复述|引用|照念|代念|代读|模仿|举例|排练|念一遍|抄写)[^，,]{0,12})[，,：:]\s*$/u;
// A third party can propose a meeting without quotation marks, in one
// clause or across a comma. Keep explicit first-person proposals.
function outsideProposal(clause) {
  const lead=/^(.{1,12}?)(?:提议|建议|倡议|询问|问过|问了?|打听|邀请|邀约)(?:大家|大伙|你们?|我们?|各位|下次|明年|周末|要不要|是否|愿不愿意|在|一起|再|过几天|改天|$)/u.exec(clause);
  return Boolean(lead && !/我$|我们|咱|我俩|我和|我跟|我想|我要|我也|我再|我去|我来|一起|一块|不如|要不|可以|想要|去|再|请/u.test(lead[1]));
}
const retrospective = /(?:原话|台词|留言|寄语|来信|说的|写的|提的|说过的|说过的话|提议的|建议的|的建议|的提议|的请求|的倡议|的邀约|的邀请|嘱咐的|代说|代传|转述|引用|代念|读的)/u;
const referBack = /^(?:(?:我)?(?:刚才|刚刚|前面|刚刚念的|刚念的|刚才念的|上面))?(?:我?(?:念的|说的|读的))?(?:[这那上前]一?(?:[句段]话?|话|几个字|些话|一段|个约定|个提议|项提议|个建议|个邀请|个邀约|个祝福|份祝福|份祝愿|份感谢|句台词)?)?(?:都|可|原来|其实|只|就|也){0,3}(?:是|来自|出自|属于)/u;
const afterthought = /^(?:.{1,9}(?:当时|刚刚|在信里|临走前|在信上|原先|曾经)?(?:是)?(?:这样|这么)(?:说的?|说道|写的?|写道|提议的?|建议的?)|(?:他|她|老师|同学|朋友|妈妈|爸爸|姑姑|伯伯|长辈)(?:当时|刚刚|在信里)?(?:说道|说的|写道|写的|说过|的原话))$/u;
function reportedAfter(suffix) {
  return (referBack.test(suffix) && retrospective.test(suffix)) || afterthought.test(suffix) ||
    /^(?:只是(?:举例|转述|引用|说说|个例子|玩笑)|不是我说的|并非我说的|说着玩)/u.test(suffix);
}

// A subsequent withdrawal must refer to this act. A named object takes
// precedence over proximity. Without a named object only the immediately
// preceding clause may be affected.
const objects = [
  ['gratitude', /感谢|谢谢|致谢|感激|谢意|道谢/u],
  ['wish', /祝愿|祝福|贺词|贺语|愿望|心愿|恭喜/u],
  ['invitation', /约定|邀约|邀请|约会|相约|计划|提议|安排|约好|相聚|重聚|再聚|见面|再会/u],
  ['care', /叮嘱|关心|关怀|提醒|嘱咐/u],
  ['response', /追问|回答|接话|回应/u],
  ['memory', /回忆|往事/u],
];
const objectRole = q => objects.find(([, pattern])=>pattern.test(q))?.[0];
const revoke = /撤回|作废|取消|收回|算了|作罢|不作数|不算数|改口|不约了|不去了|不回来了|不能成行|去不了/u;
// Only an explicit object or a genuine pro-form (e.g. 那句话) can
// support a backwards reference. An unrelated cancellation stays local.
function repeatsRole(q,role) {
  if (objectRole(q)===role) return true;
  if (role==='wish') return /^(?:我(?:们)?|也)?(?:希望|但愿|祝|愿|盼)/u.test(q);
  return role==='invitation' && /一起|再聚|不见不散|再来|再会/u.test(q);
}
function appliesWithdrawal(units, i, j, role) {
  const clause=units[j].quote;
  if (/^(?:他|她|老师|同学|朋友|别人|对方|你|据说|听说|如果|假如|要是)/u.test(clause)) return false;
  const hit=revoke.exec(clause);
  if (!hit || /(?:没有|不想|不|并未|没|无需|不要|不会|从未|不能)(?:再|就此|真的)?$/u.test(clause.slice(0,hit.index))) return false;
  // A retraction explicitly pointing forward to a quotation does not erase
  // the adjacent speaker's own words.
  const cited=units[j+1];
  if (cited?.turn===units[i].turn && cited.quoted && /(?:收回|撤回|取消)(?:刚才|前面|[这那一]|句|段|个|句话|了|之前)*$/u.test(clause)) return false;
  const before=clause.slice(0,hit.index);
  const tail=clause.slice(hit.index+hit[0].length);
  if (/^(?:(?:谢谢|感谢)(?:您|你|他|她|大家)|愿你|祝你|(?:我)?希望你)/u.test(clause)) return false;
  const named=objectRole(clause);
  if (named) {
    if (named!==role) return false;
    // An overt subject preceding the verb can be a third party. Accept
    // a first-person or omitted subject, or a topicalized act.
    if (before && !objectRole(before) &&
        !/^(?:但是?|可是?|不过|其实|现在|我|我们|我看|决定|打算|还是|已经|先|就|也|都|要|想|得|暂时|刚才|刚刚|前面|上面|原本|原来){1,8}$/u.test(before)) return false;
    // A more recent act of the same type is the nearer referent.
    if (units.slice(i+1,j).some(u=>repeatsRole(u.quote,role))) return false;
    return true;
  }
  if (j!==i+1) return false;
  if (/(?:不约了|不去了|不回来了|不能成行|去不了)/u.test(hit[0])) return role==='invitation';
  return /^(?:(?:但是?|可是?|不过|其实|现在|我|我们|我看|决定|还是|已经|先|就|也|都|暂时|刚才|刚刚|前面|上面|原本|原来|这|那|一句|句话|句|话|段|些话|几个字|个|次|件事|了|的)){0,9}$/u.test(before)
    && /^(?:(?:这|那|刚才|刚刚|前面|上面|原来|之前|一|的|句话|句|段|话|些话|几个字|个|了|吧|啊|呀|啦)){0,8}$/u.test(tail);
}

export function scopeVeto(text, units, index, role) {
  const unit=units[index], q=unit.quote;
  const left=text.slice(0,unit.start).split(/[。！？!?；;\n]/u).at(-1);
  if (unit.quoted || reportLead.test(left) || relayLead.test(left)) return true;
  const prev=units[index-1];
  if (role==='invitation' && (outsideProposal(q) ||
      (prev?.turn===unit.turn && /^[，,：:]\s*$/u.test(text.slice(prev.end,unit.start)) &&
       outsideProposal(prev.quote)))) return true;
  // Keep dashes inside the original text unit. A dash alone is not evidence
  // that the following words attribute the act to someone else.
  const dash=q.split(/(?:—+|–|--+)/u);
  if (dash.slice(1).some(s=>reportedAfter(s.trim()))) return true;
  // A cleft introducing an act's author does not have the same role as
  // the object in "我记得的是..." or a reply in a factual dialogue.
  if (['wish','gratitude','invitation','care'].includes(role) && /的(?:人)?是|的可?不是/u.test(q)) return true;
  if (/(?:这句话|这行字|这几个字|这句台词|只是举例|只是转述|不是我说|说着玩|并未成行|只是玩笑|是场误会)/u.test(q) ||
      /是.{1,14}(?:的原话|说的|写的|提议的|建议的|说过的话)[啊呀吧]?$|(?:我收回|撤回了|已经取消|取消了|作废了)$/u.test(q)) return true;
  if (/(?:的话|那句话|这几个字|的事)(?:我|我们|今天|这次|这回|就|先|暂时|还是|都|不想){0,5}(?:不(?:再)?(?:说|提|讲|约|写)|没(?:有)?(?:说|提|讲|写)|不作数)(?:了|吧|啊)?$/u.test(q)) return true;
  if (role==='invitation' && /(?:作废|作罢|取消|算了|不作数|不算数|撤回|改期|取消了)(?:了|吧|啦|啊|呀)?$/u.test(q)) return true;
  if (role==='response' && /(?:没有|并未|不曾|再没|从没|未曾|没|不|别)(?:有|再|继续|随后|又|还|能|去){0,3}(?:接着问|回头问|接着说|接起|接话|接着回答)/u.test(q)) return true;
  // Only two subsequent substantive clauses in this turn. A short repair
  // interjection is not itself a new act. Never jump over a quote or turn.
  let seen=0;
  for (let j=index+1;j<=index+4 && seen<2;j++) {
    const next=units[j];
    if (!next || next.turn!==unit.turn || next.quoted || !/^[，,。！？!；;]\s*$/u.test(text.slice(units[j-1].end,next.start))) break;
    if (/^(?:等一等|等一下|不对|哦|啊|嗯|还有|对了|抱歉|稍等|等等)[啊呀]?$/u.test(next.quote)) continue;
    seen++;
    if (seen===1 && reportedAfter(next.quote)) return true;
    if (appliesWithdrawal(units,index,j,role)) return true;
  }
  return false;
}
