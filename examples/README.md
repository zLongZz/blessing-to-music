# 范例与试听

想先体验浏览器版，可以离线打开可视化演示，切换毕业送别《下一站，见》和婚礼祝福《相聚》。演示保留了原句、语义依据和乐段，可以边看声部轨迹边试听。[打开方法与下载入口](../README.md#可视化演示)

下表链接的配置可以直接交给对应入口。运行命令时从项目根目录开始。

| 用途 | 输入与配置 | 结果 |
| --- | --- | --- |
| 《把下一拍留给你》 | 婚礼现场作品，四乐章，3 分 33.575 秒 | [试听定稿（MP3）](audio/save-the-next-beat-for-you.mp3) · [录音出处与署名](../THIRD_PARTY_NOTICES.md#把下一拍留给你) |
| 毕业送别《下一站，见》 | [三条模拟留言](text-to-music/graduation.jsonl) · [毕业配置](text-to-music/research-graduation.json) | 用 `btm.mjs` 复现演示中的 24 秒钢琴与大提琴二重奏 |
| 婚礼祝福 | [15 条模拟短句](blessings.demo.json) · [婚礼配置](text-to-music/research-wedding.json) | 用 `btm.mjs` 生成 60 秒四声部编曲 |
| 《一盏纸灯》 | [三段虚构祝福](blessings.jsonl) · [作品配置](config.json) | 用 `wedding-music.mjs --demo` 复现早期婚礼示例。[听作品](audio/demo.mp3) · [比较两种音色](audio/timbre-comparison.mp3) |

婚礼预实验另有 90 段模拟祝福及对应读解，可用来核对语义函数怎样引用原话。两份材料可以按留言标识对应阅读。[模拟文本](blessing-corpus-v1.jsonl) · [存档读解](blessing-readings-v1.json)

运行两个多场景范例的完整命令见算法说明。录制新作品时可查看实录音源清单。[运行命令](../docs/research-pipeline.md#运行) · [音源清单](../samples/bank.json)

另有十首基于模拟祝福的婚礼预实验曲目，音频、MIDI 和逐首说明可在独立的范例提案中查看。[十首婚礼祝福预实验（PR #1）](https://github.com/zLongZz/blessing-to-music/pull/1)
