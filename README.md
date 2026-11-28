# Blessing to Music · 把祝福写成音乐

把亲友的中文留言或录音编成一首可以试听、改谱和重新配器的器乐曲。程序保留每一条被采用的原话，并记录它影响了哪一段、哪件乐器和哪几个音。可以用它为婚礼制作一首纪念曲，也可以用同一份讲话比较不同的编排决定。

*A standalone Node.js program that turns Chinese messages into an instrumental score and traces musical choices back to the speaker’s words.*

## 一分钟试听

在仓库打开单文件并选择 **Download raw file**，或直接使用源码包根目录的同名文件。用 Node.js 24 运行。[wedding-music.mjs](wedding-music.mjs)

内置演示自带三段虚构留言、编排配置和预览音色，文本作曲可离线完成，无需 ChatGPT 账号、API 密钥或 npm 安装。

```sh
node wedding-music.mjs --demo --out demo-output --wav
```

也可以直接试听仓库里的 [《一盏纸灯》MP3](examples/demo.mp3)。演示《一盏纸灯》时长 61 秒，采用钢琴和大提琴两个乐器声部，每分钟 96 拍，共六个乐段。第一位发言人说“起初我有点紧张。后来我渐渐放松下来。”留意 **0:12.5 到 0:17.5** 的钢琴。前三个音之间留出较大的间隙，**0:15** 起，后三个音连接得更紧。可以在 `song-plan.json` 的 `arrangement.emotionTurns` 中找到两句原话，再用转折编号定位 `arrangement.cues` 中的声部、时间与音长变化。关闭情绪演奏开关重跑，六个钢琴音的时值会改变，同一乐句的音高和起拍保持一致。第二位发言人回忆自行车铃，第三位邀新人下回再到码头吃早饭，这两条祝福分别为回忆和邀请乐段提供了材料。[三份演示原文](examples/blessings.jsonl) · [演示配置](examples/config.json)

运行目录中的 `music.wav` 为未压缩的双声道试听，`music.mid` 可直接导入编曲软件。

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

在需要处理录音的电脑上准备 Python 3.11。以下命令安装可选的 OpenAI Whisper 推理包，并在联网时预先下载多语种 Base 模型。运行识别时使用本地模型文件，也可以把预先准备的文件带到离线机器。PCM WAV 可直接读取。对于 M4A、MP3 等压缩录音，建议同时安装 FFmpeg，并确保 `ffmpeg` 位于 PATH。[Whisper 项目](https://github.com/openai/whisper) · [FFmpeg](https://ffmpeg.org/)

```sh
python -m pip install openai-whisper==20250625 scipy
python -c "import whisper; whisper.load_model('base', device='cpu', download_root='models')"
```

把录音按发言分为文件，以 `recordings.json` 指定编号和路径。路径相对于清单所在目录。已有单个音频文件或整理好的录音目录时，`--recordings` 也可直接指向它。

```json
{"recordings":[{"id":"G01","path":"audio/guest-01.wav"},{"id":"G02","path":"audio/guest-02.m4a"}]}
```

```sh
node wedding-music.mjs --recordings recordings.json --asr-provider openai-whisper --asr-model models/base.pt --asr-python python --language zh --transcribe-only --out first-transcript
```

1. 打开 `first-transcript/transcripts.txt` 通读。对照原录音，优先听清人名、称谓、否定词及情绪变化处。分段时间可用于回听。标准 Whisper 后端记录模型分句，旧本地后端记录送入模型的音频窗口。
2. 在 `first-transcript/transcripts.json` 修改相应编号的 `texts[].text`。原始机器文字仍在 `texts[].asr.text` 中。
3. 运行下面的命令，以校过的文字作曲。

```sh
node wedding-music.mjs --input first-transcript/transcripts.json --out reviewed-song --wav
```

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
