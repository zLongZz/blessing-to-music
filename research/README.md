# 多场景 BtM 源码

命令行从仓库根目录的 `btm.mjs` 进入。要在其他程序中调用整套流程，可从 `text-to-music.mjs` 导入 `composeFromTexts`，也可用 `composeFromAnalysis` 复用已有读解。[命令行实现](text-to-music-cli.mjs) · [组合调用入口](text-to-music.mjs)

| 模块 | 主要接口 | 职责 |
| --- | --- | --- |
| [语义函数](contextual-semantics.mjs) | `analyzeTexts`、`retargetAnalysis` | 从祝福原文提取证据，记录祝愿、关怀和场景线索，改变创作目的时重排已有材料 |
| [编排函数](arrangement.mjs) | `arrangeMusic` | 接收语义分析和创作约束；多场景路径在候选谱中匹配乐句，安排段落和声部。[多场景编排实现](research-arrangement.mjs) |
| [音乐函数](music-function-v2.mjs) | `composeMusicV2`、`renderMusicV2` | 把编排后的曲谱编译成演奏事件，再按选定音源渲染 |

要追踪谱面和声音的对应关系，可从制谱模块查看总谱、组谱和分谱，再从实录渲染模块查看每个音怎样配到录音。文本选择、证据定位和录音转写复用仓库的基础模块。[制谱](research-score.mjs) · [实录渲染](recorded-render.mjs) · [基础模块](../src/) · [算法与变量](../docs/research-pipeline.md)
