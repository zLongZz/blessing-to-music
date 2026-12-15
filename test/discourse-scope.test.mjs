import assert from 'node:assert/strict';
import {test} from 'node:test';
import {textUnits} from '../src/semantic-evidence.mjs';
import {scopeVeto} from '../research/discourse-scope.mjs';
import {composeFromTexts} from '../research/text-to-music.mjs';

function veto(text, role, index=0) {
  return scopeVeto(text,textUnits(text),index,role);
}

test('withdrawal follows the named act, even when the actor follows the object',()=>{
  const prior='刚才我批评你太急了。谢谢你等我。';
  for (const q of ['我撤回刚才那句感谢。','这句感谢我收回。','刚才那句谢谢不作数。'])
    assert.equal(veto(prior+q,'gratitude',1),true,q);
  for (const q of ['我收回刚才那句批评。','关于刚才那句批评，我收回。','我收回那句“祝你们快乐”。',
    '我不撤回那句感谢。','我们的约定取消了。','\n我收回刚才那句感谢。'])
    assert.equal(veto(prior+q,'gratitude',1),false,q);
  assert.equal(veto('愿你平安。等一下。不对。刚才那句祝愿我收回。','wish'),true);
  const similar='愿你平安。愿你健康。这句祝愿我收回。';
  assert.equal(veto(similar,'wish',0),false);
  assert.equal(veto(similar,'wish',1),true);
  assert.equal(veto('谢谢你。她撤回了自己的感谢。','gratitude'),false);
  assert.equal(veto('愿你健康。我的同事撤回了他自己的祝愿。','wish'),false);
  assert.equal(veto('谢谢你。谢谢你帮我取消预约。','gratitude'),false);
  const two='谢谢你记得我。祝你一路平安。这句祝愿我收回。';
  assert.equal(veto(two,'gratitude'),false);
  assert.equal(veto(two,'wish',1),true);
  const nonlocal='谢谢你记得我。祝你一路平安。刚才那句感谢我收回。';
  assert.equal(veto(nonlocal,'gratitude'),true);
  assert.equal(veto(nonlocal,'wish',1),false);
});

test('reporting includes postposed attributions, dashes and indirect relays',()=>{
  for (const tail of ['是老朋友的原话。','是班长写的。','——这是我父亲说的。','。这句话是她说的。',
    '。刚才这段话是班长说的。','。刚刚念的是他的原话。','——辅导员是这么提议的。'])
    assert.equal(veto('谢谢你替我留着那本书'+tail,'gratitude'),true,tail);
  assert.equal(veto('外公托我带句话，愿你身体健康。','wish',1),true);
  assert.equal(veto('明年咱们一起回来吧。那是老师的建议。','invitation'),true);
  assert.equal(veto('我记得的是他那把旧茶壶。','memory'),false);
  assert.equal(veto('愿你平安——每一天。','wish'),false);
  assert.equal(veto('愿你平安。\n这句话是她说的。','wish'),false);
});

test('unquoted proposals distinguish the author from another speaker',()=>{
  assert.equal(veto('邻居问大家，周末要不要一起爬山。','invitation',1),true);
  assert.equal(veto('同事建议下次大家一起爬山。','invitation'),true);
  assert.equal(veto('组长问大家周末愿不愿意去爬山。','invitation'),true);
  assert.equal(veto('我来问大家，周末要不要一起爬山。','invitation',1),false);
  assert.equal(veto('邻居建议大家爬山。我们周末一起唱歌吧。','invitation',1),false);
});

test('negative scope is local to the affected act',()=>{
  assert.equal(veto('她也没有再接着问后来呢。','response'),true);
  assert.equal(veto('她后来又接着问后来呢。','response'),false);
  assert.equal(veto('一起野餐的计划作废吧。','invitation'),true);
  assert.equal(veto('明年再聚吧。我们的约定取消了。','invitation'),true);
  assert.equal(veto('明年再聚吧，还是算了。','invitation'),true);
  assert.equal(veto('这次计划取消了。明年再聚吧。','invitation',1),false);
  assert.equal(veto('愿你不再孤单。','wish'),false);
  assert.equal(veto('祝你一路顺风的话今天我就不说了。','wish'),true);
});

test('only the supported act enters an arrangement with a second independent cue',async()=>{
  const pre='我记得门口那棵树。以后常联系。';
  const check=async (text,op,expected)=>{
    const result=await composeFromTexts([pre+text]);
    assert.ok(result.piece,text);
    assert.equal(result.plan.sections.some(s=>s.operation===op),expected,text);
  };
  await check('一起去登山的计划作废吧。','invite',false);
  await check('明年我们一起登山吧——班长是这么提议的。','invite',false);
  await check('明年我们一起登山吧。','invite',true);
  await check('我收回“祝你出行顺利”那句话。','sustain',false);
  await check('谢谢你陪我回家。这句感谢我收回。祝你平安。','acknowledge',false);
  await check('谢谢你陪我回家。我收回刚才那句批评。祝你平安。','acknowledge',true);
});
