import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const helper = fileURLToPath(new URL('../scripts/transcribe-local-whisper.py', import.meta.url));
const defaultModel = 'mlx-community/whisper-base-mlx-q4';

async function hasWeights(directory) {
  try {
    await access(join(directory, 'config.json'), constants.R_OK);
    return (await stat(join(directory, 'weights.npz'))).size > 0;
  } catch {
    return false;
  }
}

async function locateModel(requested) {
  if (await hasWeights(resolve(requested))) return resolve(requested);
  if (/^[\w.-]+\/[\w.-]+$/.test(requested)) {
    const cache = process.env.HF_HUB_CACHE || join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub');
    const repo = join(cache, 'models--' + requested.replace('/', '--'));
    const heads = await readFile(join(repo, 'refs', 'main'), 'utf8').catch(() => '');
    const dir = join(repo, 'snapshots');
    const snapshots = await readdir(dir).catch(() => []);
    for (const name of new Set([heads.trim(), ...snapshots.sort()])) {
      if (/^[0-9a-f]{40}$/i.test(name) && await hasWeights(join(dir, name))) return join(dir, name);
    }
  }
  throw new Error('缺少本地 Whisper 模型文件：' + requested +
    '。请通过 asr.model 或 WEDDING_ASR_MODEL 指向含 config.json 和 weights.npz 的模型目录。');
}

async function locatePython(configured, provider) {
  if (configured) return configured;
  if (provider === 'openai-whisper') {
    const windows = process.platform === 'win32';
    const candidates = [
      process.env.VIRTUAL_ENV && join(process.env.VIRTUAL_ENV, windows ? 'Scripts/python.exe' : 'bin/python'),
      process.env.CONDA_PREFIX && join(process.env.CONDA_PREFIX, windows ? 'python.exe' : 'bin/python')
    ];
    for (const path of candidates.filter(Boolean)) {
      try { await access(path, constants.X_OK); return path; } catch { /* Try the active PATH. */ }
    }
    return windows ? 'python' : 'python3';
  }
  // A named conda environment can hold the two packages even when its bin is not on PATH.
  const registry = await readFile(join(homedir(), '.conda', 'environments.txt'), 'utf8').catch(() => '');
  const environments = [process.env.VIRTUAL_ENV, process.env.CONDA_PREFIX, ...registry.split(/\r?\n/)];
  for (const folder of new Set(environments.filter(Boolean))) {
    try {
      await access(join(folder, 'bin', 'mlx_whisper'), constants.X_OK);
      await access(join(folder, 'bin', 'python'), constants.X_OK);
      return join(folder, 'bin', 'python');
    } catch { /* Try the next local installation. */ }
  }
  return 'python3';
}

/** Recognize a local recording and return time spans in seconds for transcript review. */
export async function transcribeAudio(filePath, options = {}) {
  const {provider = 'auto', model = process.env.WEDDING_ASR_MODEL,
    python = process.env.WEDDING_ASR_PYTHON, timeoutMs = 20 * 60 * 1000, signal} = options;
  if (!['openai-whisper','local-whisper','auto'].includes(provider)) throw new TypeError('未知本地语音识别后端：' + provider);
  if (model !== undefined && (typeof model !== 'string' || !model.trim())) throw new TypeError('asr.model 须为本地模型路径或缓存模型名称');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new TypeError('asr.timeoutMs 须为正整数');
  const normalization = options.normalization ?? 'simplified';
  if (!['simplified', 'none'].includes(normalization))
    throw new TypeError('asr.normalization 须为 simplified 或 none');
  let language = options.language ?? 'zh';
  if (typeof language !== 'string' || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(language))
    throw new TypeError('asr.language 须为语言代码，如 zh');
  language = language.toLowerCase().split('-')[0];
  const audio = resolve(filePath);
  const info = await stat(audio);
  if (!info.isFile() || !info.size) throw new Error('语音输入须为非空文件：' + basename(audio));
  const backend = provider === 'auto' ? (/\.pt$/i.test(model ?? '') ? 'openai-whisper' : 'local-whisper') : provider;
  let modelPath;
  if (backend === 'openai-whisper') {
    modelPath = resolve(model ?? join(homedir(), '.cache', 'whisper', 'base.pt'));
    const checkpoint = await stat(modelPath).catch(() => null);
    if (!checkpoint?.isFile() || !checkpoint.size) throw new Error('缺少本地 Whisper .pt 权重：' + modelPath);
  } else {
    modelPath = await locateModel(model ?? defaultModel);
  }
  const executable = await locatePython(python, backend);
  let result;
  try {
    const {stdout} = await run(executable, [helper, '--provider', backend, '--audio', audio, '--model', modelPath,
      '--language', language, '--normalization', normalization], {
      timeout: timeoutMs, signal, maxBuffer: 16 * 1024 * 1024,
      env:{...process.env, HF_HUB_OFFLINE:'1', TRANSFORMERS_OFFLINE:'1', PYTHONDONTWRITEBYTECODE:'1', PYTHONIOENCODING:'utf-8'}
    });
    result = JSON.parse(stdout);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    const detail = error.killed ? '识别超时' : (error.stderr?.trim() || error.code || error.message);
    throw new Error('本地语音识别失败（' + basename(audio) + '）：' + detail, {cause:error});
  }
  if (typeof result.text !== 'string' || !result.text.trim() || !Array.isArray(result.segments) || !result.segments.length)
    throw new Error('识别器未输出有效文字：' + basename(audio));
  return result;
}
