import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeBlessings } from './blessing-semantics.mjs';
import { semanticPhraseSpec } from './blessing-music-bridge.mjs';

const {values}=parseArgs({options:{
  input:{type:'string'},readings:{type:'string'},reader:{type:'string'},output:{type:'string'},
  'rules-only':{type:'boolean'},id:{type:'string'},midi:{type:'string'},help:{type:'boolean'}
}});
if(values.help||!values.input){
  console.log('node src/blessing-semantics-cli.mjs --input 原文.jsonl [--readings 读解.json] [--reader 读解模块.mjs | --rules-only] [--output 分析.json] [--id 原文编号 --midi 乐句.mid]');
  process.exit(values.help?0:1);
}
const raw=await readFile(values.input,'utf8');
let rows;
try{
  const parsed=JSON.parse(raw);
  rows=Array.isArray(parsed)?parsed:Array.isArray(parsed.guests)?parsed.guests:[parsed];
}catch(error){
  if(!raw.includes('\n'))throw error;
  rows=raw.split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s));
}
if(values['rules-only']&&(values.readings||values.reader))throw new Error('--rules-only 与全文读解选项互斥');
const readings=values.readings?JSON.parse(await readFile(values.readings,'utf8')):values['rules-only']?[]:undefined;
const reader=values.reader?(await import(pathToFileURL(resolve(values.reader)).href)).interpretBlessing:undefined;
if(values.reader&&typeof reader!=='function')throw new Error('读解模块须导出 interpretBlessing 函数');
const batch=await analyzeBlessings(rows,{readings,reader});
if(values.midi){
  if(!values.id)throw new Error('输出示范乐句须指定 --id');
  const item=batch.items.find(x=>x.id===values.id);
  if(!item?.music)throw new Error('该编号没有有证据的音乐操作');
  const {composeMusicV2,encodeMidiV2}=await import('./music-function-v2.mjs');
  const piece=composeMusicV2(semanticPhraseSpec(item));
  await writeFile(values.midi,encodeMidiV2(piece.midi));
}
const output=JSON.stringify(batch,null,2)+'\n';
if(values.output)await writeFile(values.output,output);else process.stdout.write(output);
