# Ledger · From a question to a calculation

[Try Ledger](https://veyra-lang.github.io/veyra/ledger/) · [Bring a CSV](../../manual/ledger.md) · [Read the decoder](../../examples/ledger/transformer.vey) · [Inspect all 144 predictions](evaluation-2/)

Ask **How many paid orders in Bristol?** The network selects order count, no grouping, Bristol, any channel, paid and no sort. A [Veyra query](../../examples/ledger/query.vey) does the counting. You can change one filter without running the network a second time. The table never enters the transformer.

The inference code implements rotary positions, normalization, grouped-query attention, a key/value cache, gated feed-forward layers, packed dot products and a six-choice readout. It compiles into native code or WebAssembly. Both model sizes use the same decoder. The browser handles input, file selection and presentation. A worker runs the decoder. The training scripts use Python and MLX.

| Edition | Layers | Parameters | Packed bytes | What to use |
| --- | ---: | ---: | ---: | --- |
| Ledger | 10 | 7,225,216 | 7,338,144 | [Included model](edition-2/small/) trained from scratch |
| Qwen3 adaptation | 28 | 441,147,392 | 442,722,912 | [Rank-eight updates and task head](edition-2/adapter/) merged with a local Qwen3 checkpoint |

## Check the scores without downloading a base model

From the Labs root, use Python 3.12 with the standard library. This reads the committed files, regenerates the training streams and grades the saved predictions with local SQLite. The control tasks use synthetic data only. The exact scoring files have their own digests.

```sh
python3 -B bench/ledger/evaluate.py --check
python3 -B bench/ledger/replication.py --check
```

The first evaluation used [120 questions](evaluation/questions.json). Its training code, models and answers remain separate. After the first evaluation we broadened the synthetic training language. The second test used [144 new questions](evaluation-2/questions.json) written independently. The [second protocol](evaluation-2/protocol.json) fixes the checkpoint digests, training generator and question digest. The [overlap report](evaluation-2/overlap.json) found zero exact token-sequence matches in 396,800 small-model training items and 38,400 adapter items. Similar phrasing is possible.

A supported request has to give the right answer on three tables with 185, 7 and 36 rows. Each unsupported request has to be declined. This is a fixed, English-language schema with one metric, at most one grouping and three optional filters. An unsupported request can be mistaken for a supported one.

| Model on the second set | Correct on 112 supported questions | Correct refusals out of 32 | Total out of 144 |
| --- | ---: | ---: | ---: |
| Ledger, second edition | 90 | 18 | **108** |
| Qwen3 adaptation, second edition | 91 | 25 | **116** |
| Ledger, first edition | 70 | 15 | 85 |
| Qwen3 adaptation, first edition | 77 | 15 | 92 |
| Qwen3-0.6B, six choices | 2 | 24 | 26 |
| Qwen3-0.6B, SQL | 26 | 4 | 30 |
| Qwen2.5-Coder-0.5B-Instruct, six choices | 1 | 15 | 16 |
| Qwen2.5-Coder-0.5B-Instruct, SQL | 34 | 0 | 34 |
| SmolLM2-135M-Instruct, six choices | 0 | 24 | 24 |
| SmolLM2-135M-Instruct, SQL | 0 | 0 | 0 |

**How to read the difference.** Seven of the larger model’s eight additional correct answers over the smaller model are refusals. The models answered almost the same number of supported questions correctly. In the native run the smaller model’s median was 3.587 ms and the larger model’s was 176.353 ms. These include the native runner’s input and reply path. Browser performance depends on the device.

The general-purpose models had worked examples and two [output formats](prompts.py). The two Ledger models had task-specific training. The comparisons measure this application, these exact prompts and these decoding and scoring rules. An invalid SQL reply receives no credit. All 144 SQL replies from SmolLM2 failed the output checks. That result says very little about its ability to solve a problem with different prompting. See [the raw grades](evaluation-2/scores.json) for each error, invalid answer and latency. No model is retried after seeing the expected result. The first scoring implementation incorrectly rejected some valid SQL counts. The correction accepted an empty column argument for a row count. The saved model replies were unchanged.

## Run the included model

From a clean checkout, install the pinned JavaScript tooling with `npm ci`. The WebAssembly decoder uses the compiler bundled in Labs. The native example needs Make and a C11 compiler.

```sh
make -j2 verify
node --test tests/ledger.test.mjs
python3 -B bench/ledger/native.py --model bench/ledger/edition-2/small 'How many paid orders in Bristol?'
node web/ledger/build.mjs
```

Open `docs/ledger/index.html`. The browser uses `edition-2/small`. The original model in `examples/ledger` remains available for replicating the first evaluation.

## Prepare the larger model

The reference build used Apple silicon, Python 3.12, MLX 0.33, NumPy 2.5.5 and tokenizers 1.0.0. Use a disposable environment. The reference dependencies for training and packing can be installed with the following commands on a supported Mac.

```sh
python3.12 -m venv .tmp/ledger-python
. .tmp/ledger-python/bin/activate
python3 -m pip install mlx==0.33.0 numpy==2.5.5 tokenizers==1.0.0
```

Keep the original model in a local directory named `Qwen3-0.6B` inside your working directory. Use the [pinned upstream revision](https://huggingface.co/Qwen/Qwen3-0.6B/tree/c1899de289a04d12100db370d81485cdf75e47ca) and its `config.json`, `tokenizer.json`, `tokenizer_config.json`, `generation_config.json` and `model.safetensors`. The build checks the original weights against `f47f71177f32bcd101b7573ec9171e6a57f4f4d31148d38e382306f42996874b`. Do not mix revisions.

```sh
D=.tmp/ledger-reproduction
python3 -B bench/ledger/experiment.py adapt "$D/Qwen3-0.6B" bench/ledger/edition-2/adapter --merge "$D/packed-large-v2"
python3 -B bench/ledger/native.py --model "$D/packed-large-v2" 'How many paid orders in Bristol?'
```

Compare the SHA-256 of `$D/packed-large-v2/ledger.bin` to `1c59662f5d5c2a952e45773d1628bd0e3fe7d5ed2cfc592796f2dbe92d2c3ae5`. Open **Local model → Choose local model** and select that file. Different math libraries or rounding can affect a build. A fresh training run is a new experiment. Keep its artifacts and measurements separate.

Read the [upstream model notice](NOTICE.txt) and [Apache 2.0 license](QWEN-LICENSE.txt). The adaptation updates query and value projections, selects input embeddings, replaces the output head and packs the weights. The original Qwen3 weights are not in the repository.

## Check the browser against the native predictions

Use a fresh output folder, since the checker refuses to overwrite a result. The first command in the second block also works without the larger checkpoint.

```sh
D=.tmp/ledger-reproduction
E=bench/ledger/evaluation-2
mkdir -p "$D/compare"
cp "$E"/questions.json "$E"/tables.json "$E"/Ledger.json "$E"/Qwen3-Ledger.json "$D/compare/"
```

```sh
node bench/ledger/check_browser.mjs bench/ledger/edition-2/small "$D/compare"
node bench/ledger/check_browser.mjs "$D/packed-large-v2" "$D/compare"
```

Both runs matched the 144 recorded choices, including the incorrect answers. The separate 336 checks per model apply the expected plans to all three tables. This isolates arithmetic from how well a model understands the question.

## Train or rerun the controls

The original training runs selected checkpoints on synthetic validation. Recreate them in new directories, leaving both saved experiments untouched.

```sh
D=.tmp/ledger-reproduction
python3 -B bench/ledger/experiment.py train --out "$D/small-v2" --steps 6200 --batch 64 --report 200 --seed 4301 --rate 0.00055
python3 -B bench/ledger/experiment.py pack "$D/small-v2" "$D/packed-small-v2"
python3 -B bench/ledger/experiment.py adapt "$D/Qwen3-0.6B" "$D/large-v2" --steps 2400 --batch 16 --report 200 --valid 256 --seed 817 --cap 36 --rate 0.00035
```

For the three controls, also obtain [Qwen2.5-Coder](https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct/tree/ea3f2471cf1b1f0db85067f1ef93848e38e88c25) and [SmolLM2](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac). Use the model directory names from the table and keep the original filenames. The controls read the local weights. To grade new runs of both editions, a separate merge is needed for the first adapter.

```sh
D=.tmp/ledger-reproduction
python3 -B bench/ledger/adapt.py "$D/Qwen3-0.6B" bench/ledger/adapter --merge "$D/adapter-global-int8"
python3 -B bench/ledger/replication.py --out "$D/answers" --tables --run-native "$D"
python3 -B bench/ledger/baseline.py --root "$D" --questions bench/ledger/evaluation-2/questions.json --out "$D/answers"
python3 -B bench/ledger/replication.py --out "$D/answers" --score
```

The [native decoder](native.py) uses a C11 process. The [control runner](baseline.py) uses MLX. Their timings include different host and model costs. Use the accuracy comparison for the question task and compare end-to-end delay independently on your deployment hardware.
