"""Offline speech to text using a local Whisper checkpoint and PyTorch CPU.

Standard .pt checkpoints use openai-whisper. The alternative MLX checkpoint
loader uses the mlx-whisper wheel's resources without requiring a Metal device.
"""

import argparse
import importlib.metadata
import importlib.util
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np
import torch


RATE = 16000
WINDOW = 30 * RATE


def package_module(folder, name):
    spec = importlib.util.spec_from_file_location('wedding_whisper_' + name, folder / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def dequantize(packed, scales, biases, bits, group_size):
    per_word = 32 // bits
    shifts = np.arange(per_word, dtype=np.uint32) * bits
    codes = ((packed[:, :, None] >> shifts) & ((1 << bits) - 1)).astype(np.float32)
    grouped = codes.reshape(scales.shape[0], scales.shape[1], group_size)
    return (grouped * scales[:, :, None] + biases[:, :, None]).reshape(packed.shape[0], -1)


def load_model(folder, resources):
    definitions = package_module(resources, 'torch_whisper')
    cfg = json.loads((folder / 'config.json').read_text())
    dimensions = definitions.ModelDimensions(**{k: cfg[k] for k in definitions.ModelDimensions.__annotations__})
    model = definitions.Whisper(dimensions)
    with np.load(folder / 'weights.npz', allow_pickle=False) as archive:
        for name, dest in model.named_parameters():
            source = name.replace('.mlp.0.', '.mlp1.').replace('.mlp.2.', '.mlp2.')
            array = archive[source]
            prefix = source.removesuffix('.weight')
            if array.dtype == np.uint32:
                quant = cfg['quantization']
                array = dequantize(array, archive[prefix + '.scales'], archive[prefix + '.biases'],
                                   quant['bits'], quant['group_size'])
            if source.startswith('encoder.conv') and source.endswith('.weight'):
                array = array.transpose(0, 2, 1)
            if tuple(array.shape) != tuple(dest.shape):
                raise ValueError(f'权重与模型结构不符: {name}')
            dest.copy_(torch.from_numpy(array))
    return model.eval()


def read_wav(path):
    with wave.open(str(path), 'rb') as reader:
        width, channels, rate = reader.getsampwidth(), reader.getnchannels(), reader.getframerate()
        if width not in (1, 2, 3, 4) or reader.getcomptype() != 'NONE':
            raise wave.Error('requires integer PCM')
        buffer = reader.readframes(reader.getnframes())
    if width == 1:
        samples = np.frombuffer(buffer, dtype=np.uint8).astype(np.int32) - 128
    elif width == 3:
        octets = np.frombuffer(buffer, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        samples = (octets[:, 0] | (octets[:, 1] << 8) | (octets[:, 2] << 16))
        samples = (samples ^ 0x800000) - 0x800000
    else:
        samples = np.frombuffer(buffer, dtype='<i' + str(width))
    audio = samples.astype(np.float32).reshape(-1, channels).mean(axis=1) / float(2 ** (width * 8 - 1))
    if rate != RATE:
        from scipy.signal import resample_poly
        common = math.gcd(rate, RATE)
        audio = resample_poly(audio, RATE // common, rate // common)
    return audio


def decoder_binary(name, configured=None):
    if configured or shutil.which(name):
        return configured or shutil.which(name)
    # Conda may install a codec executable outside the active ASR environment.
    registry = Path.home() / '.conda' / 'environments.txt'
    if registry.is_file():
        for env in registry.read_text().splitlines():
            program = Path(env) / 'bin' / name
            if env and program.is_file() and os.access(program, os.X_OK):
                return str(program)
    return None


def normalize_transcript(segments, language, requested):
    """Expose a script-converted working copy while keeping every decoded token's spelling."""
    source = [part['text'] for part in segments]
    converted = source
    details = {'requested': requested, 'status': 'disabled' if requested == 'none' else 'not-applicable'}
    if requested == 'simplified' and language in ('zh', 'yue'):
        details['status'] = 'unavailable'
        candidates = [decoder_binary('uconv')]
        if sys.platform == 'darwin':
            candidates.extend(['/opt/homebrew/opt/icu4c/bin/uconv', '/usr/local/opt/icu4c/bin/uconv'])
        for program in filter(None, candidates):
            try:
                # A separator between acoustic windows passes through ICU unchanged.
                # Use stdin to keep private text out of process listings.
                result = subprocess.run([program, '-f', 'UTF-8', '-t', 'UTF-8', '-x', 'Traditional-Simplified'],
                                        input='\0'.join(source), encoding='utf-8', capture_output=True,
                                        check=True, timeout=30)
                pieces = result.stdout.split('\0')
                if len(pieces) == len(source) and all(pieces):
                    converted = pieces
                    details.update(status='applied', engine='ICU Traditional-Simplified')
                    break
            except (OSError, UnicodeError, subprocess.SubprocessError):
                continue
    for segment, text in zip(segments, converted):
        segment['normalizedText'] = text
    separator = '' if language in ('zh', 'ja', 'yue') else ' '
    return separator.join(converted), details


def load_audio(path):
    try:
        return read_wav(path)
    except (wave.Error, EOFError):
        pass
    with tempfile.TemporaryDirectory(prefix='wedding-pcm-') as directory:
        target = Path(directory) / 'clip.wav'
        ffmpeg = decoder_binary('ffmpeg', os.environ.get('WEDDING_ASR_FFMPEG'))
        sndfile = decoder_binary('sndfile-convert')
        commands = []
        if ffmpeg:
            commands.append(([ffmpeg, '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe',
                              '-i', str(path), '-ac', '1', '-ar', str(RATE), '-c:a', 'pcm_s16le', str(target)], None))
        if sndfile:
            commands.append(([sndfile, '-pcm16', str(path), str(target)], None))
        if shutil.which('afconvert'):
            commands.append((['afconvert', '-f', 'WAVE', '-d', 'LEI16', str(path), str(target)], None))
        if sys.platform == 'darwin':
            frameworks = Path('/Applications/IINA.app/Contents/Frameworks')
            if all((frameworks / name).is_file() for name in ('libavfilter.10.dylib', 'libavutil.59.dylib')):
                helper = Path(__file__).with_name('decode-iina-audio.py')
                commands.append(([sys.executable, str(helper), str(path), str(target)],
                                 {**os.environ, 'DYLD_LIBRARY_PATH': str(frameworks)}))
        if not commands:
            raise ValueError('此录音需可用的音频解码器，例如 ffmpeg；也可提供 PCM 16-bit WAV')
        errors = []
        for command, environment in commands:
            target.unlink(missing_ok=True)
            try:
                done = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=90)
                if done.returncode == 0:
                    return read_wav(target)
                errors.append(Path(command[0]).name + ': ' + (done.stderr or done.stdout).strip()[:180])
            except (OSError, wave.Error, EOFError, subprocess.TimeoutExpired) as error:
                errors.append(Path(command[0]).name + ': ' + str(error)[:180])
        raise ValueError('录音解码失败。请提供 PCM WAV 或通过 WEDDING_ASR_FFMPEG 指定解码器。' + ' / '.join(errors))


def audio_windows(audio):
    """Keep each inference inside a 30s context, preferring quiet splits before the limit."""
    cursor = 0
    while cursor < len(audio):
        end = len(audio)
        if end - cursor > 28 * RATE:
            start_search = cursor + 20 * RATE
            frame = RATE // 10
            # Leave a usable final context rather than an almost empty tail.
            search_frames = (min(cursor + 28 * RATE, end - 2 * RATE) - start_search) // frame
            quiet = audio[start_search:start_search + search_frames * frame].reshape(-1, frame)
            powers = np.mean(quiet ** 2, axis=1)
            # Choose the last comparably quiet frame to maximize available context.
            quietest = np.where(powers <= powers.min() * 1.2 + 1e-10)[0][-1]
            end = start_search + quietest * frame + frame // 2
        yield cursor, end
        cursor = end


def filterbank(audio, mel_filters):
    signal = torch.from_numpy(np.pad(audio, (0, WINDOW - len(audio))))
    spectrum = torch.stft(signal, 400, 160, window=torch.hann_window(400), return_complex=True)
    mel = torch.clamp(mel_filters @ spectrum[:, :-1].abs().square(), min=1e-10).log10()
    return ((torch.maximum(mel, mel.max() - 8) + 4) / 4).unsqueeze(0)


def decode(audio, model, tokenizer, filters):
    features = model.encoder(filterbank(audio, filters))
    # The language and transcribe token are fixed; no reference text or guest ID is prompted.
    tokens = list(tokenizer.sot_sequence_including_notimestamps)
    cache, hooks = model.install_kv_cache_hooks()
    generated = []
    scores = []
    try:
        step = torch.tensor([tokens])
        for _ in range(model.dims.n_text_ctx // 2):
            raw = model.decoder(step, features, cache)
            if not generated:
                no_speech = raw[0, tokens.index(tokenizer.sot)].softmax(-1)[tokenizer.no_speech].item()
            logits = raw[0, -1]
            logits[tokenizer.eot + 1:] = -torch.inf
            logits[list(tokenizer.non_speech_tokens)] = -torch.inf
            if not generated:
                logits[tokenizer.encoding.encode(' ') + [tokenizer.eot]] = -torch.inf
            next_token = logits.argmax().item()
            if next_token == tokenizer.eot:
                break
            scores.append(logits.log_softmax(-1)[next_token].item())
            generated.append(next_token)
            step = torch.tensor([[next_token]])
    finally:
        for hook in hooks:
            hook.remove()
    mean_logprob = sum(scores) / max(len(scores), 1)
    text = tokenizer.decode(generated).strip()
    if no_speech > 0.6 and mean_logprob < -1.0:
        text = ''
    return {'text': text, 'meanLogProbability': round(mean_logprob, 4),
            'noSpeechProbability': round(no_speech, 4), 'tokenLimitReached': len(generated) == model.dims.n_text_ctx // 2}


def mlx_segments(args, audio, model_path):
    resources = Path(importlib.metadata.distribution('mlx-whisper').locate_file('mlx_whisper'))
    model = load_model(model_path, resources)
    tokenizer_module = package_module(resources, 'tokenizer')
    tokenizer = tokenizer_module.get_tokenizer(True, language=args.language, task='transcribe',
                                                num_languages=model.dims.n_vocab - 51766)
    with np.load(resources / 'assets' / 'mel_filters.npz', allow_pickle=False) as bank:
        filters = torch.from_numpy(bank['mel_' + str(model.dims.n_mels)])
    segments = []
    for start, end in audio_windows(audio):
        chunk = audio[start:end]
        if np.max(np.abs(chunk)) <= 1 / 32768:
            continue
        decoded = decode(chunk, model, tokenizer, filters)
        if decoded['text']:
            segments.append({'start': start / RATE, 'end': end / RATE, **decoded})
    return segments


def openai_segments(args, audio, model_path):
    try:
        import whisper
    except ModuleNotFoundError as error:
        if error.name != 'whisper':
            raise
        raise ValueError('请在指定的 Python 环境安装 openai-whisper 和 scipy') from error
    # An absolute existing checkpoint path keeps inference entirely local.
    model = whisper.load_model(str(model_path), device='cpu')
    result = model.transcribe(audio, language=args.language, task='transcribe', fp16=False,
                              temperature=0.0, condition_on_previous_text=False, verbose=None)
    duration = len(audio) / RATE
    segments = []
    for part in result['segments']:
        text = part['text'].strip()
        if text:
            start = min(duration, max(0.0, part['start']))
            end = min(duration, max(start, part['end']))
            segments.append({'start': start, 'end': end, 'text': text,
                             'meanLogProbability': round(part['avg_logprob'], 4),
                             'noSpeechProbability': round(part['no_speech_prob'], 4)})
    return segments


@torch.inference_mode()
def transcribe(args):
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    audio = load_audio(Path(args.audio))
    duration = len(audio) / RATE
    if not len(audio) or not np.any(np.abs(audio) > 1 / 32768):
        raise ValueError('录音为空或静音')
    model_path = Path(args.model).resolve()
    standard = args.provider == 'openai-whisper'
    segments = openai_segments(args, audio, model_path) if standard else mlx_segments(args, audio, model_path)
    if not segments:
        raise ValueError('未识别出语音文字')
    text = ('' if args.language in ('zh','ja','yue') else ' ').join(s['text'] for s in segments)
    normalized, normalization = normalize_transcript(segments, args.language, args.normalization)
    cached_repo = model_path.parent.parent.name
    identifier = cached_repo.removeprefix('models--').replace('--', '/') if model_path.parent.name == 'snapshots' else model_path.name
    flags = ['proper-names-unverified']
    if normalization['status'] == 'unavailable':
        flags.append('script-normalization-unavailable')
    if any(part['meanLogProbability'] < -1.0 for part in segments):
        flags.append('low-decoder-score')
    if any(part.get('tokenLimitReached') for part in segments):
        flags.append('decoder-token-limit')
    return {'text': text, 'normalizedText': normalized, 'normalization': normalization,
            'segments': segments, 'language': args.language, 'model': identifier,
            'modelRevision': model_path.name if model_path.parent.name == 'snapshots' else None,
            'requiresReview': True, 'reviewFlags': flags,
            'modelPath': str(model_path), 'provider': args.provider, 'device': 'cpu',
            'timeResolution': 'model-segment' if standard else 'audio-window', 'durationSeconds': duration}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--provider', choices=('local-whisper', 'openai-whisper'), default='local-whisper')
    parser.add_argument('--audio', required=True)
    parser.add_argument('--model', required=True)
    parser.add_argument('--language', default='zh')
    parser.add_argument('--normalization', choices=('simplified', 'none'), default='simplified')
    try:
        print(json.dumps(transcribe(parser.parse_args()), ensure_ascii=False))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
