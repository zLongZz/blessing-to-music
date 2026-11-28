import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, mkdir, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeFromRecordings, composeRecordingSeries, transcribeRecordings } from '../src/text-to-music.mjs';
import { readableTranscripts, transcriptTexts } from '../src/recording-to-music.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../src/text-to-music-cli.mjs',import.meta.url));
const config = { scene:'婚礼', purpose:'祝福', selection:{mode:'all'} };
const readJSON = async path => JSON.parse(await readFile(path,'utf8'));
const stub = text => ({provider:'unit-test',model:'fixture',language:'zh',text,segments:[{start:0,end:2,text}]});
async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'recordings-asr-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

test('manifest preserves one row per recording, original audio hashes and timed machine transcript', async t => {
  const dir=await fixture(t);
  await writeFile(join(dir,'couple.wav'),'audio bytes for test adapter');
  await writeFile(join(dir,'manifest.json'),JSON.stringify({recordings:[{id:'G2',path:'couple.wav',roles:['夫妻']}]}));
  const text='我是新郎的朋友。\n祝你们新婚快乐！';
  const services={transcribe:async (file, asr)=>{
    assert.equal(file,join(dir,'couple.wav'));
    assert.equal(asr.language,'zh');
    return stub(text);
  }};
  const result=await composeFromRecordings(join(dir,'manifest.json'),{...config,asr:{language:'zh'}},services);
  assert.ok(result.piece);
  assert.deepEqual(result.analysis.selection.ids,['G2']);
  assert.deepEqual(result.analysis.items[0].roles,['夫妻']);
  assert.equal(result.analysis.items[0].text,text);
  const [row]=result.transcripts.texts;
  assert.equal(row.source.sha256,createHash('sha256').update('audio bytes for test adapter').digest('hex'));
  assert.equal(row.source.file,'couple.wav');
  assert.deepEqual(row.asr,stub(text));
  assert.equal(row.text,text);
});

test('multi-round entry transcribes once per file; empty, missing and interrupted files remain explicit',async t=>{
  const dir=await fixture(t);
  const file=join(dir,'one.wav');
  await writeFile(file,'test-audio');
  let calls=0;
  const svc={transcribe:async()=>{calls++;return stub('新婚快乐！');}};
  const series=await composeRecordingSeries([{id:'one',path:file}],{
    ...config,selection:{mode:'random',count:1,rounds:2,seed:'asr-repeat'}
  },svc);
  assert.equal(calls,1);
  assert.deepEqual(series.rounds.map(r=>r.analysis.selection.ids),[['one'],['one']]);
  const missing={id:'missing',path:join(dir,'unknown.wav')};
  const batch=await transcribeRecordings([{id:'one',path:file},missing],{},svc);
  assert.equal(batch.texts[0].text,'新婚快乐！');
  assert.equal(batch.texts[1].text,null);
  assert.ok(batch.texts[1].error);
  assert.throws(()=>transcriptTexts(batch),err=>err.transcripts===batch && /missing/.test(err.message));
  batch.texts[1].text='我们都替你们高兴！';
  assert.equal(transcriptTexts(batch)[1].text,batch.texts[1].text);
  for (const backend of [async()=>stub('  '), async()=>({...stub('新婚快乐'),segments:[{start:1,end:0,text:'新婚快乐'}]}),
    async()=>{await writeFile(file,'different recorded bytes');return stub('新婚快乐！');}]) {
    const failed=await transcribeRecordings([file],{},{transcribe:backend});
    assert.equal(failed.texts[0].asr,null);
    assert.ok(failed.texts[0].error);
  }
  await assert.rejects(transcribeRecordings([{id:'x',path:file},{id:'x',path:file}],{},svc),/重复/);
});

test('automatic simplified text feeds the semantic function while original ASR and segment words are preserved', async t => {
  const dir = await fixture(t), file = join(dir,'wish.wav');
  await writeFile(file,'audio for normalization fixture');
  const raw = '祝你們新婚快樂！', normalized = '祝你们新婚快乐！';
  const result = await composeFromRecordings([file],config,{
    transcribe: async () => ({...stub(raw), normalizedText:normalized, normalization:{requested:'simplified',status:'applied'}})
  });
  const batch = result.transcripts, [row] = batch.texts;
  assert.equal(row.asr.segments[0].text,raw);
  assert.equal(row.asr.text,raw);
  assert.equal(row.text,normalized);
  assert.equal(result.analysis.items[0].text,normalized);
  assert.match(readableTranscripts(batch),/自动转写，待核对/);
  row.asr.segments[0].meanLogProbability = -1.2;
  assert.match(readableTranscripts(batch),/建议回听　[\d.]+–[\d.]+ 秒/);
  row.text = '祝你们新婚快乐，天天开心！';
  assert.match(readableTranscripts(batch),/已编辑文字/);
});

test('CLI saves failed audio batch, accepts a corrected transcript, and keeps raw ASR times intact',async t=>{
  const dir=await fixture(t), audio=join(dir,'source'), batch=join(dir,'batch'), out=join(dir,'score');
  await mkdir(audio);
  await writeFile(join(audio,'bad.wav'),'');
  await writeFile(join(audio,'notes.txt'),'非录音');
  await assert.rejects(run(process.execPath,[cli,'--recordings',audio,'--transcribe-only','--out',batch]),err=>err.code===1);
  assert.deepEqual((await readdir(batch)).sort(),['error.json','transcripts.json','transcripts.txt']);
  assert.match(await readFile(join(batch,'transcripts.txt'),'utf8'),/缺少文字/);
  const transcripts=await readJSON(join(batch,'transcripts.json'));
  assert.equal(transcripts.texts.length,1);
  assert.equal(transcripts.texts[0].source.file,'bad.wav');
  assert.ok(transcripts.skipped.some(item=>item.relativePath==='notes.txt'));
  assert.ok(transcripts.texts[0].error);
  const [row]=transcripts.texts;
  const original=stub('先婚快乐');
  row.asr=original;
  row.text='新婚快乐！';
  const edited=join(dir,'corrected.json');
  await writeFile(edited,JSON.stringify(transcripts));
  const configPath=join(dir,'config.json');
  await writeFile(configPath,JSON.stringify(config));
  await run(process.execPath,[cli,'--input',edited,'--config',configPath,'--out',out]);
  assert.equal((await readJSON(join(out,'analysis.json'))).items[0].text,'新婚快乐！');
  assert.deepEqual((await readJSON(join(out,'transcripts.json'))).texts[0].asr,original);
  assert.match(await readFile(join(out,'transcripts.txt'),'utf8'),/已编辑文字\n新婚快乐！/);
  assert.equal((await readFile(join(out,'music.mid'))).subarray(0,4).toString(),'MThd');
  const second=join(audio,'accidental-output');
  await assert.rejects(run(process.execPath,[cli,'--recordings',audio,'--transcribe-only','--out',second]),/录音源目录之外/);
  await assert.rejects(run(process.execPath,[cli,'--input',edited,'--config',configPath,'--out',out]),/输出目录已存在/);
});
