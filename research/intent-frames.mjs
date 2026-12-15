import { anchor } from '../src/semantic-evidence.mjs';
import { speechScope } from './speech-evidence.mjs';
import { scopeVeto } from './discourse-scope.mjs';

function negatedInvitation(unit) {
  const q = unit.quote;
  // Bind the negative to a proposed joint act. A double negative, a
  // reminder ("别忘了") or an inability in a different clause is not a veto.
  const blocked = /(?<!不能|无法|不得|不可|不能够|没法|不可能)(?:不(?:能(?:够)?|再|愿意?|想|方便|准备|可以|必|可能|要|打算)?|没(?:法|办法|有办法|时间|机会|空|能)|无法|无暇|难以|别)(?:再|去|来|跟我|和我|跟你|和你|一同){0,2}(?:一起|一块|再来|再聚|再见|重聚|回来)/u;
  const afterJoint = /(?:一起|一块)(?:再)?(?:回不来|去不了|回不了|聚不了|来不了|见不了|不能|没法|没办法|无法|不再)/u;
  const cancellation = /(?:取消了?|作罢|算了|不作数|不算数|不去了|不回来了)[啊呀吧啦]?$/u;
  return blocked.test(q) || afterJoint.test(q) || cancellation.test(q);
}
const frameTime = /今晚|今早|下班后|散场后|散会后|假期|寒假|暑假|星期[一二三四五六七日天]|明年|来年|明早|来日|周[一二三四五六日天]|春节|中秋|国庆|元旦|下礼拜|下星期|新年|来春|下个秋天|日后|明春|下(?:次|回|周|个月|月|个周末|一年|个夏天|个春天)|改天|明天|他日|将来|往后|今后|以后|回头|哪天|到时候|有空|有机会|明晚|周末|过两天|再过.{1,4}年|(?:毕业|放假|回来|年|月|天)后|[一二三四五六七八九十百\d]+年后/u;
const jointActor = /咱们|咱俩|咱仨|咱|我俩|我们(?:俩|两个)?|我(?:和|跟|同)你们?|你(?:和|跟|同)我|你我|大伙儿?|大家/u;
const together = /一起|一块儿?|一道|一同|碰(?:个)?面|重聚|相聚|团聚|相会|聚(?:一聚|聚|一回|一场|一餐|个餐|餐|会)|再(?:见|聚|来|会|回|去|约|坐)|见(?:个|一)?面|不见不散|老地方见|相约|再碰头|再会合|再相见|碰头|约在|再走|再吃|再唱|再看|约(?:个|好|定)|见[吧啊呀啦]?$/u;
const blockedPurpose = /交表|提交|报表|汇报|通知大家|收款|付款|发票|表格|核验|核查|清点|交接材料|参加会议|会议室|交费|开例会|开周会|打卡|填表|登记|参观|签到|考勤|开会|缴费|交作业|按时完成|上报|值班表|转账|汇款|报到|办手续|核实|加班|值班|归还|报销|交费|上传|填报|签收|出席会议|办理|核对|(?:回复|确认)收到/u;
const badOutcome = /(?:不|别|无法|没法|不能|不会|不再)(?:成功|实现|遇到|开心|幸福|有|好|再见到|平安|顺利|快乐|健康|如愿|安好|圆梦)|倒霉|去死|不得好死|倒大霉|失败|不(?:能|再|会|要)?(?:开心|幸福|平安|顺利|快乐|健康|如愿|安好)|永远孤单|有灾|遭殃|生病|出事|受伤|滚蛋|分手|离婚/u;
const positiveOutcome = /安安全全|安安稳稳|和睦|精彩|甜甜|如你所愿|相守|长长久久|到白头|笑眯眯|红火|顺心|步步高升|所爱|有你|有人|找到|被爱|相伴|和睦|顺顺当当|圆圆满满|健健康康|好朋友|顺遂|甜甜蜜蜜|平平安安|平安|安稳|安康|顺遂|快乐|幸福|顺利|健康|如愿|陪伴|彼此|好好|梦想|自在|从容|喜欢|向往|照亮|留一盏|一切都好|万事|顺心|顺风|安好|有光|得偿|越走越|前程|如意|所愿|美好|开心|高兴|愉快|圆满|长久|白头|到老|相伴|一条心|舒心|舒坦|舒服|好日子|过得好|日子好|身[体子].?好|睡得|睡个|甜蜜|和美|和和美美|顺顺|无忧|无恙|喜乐|欢笑|笑容|笑声|有.*陪|有人|丰收|好运|遇见|遇到|有盼头|越来越好|都好|好好的|不再(?:孤|愁|难|怕|苦|累|受)|不用再|少些|多些|心想事成|实现|成真|成功|心安|走得更远|一路有|岁岁|年年|过上|圆梦|圆了|暖|自由|踏实|安宁|活成/u;
const wishHead = /^(?:但|可是|不过|而|所以|最后|在这里|在此|今天|现在|这次|这回|那就|在这儿)?(我(?:们|俩|仨)?|爸妈|叔叔|阿姨|爷爷|奶奶|爸爸|妈妈)?(?:也|才|真心(?:地)?|衷心(?:地)?|由衷(?:地)?|只|就|特别|真|最|诚心(?:地)?|想|要|还是|一直|很|更|再|只想){0,4}(预祝|祝愿|祝福|祝|但愿|愿|希望|盼望|盼着|盼的是|盼|祈愿|祝贺)(你们俩|你们|你俩|你|您|大家|各位|二位|两位|每个人|我们|咱们)?(.*)$/du;
export function uncertainIntent(text, unit, proposal=false) {
  const left = text.slice(0,unit.start).trimEnd();
  const right = text.slice(unit.end).match(/^\s*[，,]\s*([^，,。！？!?；;：:\n]*)/u)?.[1] ?? '';
  // Unquoted speech can be attributed immediately before or after the words.
  if (/(?:写道|写着|写的是|留言说|留言是|原话是|当时说的|转告我|告诉我|叮嘱我|对我说|对我讲|对我喊|念道|读到|提到|问我|还说|曾说)[，,：:]$/u.test(left) ||
      /^(?:(?:这|那)(?:句|句话)?(?:是|只是).{0,10}(?:原话|台词|留言|转述|说的|写的)|(?:他|她|对方)(?:当时|曾经)?(?:这样|这么|在信里|在信上)?(?:说|写道|写的)$)/u.test(right)) return true;
  return !proposal && /(?:吗|么|是不是|行不行|好不好)[啊呀呢]?$/u.test(unit.quote);
}

// Interrogatives are not generally assertions. A proposal must have a joint
// activity or an invitation verb, and a request for the addressee's assent.
const assent = /(?:好不好|行不行|成不成|来不来|去不去|可不可以|怎么样|如何|好吗|好么|行吗|成吗|可以吗|好不|行不|好吧)[呀啊呢]?[？?]?$/u;
const jointWithSpeaker = /(?:跟|与|和|陪|随|找)我(?:们|俩)?|来(?:到)?我(?:们)?(?:家|这|那|的|屋|店|校|宿舍|公司)|到我(?:们)?(?:家|这|那|屋|宿舍)/u;
const overtOffer = /(?:^|后|前|时|完|了|再|结束|那天|晚|早|午|会儿)(?:(?:我(?:们|俩)?)?(?:想|要|来|正式|真心|能|可以)?(?:邀请|邀|约)|我(?:们|俩)?(?:想|要|能|可以|来)?请|欢迎)(?:你|大家|大伙|各位|您)/u;
const socialAction = /去|来|陪|回|出发|坐|包|遛|散步|合奏|打.{1,3}牌|骑|走|跑|游|唱|跳|玩|看|喝|吃|逛|聚|相见|拍|照相|合影|听|聊|见面|做客|球|旅行|约|出游|开门|动身|出门|画|上楼|下楼|演|练|打牌|视频|下棋|庆生|乘|带|探望|送|搭|见[吧啊呀啦]?$/u;
const joinComma=(text,a,b)=>a && b && a.turn===b.turn && /^[，,]\s*$/u.test(text.slice(a.end,b.start));
const ownIntro = /(?:^|[，,。！？!?；;\n])我(?:们)?(?:就|还|也|只|现在|今天)?(?:想|要|想要)说[，,：:]\s*/u;

function questionOffer(q) {
  return (assent.test(q) || /要不要|愿不愿意|愿意.*吗|可以.*吗|能(?:否|.*吗)/u.test(q)) &&
    (overtOffer.test(q) || jointWithSpeaker.test(q) || jointActor.test(q) || together.test(q)) &&
    !blockedPurpose.test(q) && (socialAction.test(q) || together.test(q));
}

export function allowSpan(text,unit,role,quote) {
  let scope=speechScope(text,unit);
  if (scope==='reported' && !unit.quoted) {
    // A first-person introduction can govern multiple coordinated clauses.
    // Mask only its speech verb, so other speakers and questions still count.
    const prefix=text.slice(0,unit.start).split(/[。！？!?；;\n]/u).at(-1);
    const intro=ownIntro.exec(prefix);
    if(intro){
      const pos=unit.start-prefix.length+intro.index+intro[0].lastIndexOf('说');
      scope=speechScope(text.slice(0,pos)+' '+text.slice(pos+1),unit);
    }
  }
  if (scope==='direct') return true;
  return scope==='question' && role==='invitation' && questionOffer(quote);
}

export function directFrame(text,units,index,role='wish',quote=units[index].quote) {
  const u=units[index],proposal=role==='invitation' && questionOffer(quote);
  if (!allowSpan(text,u,role,quote) || uncertainIntent(text,u,proposal) || scopeVeto(text,units,index,role)) return false;
  const before=text.slice(0,u.start).split(/[。！？!?；;\n]/u).at(-1);
  if (/假如|如果|要是|要不是|并非|说过[：:]|原话是[：:]|(?:问|写|念|讲|读|说过|写道|留言|复述|摘抄|转告|代念|原文|原句|写着)[：:，,]$/u.test(before)) return false;
  if (/^(?:听说|听人说|传说|据说|去年|当年|那次|上次|那年|以前|原本|本来|之前|曾经|前天)|到底|是不是|会不会|能不能|有没有|并非|不确定|说过|听说|转述|别以为|只是假设|取消了|算了$/u.test(u.quote)) return false;
  return true;
}

const request = /给我(?:们)?(?:发|交|汇|转|带|打|寄|写|拍|送|看|回|去|拷|打印|传|做)|接我|等我|领我|找我|打电话|发.{0,6}(?:邮件|消息|文件|链接|账号|密码|表单|报告)|带.{0,5}(?:证件|护照|身份证|资料)|交(?:件|卷|稿|费|钱|押金)|代为|转发|关灯|到场|领取|帮我|替我|配合|联系我|发给我|带给我|还给我|告诉我|替我们|领表|(?:请你|记得|务必|按时|准时|赶紧|尽快|通知|发来|回复|发我|交给我)|(?:到场|参加|明天|下午|上午).{0,6}(?:有空吗|作报告|过来|到达|集合|出席)/u;
const unfavourable = /落榜|被骗|受苦|生不如死|不顺|遭遇|出错|坏事|被辞|辞退|失去|跌倒|破产|霉运|住院|摔倒|挨骂|离开我|错过|吃苦|痛苦|不如意|不开心|难过|受罪|一辈子找不到|孤独终老|最后一名|倒数第一|没有好|不得|被偷|被抢|没有明天|得病|病重|走霉运|考不上|一无所有|破灭|失业|厄运|毁掉|受损|伤心|遭罪|输掉|倒闭|丢掉|丢脸|丢人|病倒|再也见不到|无家可归/u;
const furtherBenefit = /如愿|如意|有(?:更多|更好|新的?|足够的?)?(?:时间|精神|机会|灵感|空|底气)|踏踏实实|安安心心|越.{0,5}越|考上|获(?:得|奖)|拿(?:到|下|奖)|捧.{0,4}奖|兴隆|康复|留在|成才|长寿|丰盛|充实|团圆|大吉|过得|信心|精彩|赢得|收获|满座|满堂|满满|好成绩|圆满|轻松|圆梦|能在|还能|也能|顺顺|生活在一起|常常一起|长大|早日|好搭档|能用|结满|生意|惦记|在一起|盼头|漂亮|变老|好心情|有个家|一辈子|适应|常来|常往|愿意.{0,5}(?:彼此|对方)|能常|有声有色|长久|幸福安康/u;
const independent = /^(?:还记得|记得|多谢|谢谢|感谢|邀请|我|咱|我们|你看|这次|这回|但|然而|其实|说到底|下次|明年咱|请|你记得|别忘了|刚才|那天|后来|不如|改天|那就|接下来|对了|以及请|我们俩|现在|随后|昨天|你说|刚刚|愿意吗|要不|回头|再说)/u;

function extentOfWish(text,units,index) {
  let j=index;
  while(j<index+2 && joinComma(text,units[j],units[j+1])) {
    const next=units[j+1].quote;
    if (!directFrame(text,units,j+1) || wishHead.test(next) || independent.test(next) ||
        blockedPurpose.test(next) || request.test(next) ||
        /(?:[吧吗么]$|回头见|约好|不见不散|一会儿|变成通知|取消|收回|撤回|转述|说的|原话)/u.test(next)) break;
    const before=units[j].quote;
    // A modifier, an incomplete clause or coordinated predicates provide
    // local support. Do not absorb a new first-person act or a separate turn.
    if (!(positiveOutcome.test(next) || furtherBenefit.test(next) ||
       /(?:后|时|来|岁|年|天|日子|的时候|的人|那天|那年|之际|往后|以后|将来|的话|之前|一样|哪儿|地方|时候|份上|夫妻|伴侣|赛场)$/u.test(before) ||
       /^(?:也|还|都|总|能|有|会|一直|永远|常|天天|少|多|再也|一切|无论|可以|仍|一路|越|不再|想做|身体|一起|每|住|醒来|睡|回家|活得|聊|手里|心里|做|笑|过|到哪|满|陪|早|去|再|老人|孩子|全家|从此|把|晚上|白天|哪儿)/u.test(next))) break;
    j++;
  }
  return j;
}

function wish(text,units,i,rule) {
  const u=units[i],head=wishHead.exec(u.quote);
  if(!head || !directFrame(text,units,i))return null;
  const [,actor,verb,target,content]=head;
  const end=units[extentOfWish(text,units,i)].end;
  const outcome=text.slice(u.start+head.indices[4][0],end);
  const assessed=outcome.replace(/(?:不再|别再|不要|不用|不会再?|别|少)(?:生病|出事|受伤|倒霉|遭殃)/gu,'平安');
  const explicit=/^(?:预祝|祝愿|祝福|祝|愿|祈愿|祝贺)$/u.test(verb);
  const safe=!(verb==='愿' && outcome.startsWith('意')) &&
    !/^(?:我自己|自己|我能|他(?:们)?|她(?:们)?|能说|能写|说|念|读给|写给|帮我|给我|去把|把.{0,8}交|同意|关门|明天来|明天去|去世)/u.test(outcome) &&
    !/(?:这句|三个字|几个字|原话|转达|没说|没写|不要再|取消|不成立|放弃|拒绝|后悔|撤回|收回|诅咒|不说|不写|不提|不想说|不再说|帮忙|填好|叫我|答应|转告)/u.test(outcome) &&
    !blockedPurpose.test(outcome) && !request.test(outcome) && !badOutcome.test(assessed) &&
    !unfavourable.test(assessed) && !/(?:不能|无法|没法|没有)(?:再|更|一直)?(?:幸福|快乐|平安|顺利|健康|实现|如愿)/u.test(assessed);
  // An explicit optative with an addressee is stronger than "希望", which
  // is also common in instructions. The latter requires a beneficial result.
  const benefit=positiveOutcome.test(assessed) || furtherBenefit.test(assessed);
  const prospects=/以后|往后|总能|都能|就能|也能|能有|有说有笑|每天|天天|每年|每次|一生|早日|总有|仍有|永远|一直爱|也有|能和|能跟|一辈子|痛快|好[\p{Script=Han}]|交到|常来|知音|有伴|神采|安享|唱到|满天|满堂|有朋友|重新|精彩|像.{1,10}一样|有福|幸福|有自己的|互相|坚持|有一|满怀|掌声|长远|长久|有更多|如期|场场|座无虚席|爆满|一.{1,4}就|赢|越.{1,4}越/u;
  const openWish=explicit && target && (/^好[啊呀]?$/u.test(assessed) || verb==='祝福' && !outcome ||
    prospects.test(assessed) && !/^(?:不愿|不想|没有|没法|无法|不会|不能|不要|别|不许|去|来|退回|还我|请|在吗|去世|发|改|做完|看一下)/u.test(assessed));
  const good=safe && (benefit || openWish);
  if(!good && !rule.pattern.test(u.quote))return null;
  const fields={};
  const slot=(key,s,k)=>{if(s)fields[key]={start:u.start+head.indices[k][0],quote:s};};
  slot('actor',actor,1);slot('mode',verb,2);
  let recipient=target;
  if(target) {
    const pair=/^(?:和|跟|与)(?:.{1,30}的人$|[\p{Script=Han}]{1,6}?(?=从此|也能|都能|每次|携手|永远|往后|以后|今后|一起|共同|团圆|平安|幸福|顺利|相伴|白头|新婚|健康|长长久久))/u.exec(content);
    if(pair)recipient+=pair[0];
  }
  slot('target',recipient,3);
  return {start:u.start,end,role:good?'wish':'context',fields};
}

function invitation(text,units,i) {
  const u=units[i],next=units[i+1],prev=units[i-1];
  if (u.quote==='不见不散' && joinComma(text,prev,u) && together.test(prev.quote))return null;
  let first=i,last=i;
  // Use at most one adjacent circumstance and one assent tag. Do not
  // transform an isolated "agreed" into an action with invented participants.
  const circumstance=/^(?:等|趁|过了|到了|等到|再过)|(?:后|时|以前|之前|那天|下午|晚上|午饭|结束|回来|门口|纪念日|月|早上|明年|下周|周末|花开|开时|开门|开|完|到手|上|那晚|那年)$/u;
  if(joinComma(text,prev,u) && (circumstance.test(prev.quote) || frameTime.exec(prev.quote)?.[0]===prev.quote) &&
     !wishHead.test(prev.quote) && !blockedPurpose.test(prev.quote) && !independent.test(prev.quote) &&
     !/^(?:谢谢|感谢|邀请|你说)|说了|记得|约过|曾经|过去|不再|转告|不要|希望|邀约/u.test(prev.quote) &&
     !together.test(prev.quote) && !prev.quoted)first--;
  if(joinComma(text,u,next) && /^(?:大家说|您看|你看|你说)?(?:好不好|行不行|成不成|来不来|去不去|可不可以|怎么样|如何|好吗|好么|行吗|成吗|可以吗|好不|行不)[啊呀呢]?$/u.test(next.quote))last++;
  const start=units[first].start+(first===i?(/^(?:但是|但|不过|可是)(?=明年|下次|下回|改天)/u.exec(u.quote)?.[0].length??0):0);
  const end=units[last].end,quote=text.slice(start,end);
  for(let k=first;k<=last;k++)if(!directFrame(text,units,k,'invitation',quote) || negatedInvitation(units[k]))return null;
  if(wishHead.test(u.quote) || blockedPurpose.test(quote))return null;
  const q=u.quote,proposal=questionOffer(quote);
  const surface=quote.replace(/别忘(?:了|记)?|不见不散|不如|不妨|要不然?|不管|不论|不能不|一定不要忘了|好不好|行不行|成不成|来不来|去不去|可不可以|愿不愿意|道个别|告别|分别|没能.{1,4}的|趁.{0,3}没(?:走|来|到)|还没走/gu,'');
  if(/我记得|我还记得|记得我们|记得咱们|不|没|无法|无缘|难以|取消|放弃|拒绝|别|莫|算了|改期|改约|或许|想过|可能|恐怕|大概|打算让|已经|曾经|刚刚|当时|从前|上回|听说|约过|希望|祝愿|但愿|当作|为何|哪里|几点|这句话|开玩笑|答应过|帮我|替我|转告|代办|关门|按时|尽快|发给|确认收到|带来|填好|报告|迟到|通知|开班会|参会/u.test(surface) ||
      (!proposal && /愿意|谁|怎么|吗$|么$|了$/u.test(surface)) ||
      /^(?:他|她|别人|有人|朋友|同学|那些人)|(?:他|她|别人|朋友|同事|同学)(?:约|请|邀|和|跟|要|说|带|让)/u.test(q))return null;
  const actor=jointActor.exec(q),withMe=jointWithSpeaker.test(q),overt=overtOffer.test(q);
  if (!overt && !withMe && !actor && /你们|他们|她们|他俩|她俩|二位|两位|你俩|他和|她和/u.test(q))return null;
  const time=frameTime.test(quote),mark=proposal || /^(?:要不|不如|欢迎|请|别忘了|约好|咱们说好)|吧$|不见不散/u.test(q);
  const togetherAct=together.test(q);
  if(!overt && !(togetherAct && (time || mark) && (actor || mark || /一起|一块|一道|再聚|再见|再来|见面/u.test(q))) &&
    !(mark && (actor || withMe) && socialAction.test(q)))return null;
  if(overt && !socialAction.test(q) && !/邀请|欢迎/u.test(q))return null;
  if(/^(?:已经|那时|那年|以前|原来|从前|过去|当年|去年|昨天|上次|上周|那天|当时|那次)|记得.*一起|[了过]$/u.test(q) && !mark)return null;
  if(/^(?:说好|约好|约定|说定)了?[啊呀啦]?$/u.test(q))return null;
  const fields={};
  function slot(k,m){if(m)fields[k]={start:u.start+m.index,quote:m[0]};}
  if(overt){
    slot('actor',/我们|我/u.exec(q));
    slot('target',/(?:你们俩|你们|你俩|你|您|各位|大家|大伙儿?)/u.exec(q));
    slot('mode',/邀请|欢迎|约|请|邀/u.exec(q));
  } else {
    slot('actor',actor);
    if(withMe)slot('target',/你们俩|你们|你俩|你|您/u.exec(q));
  }
  return {start,end,role:'invitation',fields};
}

export function intentFrame(text,units,index,rule) {
  const act=rule.theme==='发出邀请'?invitation(text,units,index):wish(text,units,index,rule);
  if(!act)return null;
  const {start,end,role,fields}=act;
  const span=anchor(text,units,{start,quote:text.slice(start,end)});
  const time=frameTime.exec(span.quote);
  if(time)fields.time={start:start+time.index,quote:time[0]};
  const fieldEvidence=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,anchor(text,units,v)]));
  return {theme:rule.theme,path:rule.path,tags:rule.tags,operation:rule.operation,blessingRole:role,
    meaning:span.quote,evidence:[span],source:'显式文字线索',fieldEvidence,
    scopeCheck:'local-proposal',surfaceCue:rule.pattern.test(units[index].quote),
    ...Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.quote]))};
}

export function isReunion(quote) {
  return frameTime.test(quote) && /回来|再来|再聚|重聚|再会|再见|相聚|再相见/u.test(quote) && !blockedPurpose.test(quote);
}
