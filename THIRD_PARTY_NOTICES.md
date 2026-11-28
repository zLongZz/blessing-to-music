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
