# BtM · 把祝福写成音乐

BtM（Blessing to Music）把写下或说出的祝福编成器乐曲。

[**试听婚礼定稿**](examples/audio/save-the-next-beat-for-you.mp3) · [体验可视化演示](#可视化演示) · [用自己的祝福生成音乐](#换成自己的祝福)

<a name="婚礼现场应用"></a>

## 从一场婚礼开始

BtM 最初是为一场婚礼做的。筹备婚礼时，我们想把亲友送来的祝福写进一首曲子，在婚礼那天和大家一起听。以后再听到它，也能想起那一天。

为这场婚礼，我们写了 **《把下一拍留给你》**。同一段旋律贯穿四个乐章，从小号和萨克斯轻快地搭话，到乐器们热闹地合奏，最后在小号的长音里慢慢收住。

做完这首曲子，我们把 BtM 拓展到了婚礼之外。毕业时想对朋友说的话，临别前的一句叮嘱，也都可以成为一首新曲子的起点。

[**听听我们为那天写的《把下一拍留给你》**](examples/audio/save-the-next-beat-for-you.mp3)（完整版 MP3，约 3 分 34 秒）

## 可视化演示

1. 进入 [演示文件页面](demo/workbench/index.html)，点击下载原始文件的按钮（Download raw file），保存 `index.html`。
2. 双击下载的文件，在浏览器里离线打开。右上角可以切换毕业送别《下一站，见》和婚礼祝福《相聚》。
3. 点「自动演示」观看五步创作流程，或点播放键试听。音乐轨迹可在声部与波形之间切换，点击时间轴或乐段即可定位。

从终端启动时，在仓库根目录运行 `node demo/workbench/demo.mjs`，然后输入录音文件夹路径，或直接回车使用内置样例。目录扫描在本机完成，展示中的原话、语义分析和试听使用随页提供的模拟留言及预先渲染的音乐。[录音来源与许可](samples/SOURCES.md)

## 复现毕业送别《下一站，见》

三条模拟留言从毕业照那天说起，写到宿舍深夜留着的一盏灯，也祝同学们去到自己喜欢的地方。下面的命令用演示中的同一组留言和配置，生成一首 24 秒的钢琴与大提琴二重奏。演示使用当前算法按标准奏法预先渲染的单声道试听，命令行导出立体声。下载项目并解压，在项目目录用 Node.js 24 运行。[下载源码](https://github.com/zLongZz/blessing-to-music/archive/refs/heads/main.zip) · [读示例原话](examples/text-to-music/graduation.jsonl)

```sh
npm ci
node btm.mjs --input examples/text-to-music/graduation.jsonl --config examples/text-to-music/research-graduation.json --wav --stems --out graduation-out
```

打开 `graduation-out/music.wav` 听整曲，进入同一目录下的 `stems/` 听单件乐器，或用读谱软件打开 `notation/full.musicxml` 看总谱。对照 `analysis.json` 里的引文和 `song-plan.json` 里的乐段，就能看到哪句话用在了哪里。再次运行时请指定新的输出目录。

要重放这次编曲，请保留输出目录里的分析和配置，用同一套音源运行以下命令。

```sh
node btm.mjs --analysis graduation-out/analysis.json --config graduation-out/arrangement-config.json --wav --out replay-out
```

## 换成自己的祝福

把祝福存成 UTF-8 文本文件，例如 `blessing.txt`，运行下面的命令即可。也可以输入多条 JSON 或 JSONL 留言、校对后的转写，或用 `--recordings` 接入已配置的本地语音识别。[录音与本地转写设置](docs/wedding-guide.md#从语音开始)

```sh
node btm.mjs --input blessing.txt --wav --out my-music
```

- **场景**可以自行填写。留空时，程序只根据原文中明确的场合线索推断。“毕业快乐”表达了祝愿，单凭这句话还不足以判断说话人身在毕业典礼。缺少依据时，结果保留“未指定场景”。
- **时长、配器与曲式**可以分别指定。省略时默认目标为 60 秒，通常由钢琴主奏、大提琴回应，并根据可用的音源和原话的发展安排声部与段落。整批留言都缺少祝福依据时，只输出分析和计划。
- **音色**随项目提供钢琴、大提琴、小提琴和小号的逐音实录。`--wav` 生成混音，`--stems` 导出分轨。也可以用 `--sample-bank` 载入自己的采样清单。[配置示例](examples/text-to-music/research-graduation.json) · [录音来源与许可](samples/SOURCES.md)

## 让某句祝福留在曲子里

从上面的[毕业配置](examples/text-to-music/research-graduation.json)开始，在 `arrangement.research` 中加入 `"requiredSourceIds": ["G01"]`，就能要求保留第一条留言的入谱片段。若时长不够或留言缺少依据，程序会在 `song-plan.json` 中给出原因。想听听大提琴怎样延长祝愿的尾音、在邀约后留出空隙，还可以加入 `"expression": "expressive"`。默认采用标准奏法。

[查看 2.3.0-rc.2 的编排选项与重放说明](docs/research-pipeline.md#留言选择与局部奏法)

## 项目目录

| 位置 | 从这里可以找到 |
| --- | --- |
| [btm.mjs](btm.mjs) | 多场景命令行入口 |
| [examples/](examples/) | 按场景查找祝福原文、编曲配置和试听音频 |
| [demo/workbench/](demo/workbench/) | 可离线运行的可视化演示及终端入口 |
| [docs/](docs/) | 录音转写、算法说明和兼容手册 |
| [研究与函数设计](research/) | 函数设计、实验方案与参考资料 |
| [samples/](samples/) | 逐音录音、音源清单与采样授权 |
| [src/](src/) · [scripts/](scripts/) · [test/](test/) | 共用的底层模块、构建脚本与测试 |
| [CHANGELOG.md](CHANGELOG.md) · [licenses/](licenses/) | 版本变更与随附依赖的许可文本 |

代码及虚构文本采用 MIT 许可。第三方录音和依赖按各自许可使用。[项目许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
