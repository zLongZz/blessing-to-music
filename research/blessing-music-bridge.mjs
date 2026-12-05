/**
 * Controlled four-bar realizations of semantic hypotheses for the V2 score compiler.
 * Beat placement, timbre and pitch here are experimental composition choices.
 * Having no supported operation is a legitimate result.
 */
import assert from 'node:assert/strict';
import { operators } from '../src/semantic-evidence.mjs';

const phrases = {
  opening: '1 2 3:2', middle: '3 4 5:2', close: '3 2 1:2',
  link: '4 5 6:2', underpin: '1:2 3:2', longClose: '1:4',
  heldQuestion: '2:2 -:2', head: '1 2 -:2', completion: '3 4 5:2',
  displaced: '5:2 3:2', call: '5:1 -:3'
};

export function semanticPhraseSpec(item) {
  if(!item.music)return null;
  const operation=item.music.operation;
  assert.ok(Object.hasOwn(operators,operation),'未知音乐操作');
  const entries=[];
  const write=(track,phrase,at,extra={})=>entries.push({
    section:0,track,phrase,at,...(track==='companion'?{transpose:-12,velocity:.56}:{}),...extra
  });
  const lead=(phrase,at,extra)=>write('lead',phrase,at,extra);
  const other=(phrase,at,extra)=>write('companion',phrase,at,extra);
  const common=()=>{lead('opening',0);lead('middle',4);lead('link',8);lead('close',12);};
  switch(operation){
    case 'withdraw':
    case 'resume':
      lead('opening',0);other('underpin',0);lead('head',4);lead('close',12);
      // Keep the continuation's pitch, rhythm and nominal velocity identical. Change who plays it.
      write(operation==='withdraw'?'lead':'companion','completion',8,{transpose:0,velocity:.70});break;
    case 'echo':
      lead('opening',0);other('opening',4);lead('link',8);lead('close',12);break;
    case 'exchange':
      lead('opening',0);other('middle',4);lead('link',8);other('close',12);break;
    case 'converge':
      lead('opening',0);other('middle',4);lead('link',8);lead('close',12);other('longClose',14,{stretch:.5});break;
    case 'parallel':
      common();for(const at of [0,4,8,12])other('displaced',at);break;
    case 'reveal':
      lead('opening',0);other('opening',0,{velocity:.32});lead('middle',4);
      other('opening',8,{velocity:.76});other('close',12,{velocity:.76});break;
    case 'acknowledge':
      lead('opening',0);other('underpin',0);lead('middle',4);lead('call',8,{velocity:.84});other('close',12);break;
    case 'invite':
      lead('opening',0);other('underpin',0);lead('middle',4);lead('link',8);lead('heldQuestion',12);break;
    case 'sustain':
      lead('opening',0);other('underpin',0);lead('middle',4);lead('link',8);lead('longClose',12);break;
    case 'accent':
      lead('opening',0);other('underpin',0);lead('middle',4);lead('call',8,{velocity:.87,gate:.58});lead('close',12);break;
  }
  return {title:item.id+' '+operation,key:62,mode:'major',form:[['语义乐句',4,'4/4',10]],
    tailSeconds:1,tracks:{lead:[0,98,55,20],companion:[42,91,73,22]},phrases:{...phrases},entries};
}
