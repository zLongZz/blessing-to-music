/** Shared vocabulary and exact UTF-16 source spans for text-to-music interpretation. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const digest = text => createHash('sha256').update(text, 'utf8').digest('hex');
export const paths = ['intent', 'story', 'emotion', 'dialogue', 'imagery'];

export const operators = {
  sustain:['M.句尾','R.名义时值'], echo:['M.动机变换','G.材料复用'], exchange:['V.材料分配','R.起音与休止'],
  withdraw:['V.进入退出','R.起音与休止'], resume:['V.进入退出','G.材料接续'],
  reveal:['V.角色','D.逐音力度','M.动机变换'], converge:['V.声部依赖','M.句尾'],
  acknowledge:['V.角色','R.起音与休止'], parallel:['V.声部依赖','R.名义时值'],
  invite:['F.收束','M.句尾'], accent:['I.发音与连接','R.起音与休止']
};

export function textUnits(text) {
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
export function anchor(text,units,spec) {
  const quote=typeof spec==='string'?spec:spec?.quote;
  assert.ok(typeof quote==='string'&&quote.trim(),'缺少证据原句');
  const start=typeof spec==='object' && spec!==null && spec.start!==undefined?spec.start:text.indexOf(quote);
  if(typeof spec==='string'||spec.start===undefined)assert.equal(text.indexOf(quote,start+1),-1,'重复引文需指定 start：'+quote);
  assert.ok(Number.isSafeInteger(start)&&start>=0&&text.slice(start,start+quote.length)===quote,'引文不匹配：'+quote);
  const unit=units.find(u=>u.end>start&&u.start<start+quote.length);
  assert.ok(unit,'引文须包含文字');
  return {quote,start,end:start+quote.length,turn:unit.turn};
}
