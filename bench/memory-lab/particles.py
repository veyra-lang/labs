"""A signed array keeps the particle layout comparable. Python integers used
by the arithmetic are separate objects and never count as retained slots."""
from array import array
import ctypes
import gc
import sys

LIMIT = 1048600
EMPTY = array('i')
ZERO = array('i', [0])
assert ZERO.itemsize == 4
fixed = sys.argv[1] == "fixed"
pool = EMPTY
used = 0


def acquire(n):
    global pool, requests, retired, requested
    if n <= len(pool):
        return
    room = min(LIMIT, max(8, n, len(pool) * 2))
    larger = ZERO * room
    if pool:
        memoryview(larger)[:used] = memoryview(pool)[:used]
        retired += 1
    pool = larger
    requests += 1
    requested += room * 4


def emit(amount, first, lifetime):
    global used
    if amount < 0 or amount > (LIMIT - used) // 8 or lifetime < 1:
        return 0
    acquire(used + 8 * amount)
    p = pool
    k = used
    for identity in range(first, first + amount):
        p[k] = identity
        p[k+1] = (identity*197+31) & 65535
        p[k+2] = (identity*113+8191) & 65535
        p[k+3] = ((identity*43) & 1023)-512
        p[k+4] = ((identity*61) & 1023)-512
        p[k+5] = lifetime
        p[k+6] = (identity*17+97) & 4095
        p[k+7] = (identity*131+171) & 65535
        k += 8
    used = k
    return 1


def advance(wind, gravity, tick):
    global used
    p = pool
    j = 0
    for k in range(0, used, 8):
        ttl = p[k+5]-1
        if ttl <= 0:
            continue
        identity = p[k]
        vx = p[k+3] + wind + ((identity+tick) & 3) - 1
        vy = p[k+4] - gravity
        x = (p[k+1] + vx) & 65535
        y = p[k+2] + vy
        if y < 0:
            y = -y
            vy = (-vy*3)//4
        if y > 65535:
            y = 131070-y
            vy = -(vy*3//4)
        energy = (p[k+6]+(x & 63)+(y & 31)) & 4095
        colour = (p[k+7]+energy+tick) & 65535
        p[j] = identity
        p[j+1] = x
        p[j+2] = y
        p[j+3] = vx
        p[j+4] = vy
        p[j+5] = ttl
        p[j+6] = energy
        p[j+7] = colour
        j += 8
    used = j


def fingerprint():
    h = 16568
    for word in memoryview(pool)[:used]:
        h = ((h*33) ^ word) & 2147483647
    return h


for row in sys.stdin:
    op, a, b, c = map(int, row.split())
    requests = retired = requested = 0
    ok = 1
    if op == 1:
        if fixed:
            acquire(LIMIT)
    elif op == 2:
        ok = emit(a, b, c)
    elif op == 3:
        advance(a, b, c)
    elif op == 4:
        used = 0
    elif op in (5, 7):
        used = 0
        if fixed and op == 5:
            ctypes.memset(pool.buffer_info()[0], 0, len(pool)*4)
        else:
            if pool:
                retired = 1
            pool = EMPTY
    elif op == 6:
        gc.collect()
    elif op != 0:
        raise ValueError("invalid operation")
    print(ok, used//8, len(pool), fingerprint(), requests, 0, retired, requested, -1,
          sys.getsizeof(pool), sys.getallocatedblocks(), -1, -1, flush=True)
