# Random streams

A storm starts during a card game. If the rain and the deck draw from the same sequence, changing the number of raindrops can change the next card. Give the two systems separate streams.

```veyra
rng cards = 42
rng rain = 71

pub fn draw() -> int = cards.int(0, 52)

test "rain does not change a draw" {
    let saved = cards.state
    let next = draw()
    repeat 60 {
        rain.real()
    }
    cards.seed(saved)
    assert draw() == next
}
```

The declaration creates a 32-bit integer global. Each WebAssembly instance or native program state owns its own copy. A fixed seed and the same sequence of calls give the same numbers on both targets. Draw from a stream inside the fixed simulation step when a replay must survive a different screen refresh rate.

## Range boundaries

| Expression | Result |
| --- | --- |
| `cards.roll(6)` | One of 1, 2, 3, 4, 5 and 6 |
| `cards.int(-2, 3)` | One of −2, −1, 0, 1 and 2. The upper endpoint is excluded. |
| `cards.real()` | A single-precision value in [0, 1) |
| `cards.signed()` | A single-precision value in [−1, 1) |
| `cards.chance(0.25)` | A boolean. Compares one real draw to 0.25. |
| `cards.next()` | All 32 bits of the next word as a signed integer |
| `cards.state` | The current stream state, read without drawing |
| `cards.seed(value)` | Replace the state with an integer |
| `cards.pick(deck)` | A value from a fixed buffer. The buffer stays unchanged. |
| `cards.shuffle(deck)` | An in-place permutation of a fixed buffer |

`int(lo, hi)` requires `lo < hi`. `roll(sides)` requires at least one side. An invalid interval stops the call before that draw changes the stream. The diagnostic is `V3006`. The bounds themselves are evaluated before this check. `chance` always consumes one draw, including when its argument is 0 or 1.

## Deal without replacement

```veyra
rng dealer = 42

buffer deck: int[52]

pub fn deal(key: int = 9) -> int {
    dealer.seed(key)
    for i in 0..deck.len {
        deck[i] = i
    }
    dealer.shuffle(deck)
    return deck[0]
}

test "every card appears once" {
    deal()
    for i in 0..deck.len {
        for j in 0..i {
            assert deck[i] != deck[j]
        }
    }
}
```

Shuffle once and deal consecutive elements. Repeated calls to `pick` sample with replacement. An item can turn up twice. The Fisher–Yates loop draws a valid index in the remaining prefix and swaps the final element of that prefix into place. It uses constant extra storage. If a fuel limit interrupts a shuffle, earlier swaps may already have taken effect.

[Open the dice program](https://veyra-lang.github.io/veyra/lab/#dice) to try a shorter deck. Change its seed and compare runs. The last two decimal digits encode a die roll.

## Replays and compatibility

Save the state with the rest of the world. The [timeline](debugging.md) includes stream globals. A live edit can keep the state when a stream still has the same name and algorithm. Changing the algorithm changes the replay format. Record the algorithm and program version when a save has to last across releases.

The default algorithm uses a 32-bit state and the PCG RXS-M-XS 32/32 permutation. It advances the state before computing the output. See the [implementation](https://github.com/veyra-lang/veyra/blob/main/compiler/engine/random.vey) and [the PCG formula](https://www.reedbeta.com/blog/hash-functions-for-gpu-rendering/). The `pcg32` label in the manifest identifies this Veyra variant. Other libraries that use the name PCG32 can use a 64-bit state and produce different sequences.

The first 24 bits form a `real`. Integer sampling rejects a short prefix of the 31-bit domain before taking a remainder. This makes the accepted domain divisible by the number of choices. For a span of at least 2³¹, sampling accepts signed words directly inside the requested interval. One call to `int` can consume more than one word.

Use `rng terrain = xorshift32(8333)` to reproduce an older world's shift sequence of 13, 17 and 5. A zero seed is normalised to one in this mode. The default engine accepts zero. Both algorithms are deterministic simulation tools. For passwords, keys and security tokens use the host's secure random number generator.
