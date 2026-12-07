# BtM · 把祝福写成音乐

BtM（Blessing to Music）把写下或说出的祝福编成器乐曲。项目起于婚礼，希望把亲友说过的话留在音乐里。现在，同一套方法也可以用来表达毕业时的期许、告别时的叮嘱，或社区交接时对下一次相聚的期待。场景可以由使用者命名，作曲从原话里有依据的祝愿、关怀与邀约出发。

[**体验可视化演示**](#可视化演示) · [用自己的祝福生成音乐](#换成自己的祝福) · [范例与试听](examples/)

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

## 三个函数如何协作

| 函数 | 做什么 | 可以核对什么 |
| --- | --- | --- |
| 语义函数 | 读解祝福对象、表达意图、情绪变化和话语顺序，保存支持读解的原句 | 哪些话表达了直接祝愿，哪些话在上下文中起关怀作用，哪些证据不足 |
| 编排函数 | 在时长、音域和场景约束下为候选谱打分，把选中的乐句重新分段、分配给各声部 | 候选如何选中，哪句祝福对应哪一段，总谱、组谱和分谱如何对齐 |
| 音乐函数 | 把重新编排的谱面转成带有力度、时值和奏法的演奏事件，再用所选音源渲染 | 可编辑的 MIDI、各声部的演奏和混音，以及实录采样的使用记录 |

## 项目目录

| 位置 | 从这里可以找到 |
| --- | --- |
| [btm.mjs](btm.mjs) · [research/](research/) | 多场景命令行入口，以及语义、编排、音乐三个函数的实现 |
| [examples/](examples/) | 按场景查找祝福原文、编曲配置和试听音频 |
| [demo/workbench/](demo/workbench/) | 可离线运行的可视化演示及终端入口 |
| [docs/](docs/) | 算法与变量说明、婚礼版使用手册 |
| [samples/](samples/) | 逐音录音、音源清单与采样授权 |
| [wedding-music.mjs](wedding-music.mjs) · [src/](src/) | v1.1 婚礼单文件程序、早期实现和新版复用的基础模块 |
| [scripts/](scripts/) · [test/](test/) · [自动检查](.github/workflows/) | 构建旧版单文件、转写、运行测试与跨平台验证 |
| [CHANGELOG.md](CHANGELOG.md) · [licenses/](licenses/) | 版本变更与随附依赖的许可文本 |

## 婚礼范例与研究用途

《把下一拍留给你》是项目起点的一首婚礼作品。婚礼配置可调用其中的九音主题，针对新的祝福重新编曲。仓库还保留了《一盏纸灯》的试听和 v1.1 单文件程序，方便复现早期婚礼编曲。[婚礼配置](examples/text-to-music/research-wedding.json) · [试听《一盏纸灯》](examples/audio/demo.mp3) · [旧版使用说明](docs/wedding-guide.md)

公开的婚礼祝福范例采用为预实验编写的模拟留言。这让研究者可以先检查两件事：语义函数怎样解析同一句祝福，编排与音乐函数怎样把这次读解变成可听的差异。后续可固定文本、音源和时长，每次只改变场景、创作目的或曲式，比较乐谱和听感。跨场景表达效果与听众感受仍待独立实验评估。[算法、变量与实验说明](docs/research-pipeline.md) · [版本更新记录](CHANGELOG.md)

代码及虚构文本采用 MIT 许可。第三方录音和依赖按各自许可使用。[项目许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
