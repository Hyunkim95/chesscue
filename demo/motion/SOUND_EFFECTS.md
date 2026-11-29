# Sound effects for the hackathon film

The cue sheet follows the [12-shot storyboard](../HACKATHON_DEMO.md) at 60 fps. Frame zero is the start of the film. The current frames are estimates for the storyboard. Move them to the actual picture events once those shots are cut.

| Clip                  | Picture event                              |
| --------------------- | ------------------------------------------ |
| `move.wav`            | A piece lands on the board                 |
| `rook-reveal.wav`     | Rook's first threat annotation appears     |
| `capture.wav`         | The queen captures on g5                   |
| `moment-complete.wav` | The verified **Calculated** result appears |
| `sky-arrival.wav`     | Sky opens                                  |
| `star-shines.wav`     | The recap star lights                      |

Use the `Sound Effects` folder from ChessCue Observatory Audio. Run with Node and FFmpeg installed.

```sh
node demo/motion/render-sfx.mjs "/path/to/ChessCue-Observatory-Audio/Sound Effects" /path/to/chesscue-sfx.wav
```

For a recut, pass the edited cue sheet as a third argument. Import the 48 kHz stereo WAV into Hyperframes at `0:00` alongside the score and dialogue. The opening and offline clock are part of the film score.
