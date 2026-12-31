# Train and export a small network

Use `net` for a fully connected feed-forward network with one sample per update. The compiler emits typed buffers, forward evaluation, derivatives and an optimiser. Those functions can run in WebAssembly and native builds.

## Race a pilot you trained

Open [flight school](https://veyra-lang.github.io/veyra/#teach). Hold Space or press the sky to climb. Release to glide. Pass as many of the six gates as you can. **Watch a lesson** supplies a recorded flight if you want to see the process first.

At each of 180 ticks the game records the plane’s speed, the wind, the lift control and the resulting change in speed. `net Pilot[3] { 8 tanh 1 linear }` gives the model three inputs, eight hidden units and one output. It predicts the effect of each possible move. A separate controller chooses the move that aims closest to the next gate. The model never receives the right move as a label.

The [program](https://github.com/veyra-lang/labs/blob/main/examples/pilot.vey) makes twelve passes over the observations. **New wind** changes the test without changing the controls you recorded. The dotted path replays your original button presses. The other plane uses the trained predictions. The score counts gates. The error plot measures the prediction of speed changes, so a low error alone does not mean a perfect flight.

Choose **How it learns**. Set the learning rate to zero and repeat the same test. The weights now stay at their initial values. Try the original rate and **Race the pilot** to compete in the same wind. Race input never enters the training set.

**Copy flight link** gives you a link to this flight in the Playground. The link carries the wind, settings and button sequence. Anyone who receives it can replay those inputs.

**Edit code** opens the program with your flight encoded as numeric arguments. **Trace** opens the same run in the debugger. You can also reproduce the demonstration with the installed command.

```sh
npx veyra run examples/pilot.vey main 1 1 35 0
npx veyra run examples/pilot.vey main 1 1 0 0
npx veyra run examples/pilot.vey main 1 2 35 0
```

The arguments select the course, test wind, learning rate in thousandths and number of personal recordings. With zero recordings this example uses the sample flight. The gate counts for these calls are 6, 0 and 5.

## Change the pilot with an agent

Use [the complete flight program](https://github.com/veyra-lang/labs/blob/main/examples/pilot.vey) and the numbers after `#pilot/` in a copied flight link.

> Let the pilot look one gate ahead using the speed it learned. Replay my flight, then compare both pilots on winds 1 through 8. Keep the controls and the existing tests.

Count missed gates in each wind. One extra gate on a single course can hide a regression on another.

## Inspect one weight

In the [windmill example](https://veyra-lang.github.io/veyra/lab/#mill) run `main` with `4 20 8`. The first two inputs set target rotation speeds for winds of 4 and 12 metres per second. The last input asks for a prediction at 8 metres per second. After training the answer should be close to 12 revolutions per minute. Try `6 6 8`. Identical targets produce an almost flat line. This short [source file](https://github.com/veyra-lang/labs/blob/main/examples/mill.vey) isolates a single weight and bias.

## Learn an affine rule

Save this first example as `dial.vey`. The export example below reuses the same network.

```veyra
net Dial[1] { 1 linear }

pub fn main() -> real {
    Dial.seed(42)
    repeat 200 {
        for i in 0..3 {
            let x = real(i - 1)
            Dial.input[0] = x
            Dial.target[0] = 2.0 * x + 1.0
            Dial.train(rate: 0.05, momentum: 0.3)
        }
    }
    Dial.input[0] = 0.25
    Dial.predict()
    return Dial.output[0]
}

test "interpolate" {
    assert abs(main() - 1.5) < 0.001
}
```

The training points are (−1, −1), (0, 1) and (1, 3). The test queries a value between them. The program performs 600 updates. The expected output is 1.5.

A network takes one input width and 1 to 16 layers. Each layer gives its output width and activation. Use `linear`, `relu`, `tanh` or `sigmoid`. A final `softmax` supports a probability distribution. The combined weight and bias count is capped at 4,194,304 before the global array budget is checked.

## What a training call does

1. Set the input and target buffers. A seed initialises the model's parameters.
2. `predict()` updates the output activations.
3. `loss()` computes the current sample loss.
4. `backward()` writes gradients for the current forward pass.
5. `step(rate, momentum)` updates weights and velocities.

`train` performs the last four operations and returns the pre-update loss. Call `predict` again if the distinction matters. Momentum defaults to zero. A dense network has one mutable set of weights per instance. Concurrent training jobs need independent instances.

## Predict a class

Give a softmax output one probability per class. A one-hot vector has a single 1 and zeros elsewhere. Soft labels such as `[0.75, 0.25]` also work. Both `loss` and `backward` check that every target lies in [0, 1] and that the total is within 0.00001 of one. Forgetting to set the target causes an assertion failure.

```veyra
net Label[1] { 2 softmax }

pub fn main() -> real {
    Label.input[0] = 0.0
    Label.bias[0] = 100.0
    Label.bias[1] = -100.0
    Label.target[0] = 0.0
    Label.target[1] = 1.0
    Label.predict()
    Label.backward()
    return Label.loss()
}

test "a confident mistake" {
    assert abs(main() - 200.0) < 0.001
    assert Label.gradBias[1] == -1.0
}
```

The predicted probability of the second label rounds to zero in single precision. Taking its logarithm would give an infinite loss. The compiler saves one logit per class, subtracts the largest logit, and evaluates cross-entropy using double-precision sums. The loss is 200. Other output activations use mean squared error. For training, run the full precision forward pass before reading a loss or computing gradients.

## Moving weights between programs

Use `dial.vey` from [Learn an affine rule](#learn-an-affine-rule). Save the following file as `export.mjs` beside it and run `node export.mjs`.

```js
import { readFileSync } from 'node:fs'
import {
  load,
  saveWeights,
  loadWeights,
  saveSafeTensors,
  loadSafeTensors,
} from '@veyra-lang/veyra'

const source = readFileSync('dial.vey', 'utf8')
const trained = load(source)
trained.call('main')

const compact = saveWeights(trained, 'Dial', 'int8')
const copy = load(source)
loadWeights(copy, 'Dial', compact)
copy.arrays.Dial_input[0] = 0.25
copy.call('Dial_predict8')
console.log(copy.arrays.Dial_output[0])

const file = saveSafeTensors(trained, 'Dial')
loadSafeTensors(copy, 'Dial', file)
copy.call('Dial_predict')
```

The VYN1 format records the architecture, activations and inference parameters. Use `f32` for full weights or `int8` for signed row-wise quantisation. `pack()` records one float scale and bias per output row. Call `predict8()` on the packed snapshot. If training continues, pack again before measuring the updated model. The extra metadata matters on small models. Dial uses 28 bytes in f32 and 32 bytes in int8. Pilot uses 416 bytes in f32 and 244 bytes in int8. Both representations and the optimiser buffers are reserved in a training instance.

The [SafeTensors](https://github.com/safetensors/safetensors) adapter writes F32. It reads F32, F16 and BF16 for the declared dense layers. Each weight is shaped `[out,in]` and each bias `[out]`. Default prefixes are `layers.0`, `layers.1` and so on. Supply an array of layer prefixes to both adapter functions when mapping another naming scheme. Extra tensors, incompatible shapes and non-finite parameters are rejected.

## What the pilot test covers

[Skyline Rush](https://veyra-lang.github.io/veyra/games/skyline-rush/?campaign=0) collects 20,832 demonstrations across twelve course seeds. Its controller has 97 learned parameters. After 49,152 updates, full and packed policies both passed 192 gates on eight held-out courses. The packed file occupies 244 bytes. A further 100 seeds from the same generator produced 2,400 successful passes in the recorded run.

The [training report](https://github.com/veyra-lang/labs/blob/main/results/training.json) contains the loss history and evaluation counts. This experiment is imitation learning with a fixed teacher. It does not establish performance in an unrelated simulator.

## Reproduce the checks

```sh
node tools/train.mjs
node --test tests/ai.test.mjs tests/pilot.test.mjs tests/safetensors.test.mjs
node tools/interop.mjs
```

The final command also needs Python, NumPy and the Python `safetensors` package. It crosses the language boundary using real weight files. For an interactive task with corrections, open [Shape School](https://veyra-lang.github.io/veyra/d/draw/).
