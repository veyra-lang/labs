# Silent Words

[Open Silent Words](https://veyra-lang.github.io/veyra/d/voice/) to compare short, silent motions with a small personal dictionary. The page processes a selected video or camera image in the browser. It never requests microphone input. Each entry contains a word, its language label and two or three motion examples.

## Try it without a device

1. In **Pen tip**, leave **Show ink** off. Replay clip A. The paper stays blank. The coloured overlay traces the detected marker. Turn off **Recovered path** to see just the input.
2. Select **Lips** and replay a clip. The curves show measured height and width. Use the frame slider to inspect a still.
3. Choose **Unseen**. A motion too far from the dictionary, or too close to two entries at once, produces no match. Smaller distances mean more similar motion.
4. Choose **Teach my own words**. Give clip A a word and a language. Save two variations. Pick **New word** and repeat with clip B under a different label. Select a fresh take and choose **Recognize word**. Each mode has a separate dictionary with eight slots. Reset or reload to clear the session.

The video download control records only a generated example if the browser supports [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder). Open the resulting clip as a local video to try the file workflow.

## Save a private dictionary and test a fresh take

The **Dictionary file** button opens a local preview. Pen and lip movements have separate dictionaries. Choose the active mode, check the entries and use **Save JSON** to download one bank. There is no background saving. Closing, reloading or resetting clears the tab's personal examples.

The file is readable plain text. It contains each word, its language label and 48 measurements per take. Pen data records normalised X and Y coordinates. Lip data contains four relative measurements of the mouth shape and opening. These traces can reveal a handwriting pattern or the motion of the lips. Keep them private and use only examples you are authorised to store. The file excludes images, audio, video, timestamps, camera settings and the other dictionary.

Open the file with **Dictionary file** and **Open file**. The loader accepts at most 160 KiB, eight entries and three takes per entry. A separate WebAssembly instance rebuilds the model, including direction, rhythm and rejection thresholds. Check the list and confirm the replacement. A cancelled or failed import leaves the existing dictionary intact. The other mode stays unchanged.

To check the model, select an enrolled word as the expected answer and use **Test a take**. An exact training take is marked *Not counted*. A fresh test can match the chosen word, name a different one or decline to answer. Testing never adds an example. This is a check of a single motion, without an estimate of accuracy across speakers or writers.

## Use your own footage

Use your own recordings or footage you have permission to analyse. **Open video** accepts local MP4, MOV, WebM or Ogg containers that the browser can decode, up to 256 MiB and ten minutes. Select one word at a time with the start and duration controls. **Camera** requires an explicit action and [browser permission](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Use HTTPS or loopback. After the countdown, make one motion in 2.6 seconds. Stop the camera when finished. Hiding the tab or opening the source drawer also stops it.

For handwriting, place a bright coloured marker near the tip, pick its colour from the frame, and keep it visible against a contrasting background. A stationary camera helps. Motion includes pen lifts. The program can follow a visible marker without ink. It cannot recover an obscured tip from a wrist alone.

For lip motion, drag and zoom to a mouth close-up with some surrounding skin. Use even light, keep the head still and start and finish with lips closed. Record distinct takes with the same framing. Weak contrast, facial hair, occlusion and changing pose can interfere.

## How matching works

The host samples a 128 × 80 crop. [The Veyra program](https://github.com/veyra-lang/labs/blob/main/gallery/voice/sim.vey) identifies a connected colour patch or estimates mouth dimensions and opening relative to the surrounding crop. It smooths the trace and resamples 48 steps by travelled distance for a pen or elapsed time for lips.

The model stores motion templates, measures their within-word variation and compares a new trace with [constrained dynamic time warping](https://www.sciencedirect.com/science/article/pii/S0031320318300621). Alignment can move six steps either way. A separate opening count penalizes mismatched lip rhythm. The two nearest examples contribute 62% and 38% to each word’s distance. The winning distance must fit the learned limit and beat the runner-up by at least 0.018 and a factor of 1.26. These are engineering thresholds. They do not measure a probability of correctness.

The output language is the selected word’s label. The program cannot infer an unknown language or transcribe unrestricted speech. Different words can produce [very similar lip movements](https://ietresearch.onlinelibrary.wiley.com/doi/10.1049/cit2.12131). The built-in drawings demonstrate the algorithm. They provide no estimate of real-world human accuracy.

## Reproduce the checks

```sh
node tools/gallery.mjs voice
node --test tests/voice.test.mjs
node tools/voice-test.mjs
node tools/voice-test.mjs --webkit
node tools/voice-test.mjs --repeat
```

The optional `--repeat` mode exports three separate takes and decodes each one. The browser tests use generated frames, an encoded local clip and a canvas standing in for a camera. They check 60 held-out variations of the six enrolled motions and 20 variations of two withheld motions, personal training, refusal, access denial and device cleanup. The same renderer supplies training and test drawings. Independent numerical fixtures check colour tracking, the effect of hidden ink, mouth rhythm, ties, long occlusions and the portable benchmark. The benchmark times six position sequences plus a seventh query and excludes capture and decoding.
