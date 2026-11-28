# 录音出处

这套小音库有四件乐器。原始演奏由下列录音者完成。程序根据曲谱挑选录音、移调并决定何时收音。

| 乐器 | 演奏与录音 | 本项目收录的声音 |
| --- | --- | --- |
| 三角钢琴 | Alexander Holm 的 **Salamander Grand Piano V3**，Yamaha C5 三角钢琴。原库采用 [CC BY 3.0](CC-BY-3.0.txt)。[FreePats 原始发行页](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html) | 八个键位，每键收录第 7 和第 13 两个触键力度的实录。每个力度只有一次触键。 |
| 大提琴，长弓 | **flcellogrl** 独奏并录制的《real cello notes》。[Freesound 原始录音集](https://freesound.org/people/flcellogrl/packs/12408/) 当前使用 [CC BY 4.0](CC-BY-4.0.txt)。使用了 **Nicholas Brosowsky** 的 [Tonejs-Instruments 整理版](https://github.com/nbrosowsky/tonejs-instruments/tree/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5)，其中样本标注为 [CC BY 3.0](CC-BY-3.0.txt)。 | 六个音高，保留一个力度、一次持续运弓。 |
| 大提琴，短弓 | **Versilian Studios · VS Chamber Orchestra 2 Community Edition** 大提琴组。[原始录音库](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) · [CC0 1.0](CC0-1.0.txt) | 六个音高，每个音高有两个力度，各有两次独立短弓。 |
| 小提琴 | **VSCO 2 CE** 小提琴组，同上。 | 五个音高，两个力度。长音用带颤音的运弓，跳弓每个力度有两次演奏。 |
| 小号 | **VSCO 2 CE** 小号，同上。 | 四个音高，两个力度。长吹与短吐分开选，短吐每个力度有两次演奏。 |

VSCO 2 CE 由 **Sam Gossner** 与 **Simon Dalzell** 录音，**Elan Hickler / Soundemote** 切分采样。钢琴、小提琴、小号使用了 [music2-gen 的整理版](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/THIRD_PARTY_NOTICES.md)，该项目已将原录音裁短并重采样。

为便于单文件分发，本项目把选用的录音转为 24 kHz、16 位单声道，裁去开头静音，调整电平并淡出音尾。弓弦与小号长音在稳定发音处做了短交叉淡化，可在两个标记之间循环。钢琴保留有限的自然衰减。成曲的立体声声像和房间反射由渲染器添加。上表及下列文件对应关系为随包署名，分发改编的录音时请保留相应作者、来源和许可。

## 每个文件来自哪一次录音

文件名依次是乐器、MIDI 实音、长短奏法、力度位置和演奏次数。`bank.json` 记录每个文件的键位及循环位置。下列链接固定到取得录音时的版本。

| 本项目 WAV | 使用的源文件 |
| --- | --- |
| `cello/cello-36-short-57-1.wav` | [spic_C1_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_C1_v1_RR1.wav) |
| `cello/cello-36-short-57-2.wav` | [spic_C1_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_C1_v1_RR2.wav) |
| `cello/cello-36-short-103-1.wav` | [spic_C1_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_C1_v2_RR1.wav) |
| `cello/cello-36-short-103-2.wav` | [spic_C1_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_C1_v2_RR2.wav) |
| `cello/cello-36-sustain-80-1.wav` | [C2.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/C2.mp3) |
| `cello/cello-43-short-57-1.wav` | [spic_G1_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_G1_v1_RR1.wav) |
| `cello/cello-43-short-57-2.wav` | [spic_G1_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_G1_v1_RR2.wav) |
| `cello/cello-43-short-103-1.wav` | [spic_G1_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_G1_v2_RR1.wav) |
| `cello/cello-43-short-103-2.wav` | [spic_G1_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_G1_v2_RR2.wav) |
| `cello/cello-43-sustain-80-1.wav` | [G2.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/G2.mp3) |
| `cello/cello-50-short-57-1.wav` | [spic_D2_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_D2_v1_RR1.wav) |
| `cello/cello-50-short-57-2.wav` | [spic_D2_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_D2_v1_RR2.wav) |
| `cello/cello-50-short-103-1.wav` | [spic_D2_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_D2_v2_RR1.wav) |
| `cello/cello-50-short-103-2.wav` | [spic_D2_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_D2_v2_RR2.wav) |
| `cello/cello-50-sustain-80-1.wav` | [D3.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/D3.mp3) |
| `cello/cello-57-short-57-1.wav` | [spic_A2_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_A2_v1_RR1.wav) |
| `cello/cello-57-short-57-2.wav` | [spic_A2_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_A2_v1_RR2.wav) |
| `cello/cello-57-short-103-1.wav` | [spic_A2_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_A2_v2_RR1.wav) |
| `cello/cello-57-short-103-2.wav` | [spic_A2_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_A2_v2_RR2.wav) |
| `cello/cello-57-sustain-80-1.wav` | [A3.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/A3.mp3) |
| `cello/cello-64-short-57-1.wav` | [spic_E3_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_E3_v1_RR1.wav) |
| `cello/cello-64-short-57-2.wav` | [spic_E3_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_E3_v1_RR2.wav) |
| `cello/cello-64-short-103-1.wav` | [spic_E3_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_E3_v2_RR1.wav) |
| `cello/cello-64-short-103-2.wav` | [spic_E3_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_E3_v2_RR2.wav) |
| `cello/cello-64-sustain-80-1.wav` | [E4.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/E4.mp3) |
| `cello/cello-71-short-57-1.wav` | [spic_B3_v1_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_B3_v1_RR1.wav) |
| `cello/cello-71-short-57-2.wav` | [spic_B3_v1_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_B3_v1_RR2.wav) |
| `cello/cello-71-short-103-1.wav` | [spic_B3_v2_RR1.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_B3_v2_RR1.wav) |
| `cello/cello-71-short-103-2.wav` | [spic_B3_v2_RR2.wav](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/Strings/Cello%20Section/spic/spic_B3_v2_RR2.wav) |
| `cello/cello-72-sustain-80-1.wav` | [C5.mp3](https://github.com/nbrosowsky/tonejs-instruments/blob/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/samples/cello/C5.mp3) |
| `piano/piano-36-sustain-57-1.wav` | [C2v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C2v7.wav) |
| `piano/piano-36-sustain-103-1.wav` | [C2v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C2v13.wav) |
| `piano/piano-45-sustain-57-1.wav` | [A2v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/A2v7.wav) |
| `piano/piano-45-sustain-103-1.wav` | [A2v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/A2v13.wav) |
| `piano/piano-54-sustain-57-1.wav` | [Fs3v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs3v7.wav) |
| `piano/piano-54-sustain-103-1.wav` | [Fs3v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs3v13.wav) |
| `piano/piano-60-sustain-57-1.wav` | [C4v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C4v7.wav) |
| `piano/piano-60-sustain-103-1.wav` | [C4v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C4v13.wav) |
| `piano/piano-66-sustain-57-1.wav` | [Fs4v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs4v7.wav) |
| `piano/piano-66-sustain-103-1.wav` | [Fs4v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs4v13.wav) |
| `piano/piano-72-sustain-57-1.wav` | [C5v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C5v7.wav) |
| `piano/piano-72-sustain-103-1.wav` | [C5v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/C5v13.wav) |
| `piano/piano-81-sustain-57-1.wav` | [A5v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/A5v7.wav) |
| `piano/piano-81-sustain-103-1.wav` | [A5v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/A5v13.wav) |
| `piano/piano-90-sustain-57-1.wav` | [Fs6v7.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs6v7.wav) |
| `piano/piano-90-sustain-103-1.wav` | [Fs6v13.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/grand-piano/samples/Fs6v13.wav) |
| `trumpet/trumpet-60-short-57-1.wav` | [Sum_SHTrumpet_stac_C3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_C3_v1_rr1.wav) |
| `trumpet/trumpet-60-short-57-2.wav` | [Sum_SHTrumpet_stac_C3_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_C3_v1_rr2.wav) |
| `trumpet/trumpet-60-short-103-1.wav` | [Sum_SHTrumpet_stac_C3_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_C3_v3_rr1.wav) |
| `trumpet/trumpet-60-short-103-2.wav` | [Sum_SHTrumpet_stac_C3_v3_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_C3_v3_rr2.wav) |
| `trumpet/trumpet-60-sustain-57-1.wav` | [Sum_SHTrumpet_sus_C3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_C3_v1_rr1.wav) |
| `trumpet/trumpet-60-sustain-103-1.wav` | [Sum_SHTrumpet_sus_C3_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_C3_v3_rr1.wav) |
| `trumpet/trumpet-67-short-57-1.wav` | [Sum_SHTrumpet_stac_G3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_G3_v1_rr1.wav) |
| `trumpet/trumpet-67-short-57-2.wav` | [Sum_SHTrumpet_stac_G3_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_G3_v1_rr2.wav) |
| `trumpet/trumpet-67-short-103-1.wav` | [Sum_SHTrumpet_stac_G3_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_G3_v3_rr1.wav) |
| `trumpet/trumpet-67-short-103-2.wav` | [Sum_SHTrumpet_stac_G3_v3_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_G3_v3_rr2.wav) |
| `trumpet/trumpet-67-sustain-57-1.wav` | [Sum_SHTrumpet_sus_G3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_G3_v1_rr1.wav) |
| `trumpet/trumpet-67-sustain-103-1.wav` | [Sum_SHTrumpet_sus_G3_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_G3_v3_rr1.wav) |
| `trumpet/trumpet-74-short-57-1.wav` | [Sum_SHTrumpet_stac_D4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_D4_v1_rr1.wav) |
| `trumpet/trumpet-74-short-57-2.wav` | [Sum_SHTrumpet_stac_D4_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_D4_v1_rr2.wav) |
| `trumpet/trumpet-74-short-103-1.wav` | [Sum_SHTrumpet_stac_D4_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_D4_v3_rr1.wav) |
| `trumpet/trumpet-74-short-103-2.wav` | [Sum_SHTrumpet_stac_D4_v3_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_D4_v3_rr2.wav) |
| `trumpet/trumpet-74-sustain-57-1.wav` | [Sum_SHTrumpet_sus_D4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_D4_v1_rr1.wav) |
| `trumpet/trumpet-74-sustain-103-1.wav` | [Sum_SHTrumpet_sus_D4_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_D4_v3_rr1.wav) |
| `trumpet/trumpet-81-short-57-1.wav` | [Sum_SHTrumpet_stac_A4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_A4_v1_rr1.wav) |
| `trumpet/trumpet-81-short-57-2.wav` | [Sum_SHTrumpet_stac_A4_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_A4_v1_rr2.wav) |
| `trumpet/trumpet-81-short-103-1.wav` | [Sum_SHTrumpet_stac_A4_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_A4_v3_rr1.wav) |
| `trumpet/trumpet-81-short-103-2.wav` | [Sum_SHTrumpet_stac_A4_v3_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass-staccato/samples/Sum_SHTrumpet_stac_A4_v3_rr2.wav) |
| `trumpet/trumpet-81-sustain-57-1.wav` | [Sum_SHTrumpet_sus_A4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_A4_v1_rr1.wav) |
| `trumpet/trumpet-81-sustain-103-1.wav` | [Sum_SHTrumpet_sus_A4_v3_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/brass/samples/Sum_SHTrumpet_sus_A4_v3_rr1.wav) |
| `violin/violin-55-short-57-1.wav` | [VlnEns_Spic_G2_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_G2_v1_rr1.wav) |
| `violin/violin-55-short-57-2.wav` | [VlnEns_Spic_G2_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_G2_v1_rr2.wav) |
| `violin/violin-55-short-103-1.wav` | [VlnEns_Spic_G2_v2_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_G2_v2_rr1.wav) |
| `violin/violin-55-short-103-2.wav` | [VlnEns_Spic_G2_v2_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_G2_v2_rr2.wav) |
| `violin/violin-55-sustain-57-1.wav` | [VlnEns_susVib_G2_v1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_G2_v1.wav) |
| `violin/violin-55-sustain-103-1.wav` | [VlnEns_susVib_G2_v2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_G2_v2.wav) |
| `violin/violin-62-short-57-1.wav` | [VlnEns_Spic_D3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_D3_v1_rr1.wav) |
| `violin/violin-62-short-57-2.wav` | [VlnEns_Spic_D3_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_D3_v1_rr2.wav) |
| `violin/violin-62-short-103-1.wav` | [VlnEns_Spic_D3_v2_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_D3_v2_rr1.wav) |
| `violin/violin-62-short-103-2.wav` | [VlnEns_Spic_D3_v2_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_D3_v2_rr2.wav) |
| `violin/violin-62-sustain-57-1.wav` | [VlnEns_susVib_D3_v1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_D3_v1.wav) |
| `violin/violin-62-sustain-103-1.wav` | [VlnEns_susVib_D3_v2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_D3_v2.wav) |
| `violin/violin-69-short-57-1.wav` | [VlnEns_Spic_A3_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_A3_v1_rr1.wav) |
| `violin/violin-69-short-57-2.wav` | [VlnEns_Spic_A3_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_A3_v1_rr2.wav) |
| `violin/violin-69-short-103-1.wav` | [VlnEns_Spic_A3_v2_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_A3_v2_rr1.wav) |
| `violin/violin-69-short-103-2.wav` | [VlnEns_Spic_A3_v2_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_A3_v2_rr2.wav) |
| `violin/violin-69-sustain-57-1.wav` | [VlnEns_susVib_A3_v1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_A3_v1.wav) |
| `violin/violin-69-sustain-103-1.wav` | [VlnEns_susVib_A3_v2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_A3_v2.wav) |
| `violin/violin-76-short-57-1.wav` | [VlnEns_Spic_E4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_E4_v1_rr1.wav) |
| `violin/violin-76-short-57-2.wav` | [VlnEns_Spic_E4_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_E4_v1_rr2.wav) |
| `violin/violin-76-short-103-1.wav` | [VlnEns_Spic_E4_v2_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_E4_v2_rr1.wav) |
| `violin/violin-76-short-103-2.wav` | [VlnEns_Spic_E4_v2_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_E4_v2_rr2.wav) |
| `violin/violin-76-sustain-57-1.wav` | [VlnEns_susVib_E4_v1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_E4_v1.wav) |
| `violin/violin-76-sustain-103-1.wav` | [VlnEns_susVib_E4_v2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_E4_v2.wav) |
| `violin/violin-83-short-57-1.wav` | [VlnEns_Spic_B4_v1_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_B4_v1_rr1.wav) |
| `violin/violin-83-short-57-2.wav` | [VlnEns_Spic_B4_v1_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_B4_v1_rr2.wav) |
| `violin/violin-83-short-103-1.wav` | [VlnEns_Spic_B4_v2_rr1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_B4_v2_rr1.wav) |
| `violin/violin-83-short-103-2.wav` | [VlnEns_Spic_B4_v2_rr2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings-staccato/samples/VlnEns_Spic_B4_v2_rr2.wav) |
| `violin/violin-83-sustain-57-1.wav` | [VlnEns_susVib_B4_v1.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_B4_v1.wav) |
| `violin/violin-83-sustain-103-1.wav` | [VlnEns_susVib_B4_v2.wav](https://github.com/lidge-ai/music2-gen/blob/aba897a63e87398edec59a54ad88c713ff611111/instruments/strings/samples/VlnEns_susVib_B4_v2.wav) |
