# BtM · 把祝福写成音乐

BtM（Blessing to Music）把写下或说出的祝福编成器乐曲。项目起于婚礼，希望把亲友说过的话留在音乐里。它也可以为毕业送别等场合创作音乐。

[**试听婚礼定稿**](examples/audio/save-the-next-beat-for-you.mp3) · [体验可视化演示](#可视化演示) · [用自己的祝福生成音乐](#换成自己的祝福)

## 婚礼现场应用

BtM 把亲友写下的祝福或录音转写用作编曲素材，从话语中的回忆、祝愿和情绪变化出发，安排旋律、乐器和段落，做成可在婚礼现场完整播放的器乐作品。

**《把下一拍留给你》** 是为婚礼制作的四乐章定稿，全长 3 分 33.575 秒。四下镲开场，小号与高音萨克斯以摇摆节奏相互回应。管风琴和弦乐接过旋律，带出仪式感，随后转入轻快的民谣舞曲。最后，小号拉开长音，在悠长的余响里收束。四个乐章共享同一段九音主题，各声部用逐音实录的乐器采样重奏。

[**试听或下载完整作品（MP3）**](examples/audio/save-the-next-beat-for-you.mp3) · [婚礼配置](examples/text-to-music/research-wedding.json) · [婚礼版使用说明](docs/wedding-guide.md)

## 可视化演示

1. 进入 [演示文件页面](demo/workbench/index.html)，点击下载原始文件的按钮（Download raw file），保存 `index.html`。
2. 双击下载的文件，在浏览器里离线打开。右上角可以切换毕业送别《下一站，见》和婚礼祝福《相聚》。
3. 点「自动演示」观看五步创作流程，或点播放键试听。音乐轨迹可在声部与波形之间切换，点击时间轴或乐段即可定位。

从终端启动时，在仓库根目录运行 `node demo/workbench/demo.mjs`，然后输入录音文件夹路径，或直接回车使用内置样例。目录扫描在本机完成，展示中的原话、语义分析和试听使用随页提供的模拟留言及预先渲染的音乐。[录音来源与许可](samples/SOURCES.md)

## 先听一段社区交接的祝福

示例中，一位志愿者记得停电那晚有人举着手电，最后说“明年我们一起回来点亮阅览室吧”。下面的命令把这组留言编成 15 秒的钢琴与大提琴二重奏。下载项目并解压，在项目目录用 Node.js 24 运行。[下载源码](https://github.com/zLongZz/blessing-to-music/archive/refs/heads/main.zip) · [读示例原话](examples/text-to-music/station.jsonl)

```sh
npm ci
node btm.mjs --input examples/text-to-music/station.jsonl --config examples/text-to-music/research-community.json --wav --stems --out community-out
```

打开 `community-out/music.wav` 听整曲，打开 `stems/` 听单件乐器。用读谱软件打开 `notation/full.musicxml` 看总谱。想知道哪句话影响了哪一段，可以对照 `analysis.json` 里的引文与 `song-plan.json` 里的乐段。每次运行请换一个新的输出目录。

## 换成自己的祝福

把祝福存成 UTF-8 文本文件，例如 `blessing.txt`，运行下面的命令即可。也可以输入多条 JSON 或 JSONL 留言、校对后的转写，或用 `--recordings` 接入已配置的本地语音识别。[录音与本地转写设置](docs/wedding-guide.md#从语音开始)

```sh
node btm.mjs --input blessing.txt --wav --out my-music
```

- **场景**可以自行填写。留空时，程序只根据原文中明确的场合线索推断。“毕业快乐”表达了祝愿，单凭这句话还不足以判断说话人身在毕业典礼。缺少依据时，结果保留“未指定场景”。
- **时长、配器与曲式**可以分别指定。省略时默认目标为 60 秒，通常由钢琴主奏、大提琴回应，并根据可用的音源和原话的发展安排声部与段落。整批留言都缺少祝福依据时，只输出分析和计划。
- **音色**随项目提供钢琴、大提琴、小提琴和小号的逐音实录。`--wav` 生成混音，`--stems` 导出分轨。也可以用 `--sample-bank` 载入自己的采样清单。[配置示例](examples/text-to-music/research-community.json) · [录音来源与许可](samples/SOURCES.md)

## 项目目录

| 位置 | 从这里可以找到 |
| --- | --- |
| [btm.mjs](btm.mjs) | 多场景命令行入口 |
| [examples/](examples/) | 按场景查找祝福原文、编曲配置和试听音频 |
| [demo/workbench/](demo/workbench/) | 可离线运行的可视化演示及终端入口 |
| [docs/](docs/) | 使用手册与技术文档 |
| [研究与函数设计](research/) | 函数设计、实验方案与参考资料 |
| [samples/](samples/) | 逐音录音、音源清单与采样授权 |
| [wedding-music.mjs](wedding-music.mjs) · [src/](src/) | v1.1 婚礼单文件程序、早期实现和新版复用的基础模块 |
| [scripts/](scripts/) · [test/](test/) · [自动检查](.github/workflows/) | 构建旧版单文件、转写、运行测试与跨平台验证 |
| [CHANGELOG.md](CHANGELOG.md) · [licenses/](licenses/) | 版本变更与随附依赖的许可文本 |

代码及虚构文本采用 MIT 许可。第三方录音和依赖按各自许可使用。[项目许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
