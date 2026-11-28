import { parseArgs } from 'node:util';
import { readFile,writeFile,mkdir,mkdtemp,rename,rm,lstat,realpath,stat } from 'node:fs/promises';
import { resolve,dirname,join,extname,relative,sep,isAbsolute } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { composeFromAnalysis, composeTextSeries, transcribeRecordings } from './text-to-music.mjs';
import { readableTranscripts, transcriptFormat, transcriptTexts } from './recording-to-music.mjs';
import { encodeMidiV2,renderMusicV2 } from './music-function-v2.mjs';

const {values}=parseArgs({options:{
  input:{type:'string'},analysis:{type:'string'},recordings:{type:'string'},config:{type:'string'},score:{type:'string'},out:{type:'string'},
  'transcribe-only':{type:'boolean'},'asr-provider':{type:'string'},'asr-model':{type:'string'},'asr-python':{type:'string'},'asr-normalization':{type:'string'},language:{type:'string'},
  demo:{type:'boolean'},reader:{type:'string'},wav:{type:'boolean'},soundfont:{type:'string'},renderer:{type:'string'},'sample-bank':{type:'string'},help:{type:'boolean'}
}});
const transcribeOnly = values['transcribe-only'];
const inputs = [values.input, values.analysis, values.recordings, values.demo].filter(Boolean);
if (values.help || !values.out || inputs.length !== 1 || (transcribeOnly && !values.recordings)) {
  console.log(`婚礼祝福编曲 · Blessing to Music
  node wedding-music.mjs --demo --out demo --wav
  node wedding-music.mjs --input 祝福.txt --out 作品 [--config 配置.json] [--wav]
  node wedding-music.mjs --recordings 录音文件或目录或清单.json --transcribe-only --out 转写
  node wedding-music.mjs --input 转写/transcripts.json --out 已校对作品 --wav
  node wedding-music.mjs --recordings 录音目录 --out 即时试听 [--config 配置.json] [--wav]
  node wedding-music.mjs --analysis 已存语义.json --out 重编作品 [--config 配置.json]

--input 支持 TXT、JSON、JSONL 及校对后的 transcripts.json。输出请指定新的目录。
--reader 模块.mjs 或 --reader builtin-http 接入全文读解；后者读取 TEXT_MUSIC_CHAT_URL、
TEXT_MUSIC_MODEL 与可选的 TEXT_MUSIC_CHAT_TOKEN。
--score 曲谱.json 使用既有曲谱。--wav 输出立体声试听。
--renderer auto（默认）按配器选用内置实录或合成试听。recorded 指定实录，preview 指定合成试听。
--sample-bank 清单.json 加载自己的逐音 WAV 录音。--soundfont 音色.sf2 通过外部采样器使用 SF2。
识别选项  --language zh  --asr-provider 名称  --asr-model 模型  --asr-python 路径
          --asr-normalization simplified|none`);
  process.exit(values.help ? 0 : 1);
}
if (values.demo) values.input = fileURLToPath(new URL('../examples/blessings.jsonl', import.meta.url));
const dir=resolve(values.out);
try{await lstat(dir);throw new Error('输出目录已存在，请另用新目录');}
catch(error){if(error.code!=='ENOENT')throw error;}
async function canonicalTarget(path) {
  try{return await realpath(path);}
  catch(error){
    if(error.code!=='ENOENT') throw error;
    return join(await canonicalTarget(dirname(path)),relative(dirname(path),path));
  }
}
if (values.recordings && (await stat(values.recordings)).isDirectory()) {
  const rel = relative(await realpath(values.recordings), await canonicalTarget(dir));
  if (rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel)) throw new Error('请把输出目录放在录音源目录之外，避免下一轮误读自己的试听音频');
}

const defaultConfig = values.demo ? new URL('../examples/config.json', import.meta.url) :
  new URL('../examples/text-to-music/arrangement-v1.json', import.meta.url);
const configPath = values.config ?? (values.analysis || transcribeOnly ? null : defaultConfig);
const config = configPath ? JSON.parse(await readFile(configPath, 'utf8')) : {};
if (values.score) {
  if (config.music?.baseSpec !== undefined || config.arrangement?.baseSpec !== undefined)
    throw new Error('已有曲谱只需通过 --score 或 baseSpec 提供一次');
  config.arrangement = {...config.arrangement, baseSpec: JSON.parse(await readFile(values.score, 'utf8'))};
}
const json = (folder, name, value) => writeFile(join(folder,name),JSON.stringify(value,null,2)+'\n');
let transcripts;
async function inputTexts() {
  if (values.recordings) {
    const asr = {...config.asr};
    for (const [flag,key] of [['asr-provider','provider'],['asr-model','model'],['asr-python','python'],['asr-normalization','normalization'],['language','language']])
      if (values[flag]!==undefined) asr[key] = values[flag];
    transcripts = await transcribeRecordings(values.recordings, asr);
    return transcriptTexts(transcripts);
  }
  const content = await readFile(values.input,'utf8');
  if(extname(values.input).toLowerCase()==='.txt') return [content];
  const raw = content.trim();
  let data;
  try{data=JSON.parse(raw);}
  catch(error){
    if(!raw.includes('\n'))throw error;
    data=raw.split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s));
  }
  if(data?.format===transcriptFormat) {
    transcripts=data;
    return transcriptTexts(data);
  }
  return Array.isArray(data)?data:(data.texts??data.guests??[data]);
}
async function loadSeries() {
  if (values.analysis) {
    if (values.reader) throw new Error('--analysis 复用已存语义，请移除 --reader');
    const analysis = JSON.parse(await readFile(values.analysis, 'utf8'));
    if (!Array.isArray(analysis.items) || !analysis.selection) throw new Error('输入须为 analyzeTexts 的完整输出');
    const result = composeFromAnalysis(analysis, {...config.music, ...config.arrangement});
    return {seed:analysis.selection.seed, rounds:[result]};
  }
  const rows = await inputTexts();
  if(transcribeOnly) return null;
  const readerUrl = values.reader === 'builtin-http' ? new URL('./text-model-reader.mjs', import.meta.url) :
    values.reader ? pathToFileURL(resolve(values.reader)) : null;
  const adapter = readerUrl ? await import(readerUrl.href) : null;
  const reader=adapter?.interpretText??adapter?.interpretBlessing;
  if(adapter && typeof reader!=='function')throw new Error('读解模块须导出 interpretText');
  return composeTextSeries(rows,config,{reader,verify:adapter?.verifyText??reader});
}
async function writeMusic(series,temp) {
  const index={seed:series.seed,rounds:[]};
  await json(temp,'arrangement-config.json',{arrangement:{...config.music,...config.arrangement}});
  for(const [n,{analysis,plan,spec,piece}] of series.rounds.entries()){
    const folder=series.rounds.length===1?'.':'round-'+String(n+1).padStart(2,'0');
    const dest=join(temp,folder);
    await mkdir(dest,{recursive:true});
    await json(dest,'analysis.json',analysis);
    await json(dest,'song-plan.json',plan);
    if(piece){
      await json(dest,'score.json',spec);
      if (values.wav) {
        const {wavBytes, midiBytes, ...report} = await renderMusicV2(piece, {
          renderer: values.renderer,
          bankPath: values['sample-bank'] && resolve(values['sample-bank']),
          soundfontPath: values.soundfont && resolve(values.soundfont),
        });
        await writeFile(join(dest,'music.mid'),midiBytes);
        await writeFile(join(dest,'music.wav'),wavBytes);
        await json(dest,'render.json',report);
        if (report.previewReason) console.error(report.previewReason);
      } else {
        await writeFile(join(dest,'music.mid'),encodeMidiV2(piece.midi));
      }
    }
    index.rounds.push({folder,selected:analysis.selection.selected,seed:analysis.selection.seed,
      sections:plan.sections.length,seconds:piece?.duration??0,ids:analysis.selection.ids});
  }
  await json(temp,'series.json',index);
  return {seed:index.seed,counts:index.rounds.map(r=>r.selected),seconds:index.rounds.map(r=>r.seconds)};
}

await mkdir(dirname(dir),{recursive:true});
const temp=await mkdtemp(join(dirname(dir),'.text-music-'));
try {
  let summary;
  try {
    const series=await loadSeries();
    summary=series ? await writeMusic(series,temp) : {transcribed:transcripts.texts.length};
  } catch (error) {
    if (!transcripts) throw error;
    // Preserve the full transcript batch on downstream failure; publish no partial score.
    await rm(temp,{recursive:true,force:true});
    await mkdir(temp);
    await json(temp,'error.json',{message:error.message});
    process.exitCode=1;
    summary={error:error.message,transcripts:join(dir,'transcripts.json')};
  }
  if (transcripts) {
    await json(temp,'transcripts.json',transcripts);
    await writeFile(join(temp,'transcripts.txt'),readableTranscripts(transcripts),'utf8');
  }
  await rename(temp,dir);
  console.log(JSON.stringify(summary));
} finally { await rm(temp,{recursive:true,force:true}); }
