"""Fresh input pairs in the exact Atlas domain. No timings or reference answers."""
from random import Random

WIDTH = 4096
DEFAULT_SEED = 2601287331


def input_pairs(seed=DEFAULT_SEED):
    if not isinstance(seed, int) or not 0 <= seed < 2**32:
        raise ValueError("Use an unsigned 32-bit seed")
    random = Random(seed)
    n = WIDTH
    draw = lambda: random.getrandbits(8)
    yield "zero", bytes(n), bytes(n)
    yield "full", bytes([255]) * n, bytes([255]) * n
    yield "independent", bytes(draw() for _ in range(n)), bytes(draw() for _ in range(n))
    ties = bytes(draw() for _ in range(n))
    yield "tied", ties, ties
    lengths = [1, 2, 7, 8, 15, 16, 31, 32, 63, 64, 127, 128, 255, 256, 257, 511]
    values = [0, 255, 127, 128, 63, 64, 15, 16, 1, 254, 129, 126, 32, 65, 159, 192]
    runs = bytearray()
    for i in range(3 * len(lengths)):
        runs.extend([values[i % len(values)]] * lengths[i % len(lengths)])
    x = bytes(runs[:n])
    yield "runs", x, x[-3:] + x[:-3]
    yield (
        "lattice",
        bytes((17 * x + 3 * y + x * y + 29 * (x == y)) % 256 for y in range(64) for x in range(64)),
        bytes((5 * x + 53 * y + 47 * (x + y == 63)) % 256 for y in range(64) for x in range(64)),
    )
    text = b'key,"a,b",A\r\n"unclosed\nrow",,z\rX\n' + bytes(
        [0, 31, 32, 63, 64, 65, 90, 91, 96, 97, 122, 123, 127, 128,
         191, 192, 193, 194, 223, 224, 239, 240, 244, 245, 255]
    )
    x = (text * (1 + n // len(text)))[:n - 1] + b'\r'
    yield "text", x, x[::-1]
    a = bytearray([127]) * n
    b = bytearray([128]) * n
    for j in [0, 3, 7, 8, 15, 16, 31, 32, 63, 64, 127, 128, 255, 256,
              511, 512, 1023, 1024, 2047, 2048, n - 2, n - 1]:
        a[j] = 255 if j % 2 else 0
        b[n - 1 - j] = draw()
    yield "interruptions", bytes(a), bytes(b)
