# Verse Lab

[Open Verse Lab](https://veyra-lang.github.io/veyra/d/verse/) to train a tiny character transformer in the browser. The page starts with random weights. It includes a controlled collection of 64 short lines in English or Russian. Each line uses a new combination of a subject, verb and setting. You can also use your own UTF-8 text.

## Run an experiment

1. Select **Train**. The first output looks random. The two curves show average next-character loss during training and on a separate suffix. Lower is better. Pause, advance a single update or resume the same run.
2. Select a row in **Attention** and inspect either head. Each row distributes its weight among the symbols already read. The empty upper triangle represents unavailable future positions. A dot stands for a space and a bent arrow for a newline.
3. Switch to **Gradient**. The value is the derivative of the inspected window’s loss with respect to the selected attention score before softmax. Orange means a small increase in that score would raise the loss. Blue means it would lower the loss. A high attention weight can have a small gradient.
4. Type a known prefix and choose **Sample**. Only the last 16 Unicode code points condition each prediction. Temperature changes the spread of the sampling distribution. Lower settings favour the most likely characters. Sampling uses its own seed and leaves the training sequence unchanged.
5. Choose **Edit text** to inspect the split or replace the example. Allow 96–32,768 code points and 2–127 distinct training symbols. A new initialization replaces the learned state. The same text, seed, learning rate and step count give a reproducible run on the same implementation.

## Model and optimizer

The [Veyra source](https://github.com/veyra-lang/labs/blob/main/gallery/verse/sim.vey) implements a single decoder block with a 16-character context, 24 embedding channels, learned token and position embeddings, two 12-channel [causal attention heads](https://arxiv.org/abs/1706.03762), residual paths, [root mean square normalization](https://arxiv.org/abs/1910.07467) and a 48-channel tanh layer. It learns a separate character readout. The active parameter count depends on vocabulary size. Storage is bounded at 11,136 parameter slots in a 524,288-byte WebAssembly instance.

Each training update samples one contiguous 16-target window from the training partition. The backward pass differentiates the complete block, including the query, key and value matrices. Gradient norm is capped at one before a bias-corrected [Adam](https://arxiv.org/abs/1412.6980) update with coefficients 0.9 and 0.99. Arithmetic uses 64-bit floats. Different math libraries can introduce small differences between browsers.

## Reading the results

The final fifth of the text is reserved before building the alphabet. A nearby newline is preferred as the split. Unknown validation characters are mapped to a reserved symbol. Each evaluation checks up to 32 non-overlapping windows of 16 targets in each partition, without crossing the boundary. The chart reports mean cross-entropy in natural-log units per character. Accuracy counts predictions whose most likely symbol matched the actual next character.

In the recorded English example with seed 281, learning rate 0.003 and 2,500 updates, the held-out loss fell from 3.621 to 0.581. The model predicted 302 of 368 held-out characters correctly. These short lines share vocabulary and grammar with the training text. The result does not estimate performance on unrelated writing. Generated samples may repeat, misspell or reproduce training fragments.

## Files and privacy

Text and training stay in memory on this page. **Text ↓** downloads the prompt and generated continuation. **Save model** writes a JSON checkpoint containing the alphabet, weights, optimizer moments, step count, random state, sampling settings and a digest for matching the source text. It excludes the original corpus and prompt. Alphabets and weights can still reveal information about that text. Treat a checkpoint as sensitive when the input is sensitive.

**Load model** can sample without access to the source text. Continuing training requires the matching normalized text and a browser with the Web Crypto digest API. Reopen that text through **Edit text**. The training curves restart at the loaded step. For a custom prompt, enter it again to reproduce a particular sample. Save before reloading the page or changing the interface language.

## Verify the implementation

```sh
node tools/gallery.mjs verse
node --test tests/verse.test.mjs
node tools/verse-test.mjs
node tools/verse-test.mjs --webkit
```

The numerical tests compare 162 analytic derivatives across nine parameter groups with central differences. Other tests change only future symbols, change only validation data, compare scalar and optimized WebAssembly, and verify exact continuation through a checkpoint. The browser fixtures use synthetic local text, inspect exported files and test an incompatible checkpoint. The portable benchmark runs twelve updates on a separate deterministic token stream and evaluates its reserved suffix.
