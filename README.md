# Blessing to Music · 把祝福写成音乐

把亲友的中文留言或录音编成一首可以试听、改谱和重新配器的器乐曲。程序保留每一条被采用的原话，并记录它影响了哪一段、哪件乐器和哪几个音。可以用它为婚礼制作一首纪念曲，也可以用同一份讲话比较不同的编排决定。

*A standalone Node.js program that turns Chinese messages into an instrumental score and traces musical choices back to the speaker’s words.*

## 第一次在自己的电脑上使用

GitHub 提供程序与示例。下载后，在存放录音的电脑上运行即可，默认流程在本机读取录音和生成音乐。文本作曲只需 Node.js 24；从录音开始，还需一次性准备 Python 和语音模型。

1. [下载含最新使用说明的项目 ZIP](https://github.com/zLongZz/blessing-to-music/archive/refs/heads/main.zip)，解压后找到含有 `wedding-music.mjs` 的文件夹。
2. 安装 [Node.js 24](https://nodejs.org/en/download)，打开终端并进入该文件夹。在 Mac 上输入 `cd` 和一个空格，把解压后的文件夹从访达拖进终端，然后按回车。Windows 可在该文件夹中右键选择「在终端中打开」。输入 `node --version` 应显示 `v24.x.x`。
3. 先按下节运行内置演示，打开 `demo-output/music.wav`。手里已有文字时，跳到[使用自己的文字](#使用自己的文字)；拿到宾客录音文件夹时，跳到[从语音开始](#从语音开始)。后面的命令都从含有程序的目录运行。

## 一分钟试听

在仓库打开单文件并选择 **Download raw file**，或直接使用源码包根目录的同名文件。用 Node.js 24 运行。[wedding-music.mjs](wedding-music.mjs)

内置演示自带三段虚构留言、编排配置和预览音色，文本作曲可离线完成，无需 ChatGPT 账号、API 密钥或 npm 安装。

```sh
node wedding-music.mjs --demo --out demo-output --wav
```

也可以直接试听仓库里的 [《一盏纸灯》MP3](examples/demo.mp3)。演示《一盏纸灯》时长 61 秒，采用钢琴和大提琴两个乐器声部，每分钟 96 拍，共六个乐段。第一位发言人说“起初我有点紧张。后来我渐渐放松下来。”留意 **0:12.5 到 0:17.5** 的钢琴。前三个音之间留出较大的间隙，**0:15** 起，后三个音连接得更紧。可以在 `song-plan.json` 的 `arrangement.emotionTurns` 中找到两句原话，再用转折编号定位 `arrangement.cues` 中的声部、时间与音长变化。关闭情绪演奏开关重跑，六个钢琴音的时值会改变，同一乐句的音高和起拍保持一致。第二位发言人回忆自行车铃，第三位邀新人下回再到码头吃早饭，这两条祝福分别为回忆和邀请乐段提供了材料。[三份演示原文](examples/blessings.jsonl) · [演示配置](examples/config.json)

演示的双声道试听文件在 `demo-output/music.wav`，同目录的 `music.mid` 可直接导入编曲软件。

## 项目是怎样把话写进乐谱的

| 模块 | 它做的决定 | 可以检查什么 |
| --- | --- | --- |
| 语义分析 | 从原文中提取叙事、情绪、对话或祝愿等材料。每个候选解释保留宾客编号、逐字引文和它在原文中的位置。 | `analysis.json` 中的 `items` 列出原文、解释、引文和选材理由。 |
| 编排 | 按场景和创作目的选主歌、副歌及代表素材。同一位说话人先后明确表达不同情绪时，可将转折安排进某个乐段，再指定适合的演奏变化。 | `song-plan.json` 中的 `materialDecisions` 位于 `arrangement` 下，可查看每条发言的用途。同级的 `emotionTurns` 与 `cues` 通过编号相连。 |
| 音乐生成 | 将乐段、音高、节奏、和声和轨道编译成可编辑曲谱与 MIDI，按需渲染 WAV。相同的“回应”可以表现为另一声部接过乐句，“缓和”可以表现为音符逐渐连起来。 | `score.json` 中有结构化曲谱。`music.mid` 可导入编曲软件，换用真实采样或交给乐手改编。 |

语音识别位于这三个模块之前。听写稿和手工校正后的文字都能进入同一条作曲流程。两个人或一群人合说一条祝福时，可以保留同一个发言编号并用换行区分话轮。团体留言按一条素材计数。

仓库也提供了 [90 段虚构祝福](examples/blessing-corpus-v1.jsonl) 及其逐条读解。婚礼场景下，原文指纹完全匹配时会同时采用这份读解。对新写的祝福，默认离线读解覆盖有限的中文显式表达，例如“我还记得”“谢谢”“下回一起”和一部分前后有序的情绪自述。玩笑、反话和需要共同经历才能懂的暗示可能被漏掉。无法定位依据的发言会保留在分析或取舍记录里。若整批都没有可编谱素材，输出目录只有分析与编排记录。已有少量素材也可能反复形成副歌。听者未必能单凭音乐猜出原句，可结合乐段对照欣赏。

## 使用自己的文字

将每段发言写成一行 UTF-8 JSON，保存为 `guests.jsonl`。编号便于后续找回原话。也可以用 JSON 数组，一份纯文本 `.txt` 则作为一整段发言。

```json
{"id":"G01","text":"起初我有点紧张。后来我渐渐放松下来。祝你们新婚快乐！"}
{"id":"G02","text":"我们还记得那把一碰就响的自行车铃。"}
```

```sh
node wedding-music.mjs --input guests.jsonl --out my-song --wav
```

需要调整时长或突出某类材料时，在配置文件中同时给出 `scene` 和 `purpose`。以下命令重跑仓库示例。每次为 `--out` 指定一个新目录。

```sh
node wedding-music.mjs --input examples/blessings.jsonl --config examples/config.json --out paper-lantern --wav
```

| 想做的调整 | 配置或参数 |
| --- | --- |
| 改时长和分组 | 在 `arrangement` 中设置 `targetSeconds`、`maxGroups`。若同时固定 `bpm`，引擎会保留完整乐句，实际时长见 `song-plan.json` 中的 `timing`。 |
| 对比同一转折的不同演奏 | 在 `arrangement.performance.gesture` 中选 `articulation`（音符连断）、`dynamics`（起音力度）或 `entry`（回应声部进入）。默认 `auto`。若位置或声部受限，`cues` 记录处理结果及原因。 |
| 固定选材，只改配乐 | 复用上一轮的 `analysis.json`，以 `--analysis my-song/analysis.json --config examples/config.json` 代替 `--input`。已有本程序格式的可编辑曲谱还能通过 `--score` 输入。 |
| 抽取部分留言 | `selection` 设为 `{"mode":"random","count":10,"seed":"wedding-01"}` 可固定抽取十条。无放回抽样以发言为单位，输入至少要有十条可选发言。 |

## 换用采样音色

默认 WAV 使用内置合成音色，便于检查音高、节奏、力度和声部进入。若要用自己的 General MIDI 兼容 SoundFont，请在当前工作目录安装可选渲染器，再用 `--soundfont` 指定持有使用权的 SF2 文件。也可把 `music.mid` 导入编曲软件，逐轨替换音源。

```sh
npm install --no-save js-synthesizer@1.13.0
node wedding-music.mjs --demo --wav --soundfont ./my-bank.sf2 --out sampled-demo
```

## 从语音开始

### 1. 首次安装录音转写工具

先安装 Python 3.11。在项目目录执行下方对应平台的命令，创建独立的 Python 环境，安装 Whisper，再联网下载多语种 Base 模型。看到 `models/base.pt` 后，以后换录音时可直接从第 2 步开始。PCM WAV 可直接读取；处理手机常见的 M4A、MP3 时，建议安装 FFmpeg，并用 `ffmpeg -version` 确认终端能找到它。已安装 Homebrew 的 Mac 可运行 `brew install ffmpeg`。[Python 下载](https://www.python.org/downloads/) · [Whisper 项目](https://github.com/openai/whisper) · [FFmpeg](https://ffmpeg.org/download.html)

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

### 2. 填入宾客录音文件夹的路径

一个文件按一条留言处理。夫妻合说同一条祝福可以放在一起；整场连续录音若要按宾客分别编排，请先按发言切分。程序会扫描指定文件夹及其子目录。

在 **macOS 终端**中，把第一行引号内的示例替换为实际路径。在访达选中文件夹后按 `⌥⌘C` 可复制完整路径。

```sh
AUDIO_DIR="/Volumes/WEDDING/宾客祝福录音"
node wedding-music.mjs --recordings "$AUDIO_DIR" --asr-provider openai-whisper --asr-model models/base.pt --asr-python .venv/bin/python --language zh --transcribe-only --out first-transcript
```

在 **Windows PowerShell** 中，把第一行的路径替换为实际盘符和文件夹名称。

```powershell
$AudioDir = "D:\婚礼\宾客祝福录音"
node wedding-music.mjs --recordings "$AudioDir" --asr-provider openai-whisper --asr-model models/base.pt --asr-python .\.venv\Scripts\python.exe --language zh --transcribe-only --out first-transcript
```

`--out` 指定即将创建的新目录。录音和结果分开放，例如录音在移动硬盘，`first-transcript` 建在项目目录。再次运行时可改用 `first-transcript-02` 等新名称。

若要指定稳定的宾客编号，可把 `--recordings` 后的输入改为 `recordings.json`。清单里的相对路径以清单所在目录为起点。

```json
{"recordings":[{"id":"G01","path":"audio/guest-01.wav"},{"id":"G02","path":"audio/guest-02.m4a"}]}
```

### 3. 校对文字并生成音乐

1. 打开 `first-transcript/transcripts.txt` 通读。对照原录音，优先听清人名、称谓、否定词及情绪变化处。分段时间可用于回听。标准 Whisper 后端记录模型分句，旧本地后端记录送入模型的音频窗口。
2. 在 `first-transcript/transcripts.json` 修改相应编号的 `texts[].text`。原始机器文字仍在 `texts[].asr.text` 中。
3. 运行下面的命令，以校过的文字作曲。

```sh
node wedding-music.mjs --input first-transcript/transcripts.json --out reviewed-song --wav
```

生成后打开 `reviewed-song/music.wav` 试听。`music.mid` 可导入编曲软件，`song-plan.json` 可按乐段找回被采用的宾客原句和演奏处理，`analysis.json` 可核对每条发言的读解。若没有生成 WAV，先查看 `song-plan.json` 的选材记录；整批都缺少可编谱的语义材料时，程序只输出分析和编排记录。

若只需快速试听机器稿，可以在转写命令中移除 `--transcribe-only` 并加上 `--wav`。有录音未产出文字时，程序会保留已完成的转写及错误记录。项目会把原话写进转写文件和语义分析文件，公开分享示例前，请取得发言人的许可。

## 接入自己的语义读解器

需要覆盖更多隐含叙事时，传入 `--reader ./my-reader.mjs`。模块导出异步 `interpretText({stage, instructions, transcript})`。在 `extract` 阶段按所给结构返回带原文引文的候选材料，`verify` 阶段逐项核对证据，`arrange` 阶段从已有候选中选择乐段主题。可以另导出 `verifyText` 专做核对。程序会检查引文能否定位、候选编号是否有效，并保留存疑项。

也可以用 `--reader builtin-http` 接入支持 JSON 响应的 Chat Completions 服务。把 `TEXT_MUSIC_CHAT_URL` 设置为完整接口地址，`TEXT_MUSIC_MODEL` 设置为相应模型名。服务要求认证时，再设置 `TEXT_MUSIC_CHAT_TOKEN`。程序会把原句和候选材料发往该地址。默认离线路径全部在本机运行。

```sh
node wedding-music.mjs --input guests.jsonl --reader builtin-http --out model-reading --wav
```

## 在另一个 JavaScript 项目调用

复制 `wedding-music.mjs` 到你的项目。下面的代码从现成文字出发，得到引文、乐段计划和可编辑 MIDI。把音频转写、渲染等异步操作也放在回调内完成，回调结束后程序会清理临时运行文件。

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

## 从源码构建

在仓库根目录运行构建命令可生成同名 `wedding-music.mjs`。单文件已经随仓库提供，只有修改实现后才需要重新打包。在开发环境中，`npm test` 运行源码测试，`npm run verify` 验证生成的单文件。

```sh
npm ci
node scripts/build-standalone.mjs
```

## 许可

原创代码和虚构示例使用 MIT 许可。内嵌依赖的许可声明列在第三方声明中。自选音色库、采样渲染器与预训练语音模型各按其自身的许可使用。[MIT 许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
