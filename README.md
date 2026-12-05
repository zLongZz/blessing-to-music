# Blessing to Music · 把祝福写成音乐

把亲友在婚礼上说的话编成一首器乐曲。你可以从几段录音开始，也可以直接用写好的祝福。做好后，打开 WAV 就能听。想换乐器或改几个音，可以用编曲软件打开 MIDI。

可以先听听《一盏纸灯》。这首一分钟的小样用钢琴和大提琴的实录音色演奏，取材于三段虚构的祝福，其中一位说：“起初我有点紧张。后来我渐渐放松下来。”留意 **0:12.5 到 0:17.5** 的钢琴，同一句里，前几个音之间留着空隙，后几个音慢慢连了起来。[试听《一盏纸灯》](examples/demo.mp3) · [同一乐句，先听旧合成音色，再听实录](examples/timbre-comparison.mp3) · [读三段原话](examples/blessings.jsonl)

[十首婚礼祝福预实验](examples/wedding-study/README.md) 收录十首完整器乐曲、MIDI，以及每首第一段副歌所用的模拟祝福原话。

## 第一次在自己的电脑上使用

1. [下载项目 ZIP](https://github.com/zLongZz/blessing-to-music/archive/refs/heads/main.zip) 并解压，找到放着 `wedding-music.mjs` 的文件夹。
2. 安装 [Node.js](https://nodejs.org/en/download)。需要 24 或更高版本，装好后用 `node --version` 查看。
3. 在项目文件夹里打开终端。Mac 上可以先打开「终端」，输入 `cd` 和一个空格，把文件夹拖进去，再按回车。Windows 上可以在文件夹空白处右键，选「在终端中打开」。

后面的命令都在这个文件夹里运行。手里有宾客录音，可以直接看[从语音开始](#从语音开始)。已经有文字，可以跳到[使用自己的文字](#使用自己的文字)。这两种用法都在自己的电脑上完成，无需 ChatGPT 账号。

## 一分钟试听

运行下面这行命令，就能在自己的电脑上生成《一盏纸灯》。示例、钢琴和大提琴等乐器的录音都装在 `wedding-music.mjs` 里，装好 Node.js 后可以离线运行。

```sh
node wedding-music.mjs --demo --out demo-output --wav
```

打开 `demo-output/music.wav` 试听。同一文件夹里的 `music.mid` 可以用来改谱。每次重跑，请给 `--out` 换个还没用过的文件夹名，例如 `demo-output-02`。

## 从语音开始

### 1. 装好听写工具（只需一次）

安装 Python 3.11，再按自己的系统运行下面三行命令。它们会安装听写工具 Whisper，并把支持中文的语音模型下载到 `models/base.pt`。以后处理新录音，直接从第 2 步开始。[下载 Python](https://www.python.org/downloads/) · [Whisper 项目](https://github.com/openai/whisper)

**macOS 终端**

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install openai-whisper==20250625 scipy
.venv/bin/python -c "import whisper; whisper.load_model('base', device='cpu', download_root='models')"
```

**Windows PowerShell**

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install openai-whisper==20250625 scipy
.\.venv\Scripts\python.exe -c "import whisper; whisper.load_model('base', device='cpu', download_root='models')"
```

手机录下的 M4A 或 MP3，建议再装 FFmpeg。装好后输入 `ffmpeg -version` 应能看到版本号。Mac 如果已经装了 Homebrew，可以直接运行 `brew install ffmpeg`。普通的 PCM WAV 录音可直接读取。[下载 FFmpeg](https://ffmpeg.org/download.html)

### 2. 填入录音文件夹，生成听写稿

把下面第一行引号里的路径换成你的录音文件夹，再运行两行命令。子文件夹里的录音也会一起读进来。一个文件算一条留言，夫妻合说的祝福可以放在一起。如果手里只有一份整场录音，先按宾客发言切开，就能分别编排。

**macOS 终端** · 在访达中选中文件夹，按 `⌥⌘C` 可复制完整路径。

```sh
AUDIO_DIR="/Volumes/WEDDING/宾客祝福录音"
node wedding-music.mjs --recordings "$AUDIO_DIR" --asr-provider openai-whisper --asr-model models/base.pt --asr-python .venv/bin/python --language zh --transcribe-only --out first-transcript
```

**Windows PowerShell**

```powershell
$AudioDir = "D:\婚礼\宾客祝福录音"
node wedding-music.mjs --recordings "$AudioDir" --asr-provider openai-whisper --asr-model models/base.pt --asr-python .\.venv\Scripts\python.exe --language zh --transcribe-only --out first-transcript
```

听写稿会放在项目里的 `first-transcript` 文件夹。请把这个结果文件夹放在录音文件夹之外。

### 3. 校对原话，再作曲

先打开 `first-transcript/transcripts.txt` 通读。人名、称呼，还有“紧张”前面有没有一个“不”字，都值得对着录音再听一次。

要改字，打开 **`first-transcript/transcripts.json`**，找到对应的宾客编号，改这一条最外层的 `text`，然后保存。`asr` 里面的 `text` 留着和原始听写稿对照。遇到没听写出来的录音，也可以在最外层的 `text` 补上原话。保存后，用下面这行命令作曲。

```sh
node wedding-music.mjs --input first-transcript/transcripts.json --out reviewed-song --wav
```

成曲在 **`reviewed-song/music.wav`**。如果只是想先听个大概，可以在第 2 步的命令里把 `--transcribe-only` 换成 `--wav`，直接用听写稿作曲。

## 使用自己的文字

只有一段祝福时，把原话存为 UTF-8 纯文本文件 `祝福.txt`，放进项目文件夹，再运行下面这行命令。

```sh
node wedding-music.mjs --input 祝福.txt --out my-song --wav
```

一个 `.txt` 即使分了行，也算同一条留言。有好几位宾客时，建议用 `guests.jsonl`，每行一条，各给一个编号。已有 JSON 数组也可以直接用。

```jsonl
{"id":"G01","text":"起初我有点紧张。后来我渐渐放松下来。祝你们新婚快乐！"}
{"id":"G02","text":"我们还记得那把一碰就响的自行车铃。"}
```

```sh
node wedding-music.mjs --input guests.jsonl --out guest-song --wav
```

## 原话怎么变成音乐

语义分析先从留言里找回忆、祝愿和情绪变化。编排层挑出适合主歌或副歌的原话，音乐生成模块再写出各件乐器要演奏的音符。一句“下回一起到码头吃早饭吧”可以成为一个乐段的主题。如果同一个人先说紧张，后来又说放松，编排时也会考虑这个转折，让钢琴弹得更连贯、改变力度，或让另一件乐器在那一刻加入。

想知道某句原话用在了哪里，可以打开结果文件夹对照。

| 想看什么 | 打开哪个文件 |
| --- | --- |
| 哪一段用了谁的话，哪里换了奏法或加入乐器 | `song-plan.json`。在 `sections` 里按乐段找原话。想细看情绪转折，可用 `arrangement.emotionTurns` 中的编号，在 `arrangement.cues` 找到对应的时间和乐器。 |
| 某条祝福为什么被选中或略过 | `analysis.json`。在 `items` 找宾客编号，看原话和选材理由。 |
| 每件乐器具体弹哪些音 | `score.json` 是可编辑的曲谱。`music.mid` 可以导入编曲软件，逐轨听和改。 |

项目附有 90 段虚构的婚礼祝福，每一段都配了解读。[读祝福](examples/blessing-corpus-v1.jsonl) · [看解读](examples/blessing-readings-v1.json)

换成你自己的留言，程序能认出“我还记得”“谢谢”“下回一起”这样的说法。只有老朋友才懂的玩笑，程序有时会错过。如果运行结束却没有生成曲子，先看 `song-plan.json` 里的 `arrangement.materialDecisions`。当整批留言都没选出适合谱曲的句子时，那里会写下原因。

分享作品时也留意一下听写稿和分析文件，里面有宾客的原话。想把它们一起公开，可以先问问发言的人。

## 调整时长、选材和音色

可以从《一盏纸灯》的[配置文件](examples/config.json)改起。里面的 `scene` 填场景（如“婚礼”），`purpose` 填用途（如“祝福”）。保存后，用下面这行命令重新编曲。

```sh
node wedding-music.mjs --input examples/blessings.jsonl --config examples/config.json --out paper-lantern --wav
```

| 想改什么 | 怎么改 |
| --- | --- |
| 曲子多长、分几组素材 | 在 `arrangement` 里改 `targetSeconds`（目标秒数）和 `maxGroups`（最多分几组）。乐句会尽量写完整，实际时长见 `song-plan.json` 的 `timing`。 |
| 情绪转折处怎么演奏 | `arrangement.performance.gesture` 默认是 `auto`。可改为 `articulation`（连奏或断奏）、`dynamics`（力度）或 `entry`（让另一个声部加入）。 |
| 从留言里固定抽十条 | 把 `selection` 设为 `{"mode":"random","count":10,"seed":"wedding-01"}`。准备至少十条留言，同一份输入和同一个 `seed` 会抽到相同的十条。 |
| 保留上次的选材，重新编曲 | 把命令里的 `--input examples/blessings.jsonl` 换成 `--analysis my-song/analysis.json`，再指定一个新的输出文件夹。也可以加 `--score`，用本程序导出的 `score.json` 作底稿。 |
| 自己给录音编号 | 把录音命令里 `--recordings` 后的文件夹换成清单 `recordings.json`。例如 `{"recordings":[{"id":"G01","path":"audio/guest-01.wav"}]}`，这里的路径从清单所在的文件夹算起。 |

### 换用采样音色

程序自带钢琴、大提琴、小提琴和小号四件乐器，共 100 段逐音录音。默认的婚礼编曲用钢琴和大提琴。钢琴按触键力度选音，弦乐按音长挑长弓或短弓。有多次录音的短音会轮换演奏，最后把各件乐器放进同一个房间的混响里。曲谱上的起拍、音高和情绪转折都保留下来。成品 WAV 是 48 kHz、24 位立体声。打开结果里的 `render.json`，可以看到每个声部实际用了哪些录音。[乐器与录音来源](samples/SOURCES.md)

照常加 `--wav` 就能用这套音色。自己换配器时，如果内置录音缺少某件乐器，程序会提示并用合成音色预览整首。想确保成品里的每个声部都用实录，运行下面这条命令；缺哪件乐器，终端会告诉你。

```sh
node wedding-music.mjs --input guests.jsonl --wav --renderer recorded --out recorded-song
```

手里有自己的逐音录音，可以照 [bank.json](samples/bank.json) 填乐器、原音高、力度和文件名，加上 `--sample-bank 路径/bank.json`。清单按整首曲子的配器准备，音频用单声道或立体声的 16 位 PCM WAV。想听旧版的合成音色，加 `--renderer preview`。

有整套 SF2 音色库时，也可以用它演奏更多乐器。在项目文件夹里运行下面两行，把 `./my-bank.sf2` 换成自己的 General MIDI 音色库路径。

```sh
npm install --no-save js-synthesizer@1.13.0
node wedding-music.mjs --demo --wav --soundfont ./my-bank.sf2 --out sampled-demo
```

## 给开发者

### 接入自己的文字分析工具

用 `--reader ./my-reader.mjs` 加载模块。模块导出异步函数 `interpretText({stage, instructions, transcript})`，按 `instructions` 指定的格式返回结果。`stage` 有三个值。`extract` 找出适合谱曲的句子并附上原文，`verify` 核对引文，`arrange` 挑选乐段主题。也可以单独导出 `verifyText` 负责核对。

要使用支持 JSON 回复的 Chat Completions 服务，设置 `TEXT_MUSIC_CHAT_URL`（完整接口地址）和 `TEXT_MUSIC_MODEL`（模型名）。服务需要密钥时，再设置 `TEXT_MUSIC_CHAT_TOKEN`。运行下面这条命令时，宾客的原话和选出的句子会发到你填写的地址。

```sh
node wedding-music.mjs --input guests.jsonl --reader builtin-http --out model-reading --wav
```

### 在另一个 JavaScript 项目调用

把 `wedding-music.mjs` 复制到你的项目。下面的例子用一段祝福写出 MIDI。若还要转写录音或生成 WAV，也请在回调中等它们完成，回调结束时程序会清理临时文件。

```js
import { writeFile } from 'node:fs/promises';
import { withMusicEngine } from './wedding-music.mjs';

await withMusicEngine(async ({ composeFromTexts, encodeMidiV2 }) => {
  const guests = [{ id: 'G01', text: '起初我有点紧张。后来我渐渐放松下来。祝你们新婚快乐！' }];
  const { analysis, plan, piece } = await composeFromTexts(guests, {
    scene: '婚礼', purpose: '祝福', arrangement: { targetSeconds: 61 }
  });
  console.log(analysis.items[0].id, plan.sections.length);
  if (piece) await writeFile('my-song.mid', encodeMidiV2(piece.midi));
});
```

### 从源码构建

如果改了源码，在仓库根目录运行以下命令，重新生成 `wedding-music.mjs`。`npm test` 运行源码测试，`npm run verify` 检查打包后的程序。

```sh
npm ci
node scripts/build-standalone.mjs
```

## 许可

原创代码和虚构示例采用 MIT 许可。随程序分发的乐器录音按各自的许可使用，出处和署名见[录音来源](samples/SOURCES.md)。内嵌依赖的许可见第三方声明。另行使用的音色库、采样渲染器和语音模型，各自按原许可使用。[MIT 许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
