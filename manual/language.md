# Expressions and functions

A file declares functions, constants, storage and optional tests. The compiler resolves functions across all input files. Declarations used to size storage must already be known. An identifier can contain Unicode letters, digits, combining marks and underscores. Start it with a letter or underscore.

## Values and bindings

```veyra
const BASE = 12

state visits = 0

fn discount(cost: int, percent: int = 20) -> int {
    let reduction = cost * percent / 100
    return cost - reduction
}

pub fn main() -> int {
    var price = BASE * 10
    price = discount(price, percent: 25)
    visits += 1
    return price
}

test "an invoice" {
    assert main() == 90
}
```

`const` defines a compile-time value. Each instance has its own mutable `state`. Both can hold records or enums. Both appear at file scope. `let` is a local binding that cannot be reassigned, and `var` is mutable. An inferred type comes from the initializer. To choose another type, write `let price: double = 5.2`.

| Spelling | Width | Behaviour |
| --- | --- | --- |
| `int`, `i32` | 32 bits | Signed two's complement. Run and test check integer arithmetic. |
| `u32` | 32 bits | Unsigned, with explicit integer conversions. |
| `i64`, `u64` | 64 bits | Exact signed and unsigned words in constants, locals, private functions and buffers. |
| `real`, `f32` | 32 bits | Single-precision floating point. |
| `double`, `f64` | 64 bits | Double-precision floating point. |
| `bool` | 32 bits in a regular buffer | `true` and `false`. A mask uses one bit per flag. |
| `byte` | 8 bits in storage | Available in byte buffers and packet fields. A buffer read is an `int`. |
| `void` | No result | The default result of a function without an arrow. |

Decimal fractions default to `real`. Write `1.0f64` for an explicit double. In `double(0.1)` the decimal also rounds directly to double. Converting an existing real preserves the rounding that already occurred. Numeric context can give an unsuffixed literal the expected type. Convert an existing binding explicitly with `int(x)`, `real(x)`, `double(x)` or `bool(x)`. Converting a float to int truncates toward zero. A checked conversion rejects an out-of-range result, infinity and NaN. A release conversion saturates at the signed limits and maps NaN to zero. Numeric conversion to bool tests for nonzero. The same rule applies when Veyra reads a boolean parameter, a buffer element or a mutable global supplied by the host. For example, writing 42 to a boolean global from JavaScript makes `int(flag)` return 1. Reading through Veyra does not overwrite the raw host value.

```veyra
const FRAME = 16ms
const TURN = 90deg
const BLUE = 0x00_00_ff
const FLAGS = 0b1100_1010

pub fn main() -> real = sin(TURN) * FRAME

test "units are scale factors" {
    assert abs(main() - 0.016) < 0.00001
    assert 500ms + 0.5s == 1.0
}
```

Milliseconds become seconds. Degrees become radians. Suffixes do not create dimension types. A metre and a second stored as `real` can still be added.

## Function calls

Use `pub` for a function to call from the host. A function can have a block or an expression body. Put parameters with defaults last. Positional arguments precede named arguments. A parameter supplied twice is an error.

```veyra
fn scale(x: real, from: real = 0.0, by: real = 1.0) -> real =
    (x - from) * by

pub fn main() -> real =
    12.0 |> scale(by: 0.25, from: 4.0) |> clamp(0.0, 1.0)

test "a pipeline feeds the first parameter" {
    assert main() == 1.0
}
```

The pipe passes the expression on its left as the first argument of the next call. Arguments with side effects are evaluated in source order. The compiler can rearrange their already computed values into parameter order.

## Branches and loops

```veyra
fn label(n: int) -> int = match n {
    0 => 10,
    1 => 20,
    _ => 99
}

pub fn main(limit: int = 6) -> int {
    guard limit > 0 else {
        return 0
    }
    var score = 0
    for i in 0..limit {
        unless i % 2 == 0 {
            continue
        }
        score += label(i)
    }
    return score
}

test "exclusive end" {
    assert main() == 208
}
```

An `if` condition is boolean. `unless` negates it. A `guard` failure block must leave its path with `return`, `break` or `continue`. Use `match` for a value or a block of statements. A value needs a common result type. Finish with `_` or `else` when there are uncovered inputs. Integer ranges can be half-open or inclusive. Two ranges cannot overlap. Combine enum cases with `|`. A guarded case still needs a fallback. Use `condition ? first : second` for a two-way expression.

`0..n` excludes n. `0..=n` includes it. Ranges advance by one and evaluate their endpoints once. `repeat n` omits the counter. Use `while` for a descending or data-dependent loop. The index of a range is immutable.

```veyra
pub fn main(n: int = 10) -> int {
    var a = 0
    var b = 1
    repeat n {
        a, b = b, a + b
    }
    return a
}

test "simultaneous update" {
    assert main() == 55
}
```

Both right-hand expressions finish before the paired assignment changes either destination. Destinations must be distinct mutable scalar bindings.

## Record values and vectors

```veyra
struct Point { x: real, y: real }
struct Ball { pos: Point, hp: int }

const HOME = Point(x: 0.0, y: 0.0)

state ball = Ball(pos: HOME, hp: 5)

buffer saved: Ball[8]

pub fn step(delta: Point) -> Ball {
    saved[0] = ball
    ball = Ball(..ball, pos: ball.pos + delta)
    return ball
}

test "copy before moving" {
    let next = step(Point(x: 3.0, y: 4.0))
    assert length(next.pos) == 5.0
    expect next.hp == 5
    assert saved[0].pos == HOME
}
```

The source of a copy runs once. All member expressions finish before the destination changes. An update such as `saved[i] = Ball(..saved[i], hp: 2)` can skip the other columns when the compiler proves the index stable and the overrides cannot change that row.

A flat record with either all real or all double members supports `+`, `-`, multiplication by a scalar and division by a scalar. Use `dot(a, b)`, `length(a)` and, for three dimensions, `cross(a, b)`. A public record may nest other records with int, bool, real or double leaves. The host sees each leaf in declaration order. With metadata, `vm.call('step', 3, 4)` returns the array `[3, 4, 5]` for a fresh instance. The names `pos.x`, `pos.y` and `hp` are in the function's `results`.

## Choosing a case

```veyra
enum Phase { Menu, Playing, Done(score: int) }

state current: Phase = .Menu

buffer games: Phase[4]

fn reward(p: Phase) -> int = match p {
    .Menu | .Playing => 0,
    .Done(n) if n > 10 => 2,
    .Done(_) => 1
}

fn level(n: int) -> int = match n {
    1..5 => 1,
    5..=9 => 2,
    else => 0
}

test "a guarded case" {
    games[0] = Phase.Done(8)
    assert reward(games[0]) == 1 && reward(.Done(11)) == 2
    assert level(4) == 1 && level(5) == 2
}
```

Ranges also work on `u32`, `i64` and `u64`. A complete partition needs no default. A missing value above 2⁵³ still counts as a gap.

The host can see the stored tag and payload columns. Keep enums inside Veyra functions and convert external input explicitly. A host edit which reorders cases changes the interpretation of a stored tag. Live replacement checks the case order before copying state.

A case can hold an earlier struct or enum. The host receives one column per scalar leaf. For example, `logbook.gift.place.x` is the x coordinate inside a parcel. An unknown tag in an active case stops the read. Unused payloads do not participate in equality.

```veyra
struct Place { x: int, y: int }

enum Gift { Empty, Parcel(place: Place) }
enum Event { Skip, Accept(gift: Gift) }

buffer logbook: Event[1]

pub fn points(x: int) -> int {
    logbook[0] = .Accept(.Parcel(Place(x: x, y: 10)))
    return match logbook[0] {
        .Accept(item) => match item {
            .Parcel(pos) => pos.x + pos.y,
            .Empty => 0
        },
        .Skip => 0
    }
}

test "parcel at a named position" {
    assert points(7) == 17
}
```

## A lookup that can fail

```veyra
buffer keys = [4, 8, 15]

fn find(key: int) -> int? {
    for i in 0..keys.len {
        if keys[i] == key {
            return i
        }
    }
    return none
}

pub fn found(key: int) -> bool {
    guard let i = find(key) else {
        return false
    }
    return keys[i] == key
}

test "slot zero is a value" {
    assert found(4) && !found(7)
    let slot = find(7) else 0
    expect slot == 0
}
```

A private function can return `int?`. A return type or `guard let` supplies the context for `none` in `match`, `if` or `?:`. The presence flag leaves every int available as a result. A default runs only when the value is absent. A private generic such as `fn larger<T: number>(a: T, b: T) -> T = max(a, b)` has three checked specializations, int, real and double. The Numeric module supplies `sort`, `lowerBound` and `findFirst` for these types.

## Operator order

From tightest to loosest, with parentheses available at every level.

| Group | Operators |
| --- | --- |
| Postfix | Function call, indexing and member access |
| Unary | `!`, `~`, unary `+` and `-` |
| Product | `*`, `*%`, `/`, `%` |
| Sum | `+`, `-`, `+%`, `-%` |
| Shift | `<<`, `>>`, `>>>` |
| Order | `<`, `<=`, `>`, `>=` |
| Equality | `==`, `!=` |
| Bit sets | `&` then `^` then `\|` |
| Boolean | `&&` then `\|\|` |
| Pipe | `\|>` |
| Choice | `?` and `:` |

Integer division truncates toward zero. A zero divisor traps for integer division and remainder. Dividing the smallest signed integer by −1 also traps. The remainder in that case is zero. Shifts use the low five bits of the count for a 32-bit word, or six for a 64-bit word. `>>` copies the sign bit. `>>>` fills from the left with zeros.

Boolean conjunction and disjunction short-circuit. A conditional expression evaluates only its selected branch. A compiler transformation may evaluate both sides when doing so cannot introduce a side effect or a trap.

## Source conventions

Use `//` or `#` for a line comment. Block comments between `/*` and `*/` can nest. Semicolons between statements are optional. Place a returned expression on the same line as `return`. Braces delimit blocks. The editor uses one-based diagnostic lines, with column offsets counted in UTF-16 code units.
