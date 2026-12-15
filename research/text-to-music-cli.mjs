import { savedBrief } from './analysis-integrity.mjs';
import { isDeepStrictEqual } from 'node:util';
import { parseArgs } from 'node:util';
import { readFile,writeFile,mkdir,mkdtemp,rename,rm,lstat,realpath,stat } from 'node:fs/promises';
import { resolve,dirname,join,extname,relative,sep,isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arrangementBrief, composeFromAnalysis, composeTextSeries, retargetAnalysis, transcribeRecordings } from './text-to-music.mjs';
import { readableTranscripts, transcriptFormat, transcriptTexts } from '../src/recording-to-music.mjs';
import { encodeMidiV2,renderMusicV2 } from './music-function-v2.mjs';
import { makeResearchScores } from './research-score.mjs';

const {values}=parseArgs({options:{
  input:{type:'string'},analysis:{type:'string'},recordings:{type:'string'},config:{type:'string'},score:{type:'string'},out:{type:'string'},
  'transcribe-only':{type:'boolean'},'asr-provider':{type:'string'},'asr-model':{type:'string'},'asr-python':{type:'string'},'asr-normalization':{type:'string'},language:{type:'string'},
  reader:{type:'string'},wav:{type:'boolean'},soundfont:{type:'string'},'sample-bank':{type:'string'},stems:{type:'boolean'},help:{type:'boolean'}
}});
const transcribeOnly = values['transcribe-only'];
const inputs = [values.input,values.analysis,values.recordings].filter(Boolean);
if(values.help || !values.out || inputs.length!==1 || (transcribeOnly && !values.recordings)){
  console.log('node btm.mjs --input 文本或transcripts.json [--config 配置.json] --out 新目录 [--wav]');
  console.log('node btm.mjs --analysis 已存语义.json [--config 配置.json] --out 新目录 [--wav]');
  console.log('node btm.mjs --recordings 录音文件、目录或清单.json --transcribe-only --out 新目录');
  console.log('node btm.mjs --recordings 录音文件、目录或清单.json [--config 配置.json] --out 新目录 [--wav]');
  console.log('识别选项：--asr-provider 名称 --asr-model 本地模型 --asr-python 解释器 --asr-normalization simplified|none --language zh。作曲选项：--reader 模块.mjs --score 已有曲谱.json --soundfont 音色.sf2');
  console.log('新文本或录音省略配置时使用科研编排，也可在配置中设置 arrangement.research。用 --sample-bank bank.json 渲染实录音色，可加 --stems 导出分轨。');
  process.exit(values.help?0:1);
}
if (!transcribeOnly && (values.wav || values.stems) && !values.soundfont && !values['sample-bank'])
  values['sample-bank'] = fileURLToPath(new URL('../samples/bank.json', import.meta.url));
if (values.stems && !values['sample-bank']) throw new Error('--stems 需要 --sample-bank');
if (values.soundfont && values['sample-bank']) throw new Error('--soundfont 与 --sample-bank 请选择其一');
if (transcribeOnly && values['sample-bank']) throw new Error('仅转写时无需提供音源');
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

let resolvedBrief;
const config = values.config ? JSON.parse(await readFile(values.config,'utf8')) : {};
if (values.score) {
  if (config.music?.baseSpec !== undefined || config.arrangement?.baseSpec !== undefined)
    throw new Error('已有曲谱只需通过 --score 或 baseSpec 提供一次');
  config.arrangement = {...config.arrangement, baseSpec: JSON.parse(await readFile(values.score, 'utf8'))};
}
async function useRecordedInstruments(brief) {
  if (brief.research === undefined || !values['sample-bank']) return brief;
  if (!brief.research || typeof brief.research !== 'object' || Array.isArray(brief.research)) throw new Error('research 须为配置对象');
  const { recordedPrograms } = await import('./recorded-render.mjs');
  const bankPrograms = await recordedPrograms(values['sample-bank']);
  const requested = brief.research.availablePrograms;
  const availablePrograms = requested === undefined ? bankPrograms : requested.filter(program => bankPrograms.includes(program));
  return {...brief,research:{...brief.research,availablePrograms}};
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
    const requested = {...config.music, ...config.arrangement};
    resolvedBrief = await useRecordedInstruments(savedBrief(analysis,requested,config));
    const changed = resolvedBrief.research ? retargetAnalysis(analysis,config) : analysis;
    // Repeating the same commission must not replace a reader's selection.
    const same = isDeepStrictEqual(changed.scene,analysis.scene) && isDeepStrictEqual(changed.purpose,analysis.purpose);
    const result = composeFromAnalysis(same ? analysis : changed, resolvedBrief);
    return {seed:analysis.selection.seed, rounds:[result]};
  }
  const rows = await inputTexts();
  if(transcribeOnly) return null;
  const adapter=values.reader?await import(pathToFileURL(resolve(values.reader)).href):null;
  const reader=adapter?.interpretText??adapter?.interpretBlessing;
  if(adapter && typeof reader!=='function')throw new Error('读解模块须导出 interpretText');
  resolvedBrief = await useRecordedInstruments(arrangementBrief(config));
  return composeTextSeries(rows,{...config,arrangement:resolvedBrief},{reader,verify:adapter?.verifyText??reader});
}
async function writeMusic(series,temp) {
  const index={seed:series.seed,rounds:[]};
  await json(temp,'arrangement-config.json',{arrangement:resolvedBrief,...(config.render?{render:config.render}:{})});
  for(const [n,{analysis,plan,spec,piece,notation}] of series.rounds.entries()){
    const folder=series.rounds.length===1?'.':'round-'+String(n+1).padStart(2,'0');
    const dest=join(temp,folder);
    await mkdir(dest,{recursive:true});
    await json(dest,'analysis.json',analysis);
    await json(dest,'song-plan.json',plan);
    if(piece){
      await json(dest,'score.json',spec);
      await writeFile(join(dest,'music.mid'),encodeMidiV2(piece.midi));
      if(notation){
        const notationDir = join(dest,'notation');
        await mkdir(notationDir);
        await json(dest,'notation-score.json',notation);
        const scores = makeResearchScores(notation,plan.research.parts,piece);
        await writeFile(join(notationDir,'full.musicxml'),scores.full);
        for (const [folder,rows] of [['groups',scores.groups],['parts',scores.parts]]) {
          const target = join(notationDir,folder);
          await mkdir(target);
          for (const row of rows) {
            await writeFile(join(target,row.name+'.musicxml'),row.xml);
            await writeFile(join(target,row.name+'.mid'),row.midi);
          }
        }
        await json(notationDir,'index.json',{groups:scores.groups.map(({name,family}) => ({name,family})),parts:plan.research.parts});
      }
      if(values.wav || values['sample-bank']){
        const stemDirectory = join(dest,'stems');
        if (values.stems) await mkdir(stemDirectory);
        const render = await renderMusicV2(piece,{
          soundfontPath:values.soundfont ? resolve(values.soundfont) : undefined,
          bankPath:values['sample-bank'] ? resolve(values['sample-bank']) : undefined,
          writeStem:values.stems ? (name,bytes) => {
            if (!/^[a-zA-Z][\w-]*$/.test(name)) throw new Error('分轨名称须使用字母、数字、下划线或连字符');
            return writeFile(join(stemDirectory,name+'.wav'),bytes);
          } : undefined,
          stableSamples:config.render?.stableSamples,
          maxPitchShift:values['sample-bank'] ? config.render?.maxPitchShift : undefined
        });
        const {wavBytes,midiBytes,...report} = render;
        await writeFile(join(dest,'music.wav'),wavBytes);
        if (notation || values['sample-bank']) await json(dest,'render.json',report);
      }
    }
    index.rounds.push({folder,selected:analysis.selection.selected,seed:analysis.selection.seed,
      sections:plan.sections.length,seconds:piece?.duration??0,ids:analysis.selection.ids,
      ...(plan.research ? {status:plan.research.status} : {})});
  }
  await json(temp,'series.json',index);
  if (index.rounds.some(round => round.status === 'infeasible')) process.exitCode = 1;
  return {seed:index.seed,counts:index.rounds.map(r=>r.selected),seconds:index.rounds.map(r=>r.seconds),
    ...(index.rounds.some(round => round.status) ? {status:index.rounds.map(r=>r.status)} : {})};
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
