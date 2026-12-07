# Third-party software and optional resources

The root MIT license covers the original program, synthetic examples and demonstration score. The single-file distribution contains four JavaScript packages. Run `node wedding-music.mjs --licenses` to read their notices in the downloaded program.

| Included package | Version | Copyright notice and license |
| --- | --- | --- |
| [@tonejs/midi](https://github.com/Tonejs/Midi) | 2.0.28 | [MIT, Yotam Mann](licenses/tonejs-midi.txt) |
| [midi-file](https://github.com/carter-thaxton/midi-file) | 1.2.4 | [MIT, Carter Thaxton](licenses/midi-file.txt) |
| [array-flatten](https://github.com/blakeembrey/array-flatten) | 3.0.0 | [MIT, Blake Embrey](licenses/array-flatten.txt) |
| [wav-encoder](https://github.com/mohayonao/wav-encoder) | 1.3.0 | [MIT, Nao Yonamine](licenses/wav-encoder.txt) |

The default piano and cello arrangement uses recorded instrument samples. Source credits, the original licenses and edits are documented in [samples/SOURCES.md](samples/SOURCES.md) and included in the standalone program. The demo score is composed from fictional messages. Its recorded performance and the comparison clip use the same credited recordings. The procedural preview remains available with `--renderer preview`.

## Optional resources installed by the user

- The SoundFont branch uses the [js-synthesizer](https://github.com/jet2jet/js-synthesizer) wrapper (BSD-3-Clause) and its FluidSynth build (LGPL). These libraries are resolved externally at run time. Each SoundFont has its own license. One compatible instrument bank is [GeneralUser GS by S. Christian Collins](https://www.schristiancollins.com/generaluser.php).
- Speech recognition can use [OpenAI Whisper](https://github.com/openai/whisper) with a local multilingual model and the user's Python environment. The optional MLX checkpoint route also uses [mlx-whisper](https://github.com/ml-explore/mlx-examples/tree/main/whisper). The Python distributions, checkpoint files and media decoders are installed separately. Check the applicable model card and package licenses for the files you choose.
- A configured external semantic reader is subject to the terms of its endpoint. The offline rules, MIDI and default audio renderer require no API key.

The example MIDI, WAV and generated score can be reproduced from the text and configuration under `examples/`.


## 把下一拍留给你

《把下一拍留给你》是以逐音实录采样重新演奏、混音的四乐章婚礼作品。仓库提供整曲 MP3 供试听。原始采样及其许可见各来源。

- 小号与弦乐使用 Versilian Studios 的 VSCO 2 Community Edition（Sam Gossner、Simon Dalzell 录音，Elan Hickler / Soundemote 切样）及 Nicholas Brosowsky 整理的 tonejs-instruments 样本。整曲制作中对采样做了选音、移调、包络、力度及空间处理。[VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) · [tonejs-instruments 来源](https://github.com/nbrosowsky/tonejs-instruments/blob/master/sample-source-info.txt) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 弦乐和班卓使用 Philharmonia Orchestra 的录音。高音萨克斯使用 University of Iowa Electronic Music Studios 的录音，由 Michael Giles 演奏。部分小号音符也使用 Iowa 独奏录音。[Philharmonia Orchestra](https://philharmonia.co.uk/resources/sound-samples/) · [Iowa 乐器录音库](https://theremin.music.uiowa.edu/MIS.html)
- 钢弦吉他使用 FlameStudios 为 FreePats 录制的 Seagull 原声吉他。手风琴使用 Jeff Stauffer 为 FreePats 录制的 Hohner 钮扣手风琴。管风琴使用 Simon Dalzell（Ivy Audio）为 VCSL 录制的 Pipe Organ。[钢弦吉他](https://freepats.zenvoid.org/Guitar/steel-acoustic-guitar.html) · [手风琴](https://github.com/freepats/button-accordion-HN/releases/tag/2024-03-29) · [VCSL](https://github.com/sgossner/VCSL)
- 钢琴、长笛、打击乐及部分混响使用 Apple Logic Pro 和 GarageBand 音源。[Apple 关于内容使用的说明](https://support.apple.com/en-us/101908)
