import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transcribeAudio } from '../src/speech-transcriber.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'local-asr-test-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return dir;
}

test('audio input and options are checked before attempting local inference', async t => {
  const dir = await temporary(t);
  await assert.rejects(transcribeAudio(dir), /非空文件/);
  const file = join(dir, 'guest.wav');
  await writeFile(file, '');
  await assert.rejects(transcribeAudio(file), /非空文件/);
  await assert.rejects(transcribeAudio(file, {provider:'online'}), /未知本地/);
  await assert.rejects(transcribeAudio(file, {language:42}), /语言代码/);
  await assert.rejects(transcribeAudio(file, {timeoutMs:-1}), /正整数/);
  await assert.rejects(transcribeAudio(file, {normalization:'correct-names'}), /asr.normalization/);
});

test('an incomplete local model fails explicitly', async t => {
  const dir = await temporary(t);
  const file = join(dir, 'guest.wav');
  await writeFile(file, 'RIFF');
  await assert.rejects(transcribeAudio(file, {model:dir}), /缺少本地 Whisper 模型/);
  await assert.rejects(transcribeAudio(file, {provider:'openai-whisper', model:dir}), /缺少本地 Whisper \.pt/);
  await assert.rejects(transcribeAudio(file, {model:join(dir,'missing.pt')}), /缺少本地 Whisper \.pt/);
});

test('a standard local Whisper checkpoint returns timed segments through the portable backend',
  {skip: !process.env.WEDDING_ASR_TEST_PT || !process.env.WEDDING_ASR_TEST_AUDIO}, async () => {
    const result = await transcribeAudio(process.env.WEDDING_ASR_TEST_AUDIO, {
      model:process.env.WEDDING_ASR_TEST_PT, normalization:'none'
    });
    assert.equal(result.provider, 'openai-whisper');
    assert.equal(result.timeResolution, 'model-segment');
    assert.equal(result.requiresReview, true);
    assert.equal(result.normalizedText, result.text);
    assert.match(result.text, /\p{Script=Han}/u);
    for (const segment of result.segments) {
      assert.ok(segment.start >= 0 && segment.end > segment.start && segment.end <= result.durationSeconds);
      assert.ok(Number.isFinite(segment.meanLogProbability));
    }
  });

test('real offline CPU recognition returns an unreviewed transcript with acoustic-time bounds',
  {skip: !process.env.WEDDING_ASR_TEST_AUDIO}, async () => {
    const result = await transcribeAudio(process.env.WEDDING_ASR_TEST_AUDIO);
    assert.equal(result.provider, 'local-whisper');
    assert.equal(result.language, 'zh');
    assert.equal(result.device, 'cpu');
    assert.equal(result.timeResolution, 'audio-window');
    assert.equal(result.requiresReview, true);
    assert.ok(result.reviewFlags.includes('proper-names-unverified'));
    assert.match(result.text, /\p{Script=Han}/u);
    assert.equal(result.text, result.segments.map(s => s.text).join(''));
    assert.equal(result.normalization.requested, 'simplified');
    assert.ok(['applied', 'unavailable'].includes(result.normalization.status));
    assert.equal(result.normalizedText, result.segments.map(s => s.normalizedText).join(''));
    if (result.normalization.status === 'applied') {
      assert.match(result.normalization.engine, /ICU/);
      for (const [traditional, simplified] of [['語','语'], ['話','话'], ['請','请']]) {
        if (result.text.includes(traditional)) assert.ok(result.normalizedText.includes(simplified));
      }
    } else {
      assert.equal(result.normalizedText, result.text);
      assert.ok(result.reviewFlags.includes('script-normalization-unavailable'));
    }
    for (const s of result.segments) {
      assert.ok(s.start >= 0 && s.end > s.start && s.end <= result.durationSeconds);
      assert.ok(Number.isFinite(s.meanLogProbability));
    }
  });

test('disabling script conversion retains exactly the raw machine spelling and times',
  {skip: !process.env.WEDDING_ASR_TEST_AUDIO}, async () => {
    const result = await transcribeAudio(process.env.WEDDING_ASR_TEST_AUDIO, {normalization:'none'});
    assert.deepEqual(result.normalization, {requested:'none', status:'disabled'});
    assert.equal(result.normalizedText, result.text);
    for (const segment of result.segments) assert.equal(segment.normalizedText, segment.text);
  });

test('real backend declines a silent PCM window without inventing words',
  {skip: !process.env.WEDDING_ASR_TEST_AUDIO}, async t => {
    const dir = await temporary(t);
    const file = join(dir,'silence.wav');
    const wav = Buffer.alloc(44 + 32000);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(16000,24); wav.writeUInt32LE(32000,28); wav.writeUInt16LE(2,32);
    wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(32000,40);
    await writeFile(file,wav);
    await assert.rejects(transcribeAudio(file), /静音/);
  });
