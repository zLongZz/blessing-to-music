import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';

export const transcriptFormat = 'wedding-recording-transcripts-v1';

async function recordingsIn(input) {
  if (Array.isArray(input)) return { entries: input, root: process.cwd(), skipped: [] };
  const path = resolve(input);
  if ((await stat(path)).isDirectory()) {
    const { discoverRecordings } = await import('./discover-recordings.mjs');
    const inventory = await discoverRecordings(path);
    const entries = inventory.files.map(file => file.relativePath);
    const skipped = [];
    for (const file of inventory.skipped) {
      if (file.reason === 'empty-or-over-2GiB') entries.push({path:file.relativePath, error:'录音为空或超过 2 GiB'});
      else skipped.push(file);
    }
    return {entries, root: inventory.root, skipped};
  }
  if (extname(path).toLowerCase() === '.json') {
    const data = JSON.parse(await readFile(path, 'utf8'));
    return {entries: Array.isArray(data) ? data : data.recordings, root: dirname(path), skipped: []};
  }
  return {entries: [basename(path)], root: dirname(path), skipped: []};
}

function recordingRows(entries, root) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('没有找到录音。清单使用 recordings 数组，每项为文件路径或 {id, path, roles}。');
  const ids = new Set();
  return entries.map((value, index) => {
    const entry = typeof value === 'string' ? {path:value} : value;
    if (typeof entry?.path !== 'string' || !entry.path.trim()) throw new Error('录音清单第 '+(index+1)+' 项缺少 path');
    const id = entry.id ?? 'R-' + createHash('sha256').update(entry.path).digest('hex').slice(0,16);
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error('无效或重复的录音编号 '+id);
    ids.add(id);
    const roles = entry.roles ?? [];
    if (!Array.isArray(roles) || !roles.every(role => typeof role === 'string' && role.trim())) throw new Error(id+' 的 roles 须为字符串数组');
    return {id, roles, source:{file:entry.path}, path:resolve(root, entry.path), error:entry.error};
  });
}

function checkedRecognition(result) {
  if (!result || typeof result.text !== 'string' || !result.text.trim()) throw new Error('没有识别出可用文字');
  if (result.normalizedText != null && (typeof result.normalizedText !== 'string' || !result.normalizedText.trim()))
    throw new Error('识别后的规范化文字为空或格式无效');
  if (typeof result.provider !== 'string' || !result.provider.trim()) throw new Error('识别结果缺少 provider');
  if (!Array.isArray(result.segments)) throw new Error('识别结果缺少 segments');
  let previousStart = -1;
  for (const segment of result.segments) {
    if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.start < 0 ||
        segment.start < previousStart || segment.end < segment.start || typeof segment.text !== 'string')
      throw new Error('识别分段的时间或文字无效');
    previousStart = segment.start;
  }
  return result;
}

/** One file is one complete utterance, including conversations by multiple guests. */
export async function transcribeRecordings(input, options = {}, services = {}) {
  const {entries, root, skipped} = await recordingsIn(input);
  const recordings = recordingRows(entries, root);
  const transcribe = services.transcribe ?? (async (path, settings) => {
    const { transcribeAudio } = await import('./speech-transcriber.mjs');
    return transcribeAudio(path, settings);
  });
  const texts = [];
  for (const {id,roles,source,path,error} of recordings) {
    const row = {id, roles, source, text:null, asr:null};
    try {
      if (error) throw new Error(error);
      const before = await stat(path);
      if (!before.isFile() || before.size === 0) throw new Error('文件不存在、不是录音文件或内容为空');
      source.bytes = before.size;
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(path)) digest.update(chunk);
      source.sha256 = digest.digest('hex');
      const result = checkedRecognition(await transcribe(path, options));
      const after = await stat(path);
      if (after.ino !== before.ino || after.mtimeMs !== before.mtimeMs || after.size !== before.size)
        throw new Error('识别期间原录音发生变化，请重新识别');
      row.asr = result;
      row.text = result.normalizedText ?? result.text;
    } catch (failure) {
      row.error = failure.message;
    }
    texts.push(row);
  }
  return {format: transcriptFormat, texts, skipped};
}

/** Editable text feeds the score. The raw recognition and audio times stay tied to the recording. */
export function transcriptTexts(batch) {
  if (batch?.format !== transcriptFormat || !Array.isArray(batch.texts)) throw new Error('不是录音转写清单');
  if (!batch.texts.length) throw new Error('转写清单没有任何录音记录');
  const missing = batch.texts.filter(row => typeof row.text !== 'string' || !row.text.trim());
  if (missing.length) {
    const error = new Error('以下留言缺少文字，请核对 transcripts.json 后再作曲：'+
      missing.map(row => row.id+(row.error ? '（'+row.error+'）' : '')).join('、'));
    error.transcripts = batch;
    throw error;
  }
  return batch.texts.map(row => ({id:row.id, text:row.text, roles:row.roles ?? []}));
}

export function readableTranscripts(batch) {
  const blocks = batch.texts.map(row => {
    const hasText = typeof row.text === 'string' && Boolean(row.text.trim());
    let state = '自动转写，待核对';
    if (!hasText) state = '缺少文字';
    else if (!row.asr) state = '补录文字';
    else if (row.text !== (row.asr.normalizedText ?? row.asr.text)) state = '已编辑文字';
    const lines = [row.id + '　' + state, hasText ? row.text : '（空）'];
    if (row.source?.file) lines.push('原录音　' + row.source.file);
    if (row.asr && state === '自动转写，待核对') {
      for (const part of row.asr.segments ?? []) {
        if (Number.isFinite(part.start) && Number.isFinite(part.end) &&
            (part.meanLogProbability < -1 || part.tokenLimitReached))
          lines.push('建议回听　' + part.start.toFixed(1) + '–' + part.end.toFixed(1) + ' 秒　' + part.text);
      }
    }
    if (row.error) lines.push('录音识别记录　' + row.error);
    return lines.join('\n');
  });
  return ['宾客祝福文字', '每个编号对应一段发言。若需修订，请编辑 transcripts.json 里该编号的 text，再从文字入口作曲。',
    ...blocks].join('\n\n') + '\n';
}
