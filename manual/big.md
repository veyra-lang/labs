# Exact integers

The number of ways to arrange 25 different books is 15,511,210,043,330,985,984,000,000. A 32-bit integer wraps long before that. Use `big` when every digit matters.

## Print a factorial

Save the following as `factorial.vey` or [run it in the playground](https://veyra-lang.github.io/veyra/lab/#factorial).

```veyra
big product[4096] = 1n

pub fn main(n: int = 1000) -> int {
    assert n >= 0
    product = 1
    for i in 2..=n {
        product *= i
    }
    return product.digits
}

test "books on a shelf" {
    assert main(25) == 26
    assert product == 15_511_210_043_330_985_984_000_000n
}
```

`main` returns the number of decimal digits. The integer itself remains in `product`. Use `--show` to print it. In a native build this choice becomes part of the executable.

```sh
npx veyra run factorial.vey
npx veyra run factorial.vey main 25 --show product
npx veyra build factorial.vey --native --show product -o factorial
./factorial 25
```

The first command prints 2568. The next run and the last command print `15511210043330985984000000`. For 1,000 books, both backends print 2,568 digits including 249 trailing zeroes. The [test suite](https://github.com/veyra-lang/labs/blob/main/tests/big.test.mjs) compares the digits with an independent JavaScript `BigInt` computation.

## Set a digit budget

`big count[64]` stores a signed integer with up to 64 decimal digits. A sign does not consume a digit. The initial value defaults to zero. A declaration accepts an integer literal such as `-12n` or a signed decimal string. Use the `n` suffix for large literals. The compiler reads digit groups directly, without passing through floating point.

```veyra
big amount[24] = 10_000_000_000_000_000_001n
big share[24]
big rest[24]

pub fn main() -> int {
    share = amount / 3
    rest = amount % 3
    return rest.digit(0)
}

test "exact reconstruction" {
    assert main() == 2
    share *= 3
    share += rest
    assert share == amount
}
```

Division truncates towards zero. The remainder has the sign of the dividend. With −17 and 5, the quotient is −3 and the remainder is −2.

| Expression | Result |
| --- | --- |
| `a = b`, `a = -b` | Copy or negate |
| `a = b * c`, `a += 1` | Compute one arithmetic operation and store its result |
| `a == b`, `a < b`, `a.compare(b)` | A boolean comparison, or −1, 0, 1 for `compare` |
| `a.negative`, `a.digits`, `a.capacity` | Sign, live digit count, declared ceiling |
| `a.digit(0)` | Units digit, even for a negative value. An invalid index returns −1. |
| `a.writeTo(label)` | Write signed decimal text, returning false if it cannot fit |

Arithmetic supports `+`, `-`, `*`, `/` and `%`. The method equivalents are `add`, `sub`, `mul`, `div` and `rem`. Use `set` to copy and `negate` to flip a sign. A direct operation can combine a stored big integer with another one, a decimal literal or an `int`. Break longer formulas into separate assignments. Pure `int` expressions on the right still use 32-bit arithmetic. Convert before the first operation that can overflow.

## Recover from failure

```veyra
big budget[4] = 9999n

text label[6]

test "preserve the previous value" {
    assert !budget.tryAdd(1)
    assert !budget.tryDiv(0)
    assert budget == 9999
    assert budget.writeTo(label)
    assert label.equals("9999")
}
```

`trySet`, `tryAdd`, `trySub`, `tryMul`, `tryDiv`, `tryRem` and `tryNegate` return a boolean. The corresponding ordinary calls and assignments stop with `V3007` on overflow or division by zero. A failed operation does not commit a partial number. Use `writeTo` after a successful operation. When a fuel budget interrupts formatting, the text can contain a prefix of the result.

## Read and replace a value in JavaScript

```js
import { bigInteger, load } from '@veyra-lang/veyra'

const vm = load('big invoice[40] pub fn triple() { invoice *= 3 }')
const invoice = bigInteger(vm, 'invoice')
invoice.replace(9007199254740993n)
vm.call('triple')
console.log(invoice.string()) // 27021597764222979
console.log(invoice.value()) // 27021597764222979n
```

The host accepts a `bigint` or a decimal string. A `number` might already have lost precision. JSON output uses a string for `--show`. A stripped WebAssembly build omits the names needed by the host adapter.

## Cost and limits

The [arithmetic module](https://github.com/veyra-lang/labs/blob/main/src/standard/decimal.vey) stores four decimal digits per 32-bit limb. Each variable uses two banks of `1 + ceil(digits / 4)` limbs and a one-byte selector. The compiler also allocates shared scratch space for the largest operation, constant data and alignment. See `veyra inspect factorial.vey --json` for an exact layout. The active bank changes only when the new value is complete.

Addition is linear in the number of limbs. Multiplication uses the product of the operand lengths. Division by a single limb makes one pass. Longer divisors require repeated trial digits. This preview supports up to 65,536 decimal digits per variable and 1,024 variables, subject to the program memory budget. Big integers are module storage. Parameters and return values remain scalars. The type does not provide fractional arithmetic or constant-time operations.
