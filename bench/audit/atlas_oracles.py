"""Untimed checks of the Atlas problem statements.

No imports from the reference programs or language emitters. Some recurrent
systems deliberately retain their update order. Cross-checks in those
families constrain transcription and initial conditions, not the physics.
"""
from bisect import bisect_left
from collections import Counter
from heapq import heappop, heappush, nlargest
from itertools import accumulate, groupby
from math import fsum, hypot, sqrt
from statistics import median
import re

N = 4096


def statistics(a, b):
    # Counts and sufficient statistics on the original integer lattice avoid
    # dependence on the online mean's update sequence.
    freq = Counter(a)
    sa = sum(a)
    sb = sum(b)
    square = sum(v * v for v in a)
    cross = sum(i * j for i, j in zip(a, b))
    denominator = N * (N - 1) * 256**2
    return dict(
        total=sa,
        span=max(freq) - min(freq),
        sse=square + sum(v * v for v in b) - 2 * cross,
        mad=sum(abs(v - sa // N) * n for v, n in freq.items()),
        mode8=min(v for v, n in freq.items() if n == max(freq.values())),
        welford=(N * square - sa**2) / denominator,
        covariance=(N * cross - sa * sb) / denominator,
        weighted=cross / (256 * sb) if sb else 0.0,
        rms=sqrt(square / N) / 256,
        equalpairs=sum(n * (n - 1) // 2 for n in freq.values()),
    )


def bits(a, b):
    inverse = {i ^ (i >> 1): i for i in range(256)}
    spread = [sum(((v >> i) & 1) << (2 * i) for i in range(8)) for v in range(256)]
    binary = ['{:08b}'.format(i) for i in range(256)]
    little = ''.join(binary[v][::-1] for v in a)
    return dict(
        population=little.count('1'),
        parity=sum(v.bit_count() % 2 for v in a),
        gray=sum(map(inverse.get, a)),
        morton=sum(spread[v] for v in a) + 2 * sum(spread[v] for v in b),
        bitrun=max(map(len, bytes(v & 1 for v in a).split(b'\0'))),
        thresholdbits=sum((1 << (i % 8)) for i, v in enumerate(a) if v >= 128),
        backwards=sum(int(binary[v][::-1], 2) for v in a),
        hamming=sum((i ^ j).bit_count() for i, j in zip(a, b)),
        unique=len(set(a)),
        # The first seven within-byte edges do not count.
        transitions=sum(i != j for i, j in zip(little[7:], little[8:])),
    )


def ordering(a, b):
    ranked = lambda items, start:sum(i * v for i, v in enumerate(sorted(items), start))
    prefix = lambda values:list(accumulate([0] + [v % 4 for v in values[1:]]))
    increasing = prefix(a)
    merged = sorted(increasing[:2048] + prefix(b[:2048]))
    keys = set(a[:512])
    first = {v: a.index(v) for v in keys}
    return dict(
        insertion=sum(ranked(a[i:i + 64], 1) for i in range(0, N, 64)),
        counting=ranked(a, 1),
        shellsort=ranked(a[:1024], 0),
        lowerbound=sum(bisect_left(increasing, 24 * v) for v in b[:512]),
        merging=sum(v * (i % 64) for i, v in enumerate(merged)),
        partition=sum(v * (i % 32) for i, v in enumerate(sorted(a, key=lambda v: v >= 128))),
        topk=sum(nlargest(8, ((i << 8) + j for i, j in zip(a, b)))),
        nearest=sum(min(abs(v - q) for v in keys) for q in b[:128]),
        linearsearch=sum(first.get(q, 512) for q in b[:128]),
        knockout=max(range(N), key=lambda j: 3 * a[j] + b[j]),
    )


def text_cases(a, b):
    length = lambda it:sum(1 for _ in it)
    buckets = [v // 64 for v in a]
    sizes = [length(run) for _, run in groupby(buckets)]
    short = bytes(v for i, v in enumerate(a[:512]) for _ in range(b[i] % 8 + 1))
    byte_ranges = [1] * 128 + [0] * 66 + [2] * 30 + [3] * 16 + [4] * 5 + [0] * 11
    levels = [1 if i % 16 < 3 else -1 if i % 16 < 6 else 0 for i in a]
    walked = list(accumulate(levels, initial=0))
    depths = [level - floor for level, floor in zip(walked, accumulate(walked, min))]
    controls = bytes(i % 32 for i in a)
    chunks = bytes(i % 64 for i in a).split(b'"')
    words = re.findall(rb'[A-Za-z]+', bytes(i % 128 for i in a))
    return dict(
        runs=sum(2 * ((n + 254) // 255) for n in sizes),
        unpackruns=sum((i % 16) * v for i, v in enumerate(short)),
        delta=sum(n % 256 for n in accumulate(a)),
        leadbytes=sum(byte_ranges[v] for v in a),
        nesting=max(depths) * 4097 + depths[-1],
        linebreaks=max(map(len, controls.split(b'\n'))),
        uppercase=sum(a.upper()),
        crlf=sum(controls.replace(b'\r\n', b'\n').replace(b'\r', b'\n')),
        quoted=sum(c.count(b',') for c in chunks[::2]),
        words=len(words),
    )


def longest_increasing(values):
    tails = []
    for v in values:
        i = bisect_left(tails, v)
        if i == len(tails):
            tails.append(v)
        else:
            tails[i] = v
    return len(tails)


def distances(start, cost, near):
    queue = [(cost, start)]
    arrived = {}
    while queue:
        d, node = heappop(queue)
        if node in arrived:
            continue
        arrived[node] = d
        for other, weight in near(node):
            if other not in arrived:
                heappush(queue, (d + weight, other))
    return arrived


def graphs(a, b):
    from functools import lru_cache

    def grid(i):
        if i % 64 < 63:
            yield i + 1, a[i + 1]
        if i < 4032:
            yield i + 64, a[i + 64]

    def dense(i):
        return ((k, 1 + v) for k, v in enumerate(a[i * 32:(i + 1) * 32]))

    def sparse(i):
        return ((k, 1) for k, v in enumerate(a[i * 64:(i + 1) * 64]) if v < 19)

    edits = [[i + j for i in range(129)] for j in range(129)]
    for i, x in enumerate(a[:128], 1):
        for j, y in enumerate(b[:128], 1):
            edits[i][j] = min(edits[i - 1][j] + 1, edits[i][j - 1] + 1,
                            edits[i - 1][j - 1] + (x != y))
    # Hunt–Szymanski replaces the LCS recurrence with an index subsequence.
    positions = {v: [j for j in reversed(range(128)) if b[j] % 16 == v] for v in range(16)}
    matching = (j for v in a[:128] for j in positions[v % 16])

    values = [0] * 257
    for weight, value in zip(a[:96], b[:96]):
        k = 1 + weight % 32
        values = values[:k] + [max(x, y + value) for x, y in zip(values[k:], values)]

    # Each relaxation reads an immutable previous round.
    row = [0] + [1 + v for v in a[1:64]]
    while True:
        new = [min(row[j], min(d + a[64 * i + j] + 1 for i, d in enumerate(row))) for j in range(64)]
        if row == new:
            break
        row = new

    # Kruskal with explicit partitions tests the orientation of the upper triangle.
    tags = list(range(64))
    cost = 0
    for wt, i, j in sorted((a[64 * i + j], i, j) for i in range(64) for j in range(i + 1, 64)):
        p, q = tags[i], tags[j]
        if p != q:
            cost += wt
            tags = [p if v == q else v for v in tags]

    @lru_cache(maxsize=None)
    def chain(i, j):
        if i + 1 == j:
            return 0
        return min(chain(i, k) + chain(k, j) + (a[i] + 1) * (a[k] + 1) * (a[j] + 1) for k in range(i + 1, j))

    return dict(
        minpath=distances(0, a[0], grid)[N - 1],
        editdistance=edits[-1][-1], lcs=longest_increasing(matching),
        knapsack=values[-1], lis=longest_increasing(a[:256]),
        bfs=sum(distances(0, 0, sparse).values()),
        floyd=sum(sum(distances(i, 0, dense).values()) for i in range(32)),
        dijkstra=sum(row), prim=cost, chain=chain(0, 32),
    )


def image_cases(a, b):
    grid = [a[i:i + 64] for i in range(0, N, 64)]
    gaussian = sobel = cross = morph = 0
    for row in range(62):
        for col in range(62):
            v = grid[row][col:col + 3] + grid[row + 1][col:col + 3] + grid[row + 2][col:col + 3]
            gaussian += sum(p * k for p, k in zip(v, (1, 2, 1, 2, 4, 2, 1, 2, 1))) // 16
            for weights in [(-1, 0, 1, -2, 0, 2, -1, 0, 1), (-1, -2, -1, 0, 0, 0, 1, 2, 1)]:
                sobel += abs(sum(p * k for p, k in zip(v, weights)))
            cross += median([v[i] for i in (1, 3, 4, 5, 7)])
            morph += max(v) - min(v)
    # Gather contributions from already processed pixels, including floor
    # rounding of negative errors at each of the four taps.
    errors = [[0] * 64 for _ in range(64)]
    dither = 0
    for j in range(63):
        for i in range(1, 63):
            value = grid[j][i] + (7 * errors[j][i - 1]) // 16
            if j:
                up = errors[j - 1]
                value += up[i - 1] // 16 + (5 * up[i]) // 16 + (3 * up[i + 1]) // 16
            white = value >= 128
            dither += white
            errors[j][i] = value - 255 * white
    # Count how many of the 57 x 57 seven-cell boxes cover each coordinate.
    cover = [max(0, min(i + 6, 63) - max(7, i) + 1) for i in range(64)]
    freq = Counter(a)
    codes = {v: sum(n for k, n in freq.items() if k <= v) * 255 // N for v in freq}
    # The binary64 coefficients approximate 35/100 and 67/100.
    # This alternative uses the corresponding rational area weights.
    weighted = sum(grid[j][i] * (35 if i == 63 else 65 if i == 0 else 100)
                 * (67 if j == 63 else 33 if j == 0 else 100)
                 for j in range(64) for i in range(64))
    return dict(
        gaussian=gaussian, sobel=sobel, crossmedian=cross, morph=morph,
        composite=sum(v + round((u - v) * (i % 256) / 255) for i, (u, v) in enumerate(zip(a, b))),
        dither=dither,
        luma=sum((77 * r + 150 * g + 29 * b) // 256 for r, g, b in zip(a[::3], a[1::3], a[2::3])),
        summedarea=sum(cover[i] * cover[j] * grid[j][i] for i in range(64) for j in range(64)),
        equalize=sum(n * codes[v] for v, n in freq.items()),
        bilinear=weighted / (10000 * 256),
    )


def physical(a, b):
    x = [v / 256 for v in a]
    y = [v / 256 for v in b]
    # One evaluation per unordered pair, opposite increments on its endpoints.
    force = [0.0] * 96
    for i in range(96):
        for j in range(i):
            dx = x[j] - x[i]
            value = dx / (dx**2 + (y[j] - y[i])**2 + 0.001)**1.5
            force[i] += value
            force[j] -= value

    def swing(p, v):
        for _ in range(80):
            v += p * (p * p - 6) / 300
            p += v / 50
        return p

    def orbit(p):
        def f(q):
            return q * (1 - q)
        for _ in range(32):
            a = f(p)
            b = f(p + 0.015 * a)
            c = f(p + 0.015 * b)
            d = f(p + 0.03 * c)
            p += 0.005 * (a + 2 * (b + c) + d)
        return p

    def drop(h, v):
        for _ in range(96):
            v -= 0.016 * (9.81 + 0.15 * v * abs(v))
            h += 0.016 * v
            if h < 0:
                h, v = -h, -0.75 * v
        return h

    inside = [i for i in range(N) if 0 < i // 64 < 63 and 0 < i % 64 < 63]
    def neighbours(grid, i):
        return grid[i - 1] + grid[i + 1] + grid[i - 64] + grid[i + 64]

    # Every antidiagonal depends only on the two adjacent antidiagonals.
    # Top and left are already updated, bottom and right belong to the old sweep.
    order = sorted(inside, key=lambda i: i % 64 + i // 64)
    heat = x.copy()
    for _ in range(4):
        for i in order:
            heat[i] = neighbours(heat, i) * 0.25
    mass = sum(a)
    centroid = sum(u * v for u, v in zip(a, b))
    inertia = (mass * sum(u * v * v for u, v in zip(a, b)) - centroid**2) / (mass * 256**3) if mass else 0.
    return dict(
        spring=(0.9984 * sum(a) + 0.016 * sum(b)) / 256,
        verlet=fsum(1.911 * v - 0.935 * prev + 0.012 * (left + right)
                    for left, v, right, prev in zip(x, x[1:], x[2:], y[1:])),
        gravity=fsum(v * v for v in force),
        pendulum=fsum(map(swing, x[:128], y)),
        impulses=fsum(1.9 * (u - v) / (p + q + 2.56)
                      for p, q, u, v in zip(a, a[1:], b, b[1:]) if abs(p - q) <= 6 and u > v),
        wavegrid=fsum((1.4 * x[i] - y[i] + 0.15 * neighbours(x, i))**2 for i in inside),
        heat=fsum(heat), inertia=inertia,
        rk4=fsum(map(orbit, x[:256])), bounce=fsum(map(drop, x[:256], y)),
    )


def geometry(a, b):
    points = list(zip(a, b))
    voxels = {(i % 16, (i // 16) % 16, i // 256) for i, v in enumerate(a) if v >= 128}
    pairs = sum(((x + 1, y, z) in voxels) + ((x, y + 1, z) in voxels) + ((x, y, z + 1) in voxels)
              for x, y, z in voxels)
    cols = [0] * 256
    for i, v in enumerate(a):
        if v >= 236:
            cols[i % 256] = i // 256 + 1
    field = {(i % 16, (i // 16) % 16, i // 256): v for i, v in enumerate(a)}
    diff = 0
    for (x, y, z), v in field.items():
        if min(x, y, z) > 0 and max(x, y, z) < 15:
            other = sum(field[x + d, y, z] + field[x, y + d, z] + field[x, y, z + d] for d in (-1, 1))
            diff += abs(6 * v - other)
    depth = 0
    for key in set(a):
        prior = 256
        for p, q in points:
            if key == p and q < prior:
                depth += 1
                prior = q

    def capsule(p):
        x, y = p[0] / 256 - 0.18, p[1] / 256 - 0.32
        dot = 0.53 * x + 0.4 * y
        if dot <= 0:
            return hypot(x, y) - 0.07
        if dot >= 0.4409:
            return hypot(x - 0.53, y - 0.4) - 0.07
        return abs(0.4 * x - 0.53 * y) / sqrt(0.4409) - 0.07

    edges = list(zip(points[:64], points[1:64] + points[:1]))
    def inside(p):
        x, y = p
        crossings = 0
        for (u, v), (m, n) in edges:
            if (v > y) == (n > y):
                continue
            # Integer orientation avoids rounding when a point lies on an edge.
            det = (m - u) * (y - v) - (x - u) * (n - v)
            crossings += det * (n - v) > 0
        return crossings % 2

    return dict(
        boxes=sum(abs(p - u) <= 30 and abs(q - v) <= 46
                  for (p, q), (u, v) in zip(points, points[2048:])),
        disk=sum(hypot(p - 122, q - 139) <= 72 for p, q in points),
        capsule=fsum(map(capsule, points)),
        area=sum((p + u) * (v - q) for (p, q), (u, v) in zip(points, points[1:] + points[:1])) / (2 * 256**2),
        arclength=fsum(hypot(p - u, q - v) for (p, q), (u, v) in zip(points, points[1:])) / 256,
        faces=6 * len(voxels) - 2 * pairs, stencil=diff, skyline=sum(cols), depthbuffer=depth,
        polygon=sum(map(inside, points[64:192])),
    )


def products(a, b):
    dot = lambda x, y:sum(p * q for p, q in zip(x, y))
    rows = lambda data, n:[data[i:i + n] for i in range(0, len(data), n)]
    chunks = rows(a, 64)
    def normalize(row):
        scale = sqrt(dot(row, row) / 64 - (sum(row) / 64)**2 + 0.00001 * 256**2)
        return (dot(row, b) - sum(row) * sum(b[:64]) / 64) / (256 * scale)

    # Truncate after the same rounded scale as the problem contract.
    def quantize(row):
        radius = max(abs(n - 128) for n in row)
        scale = 127 / max(0.00001, radius / 256)
        return sum(int((v - 128) * scale / 256) for v in row)

    n = 1024
    x = sum(a[:n]) / 256
    y = sum(b[:n]) / 256
    xx = dot(a[:n], a) / 256**2
    xy = dot(a[:n], b) / 256**2
    slope = intercept = 0.
    for _ in range(12):
        slope, intercept = (
            slope - (slope * xx + intercept * x - xy) / 4000,
            intercept - (slope * x + intercept * n - y) / 4000,
        )
    centers = list(zip(a[:8], b[:8]))
    # Form each query-key score explicitly, bypassing the factored projection.
    keys = rows(a[:2048], 16)
    def attend(query):
        scores = [dot(query, k) for k in keys]
        return dot(scores, b) / (256 * (sum(scores) + 0.00001 * 256**2))
    # Squared Frobenius norm from Gram matrices without forming the product.
    first = list(zip(*rows(a[:1024], 32)))
    second = rows(b[:1024], 32)
    norm = sum(dot(p, q) * dot(u, v) for p, u in zip(first, second) for q, v in zip(first, second))
    return dict(
        matvec=dot([sum(col) for col in zip(*chunks)], b) / 256**2,
        matmul32=norm / 256**4, l2norm=sum(a) / sqrt(dot(a, a) + 0.00001 * 256**2),
        layernorm=fsum(map(normalize, chunks)),
        hardsigmoid=sum(min(1280, max(0, 9 * v - 512)) for v in a) / 1280,
        quant=sum(map(quantize, chunks)),
        gradient=slope + intercept,
        kmeans=sum(min((u - p)**2 + (v - q)**2 for p, q in centers)
                   for u, v in zip(a[8:1024], b[8:1024])) / 256**2,
        similarities=fsum(dot(i, j) / sqrt(dot(i, i) * dot(j, j) + 0.00001 * 256**4)
                          for i, j in zip(chunks, rows(b, 64))),
        linearattention=fsum(map(attend, rows(b[:2048], 16))),
    )


def signals(a, b):
    # Integer dot products are exact on the byte lattice.
    def dot(u, v):
        return sum(i * j for i, j in zip(u, v))

    prefix = list(accumulate(a, initial=0))
    scale = 1
    energy = 0.
    while scale < N:
        for i in range(0, N, 2 * scale):
            difference = 2 * prefix[i + scale] - prefix[i] - prefix[i + 2 * scale]
            energy += (difference / (256 * scale))**2
        scale *= 2
    high = [0.]
    for delta in (v - u for u, v in zip(a, a[1:])):
        high.append(0.98 * (delta / 256 + high[-1]))
    env = [0.]
    for distance in (abs(v - 128) / 256 for v in a):
        decay = 0.6 if distance > env[-1] else 0.98
        env.append(distance * (1 - decay) + env[-1] * decay)

    # Direct form with explicit input and output lags, instead of two delays.
    x = [0., 0.] + [v / 256 for v in a]
    y = [0., 0.]
    for i in range(2, len(x)):
        y.append(x[i] / 4 + x[i - 1] / 8 + x[i - 2] / 16 - 0.31 * y[-1] - 0.19 * y[-2])
    return dict(
        window=sum(sum(a[max(0, i - 31):i + 1]) // 32 for i in range(N)),
        fir=sum(dot(a[i:i + 8], b[:8][::-1])**2 for i in range(N - 7)) / 256**4,
        highpass=fsum(map(abs, high)),
        autocorr=sum(dot(a[lag:1024], a)**2 for lag in range(1, 33)) / 256**4,
        matched=max(dot(a[i:i + 64], b) for i in range(512)) / 256**2,
        haar=energy,
        peaks=sum(v > max(160, p, q) for p, v, q in zip(a, a[1:], a[2:])),
        envelope=fsum(env),
        saturator=fsum((v - 128) / (64 + abs(v - 128)) for v in a),
        biquad=fsum(v * v for v in y),
    )


def systems(a, b):
    def is_prime(n):
        return all(n % d for d in range(2, int(sqrt(n)) + 1))

    cache = sum(sum(1 for _ in groupby(v for v in a if v % 32 == slot)) for slot in range(32))
    times = 0
    jobs = [u + 1 for u in a[:128]]
    for i, length in enumerate(jobs):
        rounds = (length - 1) // 8
        times += sum(min(v, 8 * (rounds + (j <= i))) for j, v in enumerate(jobs))

    groups = [{i} for i in range(256)]
    for p, q in zip(a[:512], b):
        if groups[p] is not groups[q]:
            joined = groups[p] | groups[q]
            for i in joined:
                groups[i] = joined
    components = len({min(s) for s in groups})

    next_free = 0
    for v, j in zip(a, b):
        alignment = 2**(j % 8)
        next_free += (-next_free) % alignment + v + 1

    open_slots = {}
    collisions = 0
    for key in zip(a[:1536], b):
        start = (key[0] % 8) * 256 + key[1]
        tries = 0
        while True:
            slot = (start + tries) % 2048
            if open_slots.get(slot, key) == key:
                open_slots[slot] = key
                collisions += tries
                break
            tries += 1

    # Count sift distance before the library inserts the next key.
    heap = []
    steps = 0
    for key in a:
        i = len(heap) + 1
        while i > 1 and heap[i // 2 - 1] > key:
            i //= 2
            steps += 1
        heappush(heap, key)

    # Starts sort before ends for inclusive integer intervals.
    starts = sorted(a[:2048])
    ends = sorted(v + d for v, d in zip(a[:2048], b))
    peak = max(j + 1 - bisect_left(ends, v) for j, v in enumerate(starts))
    deficit = accepted = 0
    for v, refill in zip(a, b):
        deficit = max(0, deficit - refill // 2)
        if deficit + v <= 1024:
            deficit += v
            accepted += 1
    prefix = list(accumulate(a[:1024]))
    return dict(
        sieve=sum(is_prime(i) for i in range(2, 3800 + a[0])),
        cachemiss=cache, scheduler=times, fenwick=sum(prefix[4 * i] for i in b[:1024]),
        unions=components, arena=next_free, probing=collisions, heap=steps,
        intervals=peak, bucket=accepted,
    )


def simulations(a, b):
    live = {(i // 64, i % 64) for i in range(N) if a[i] % 2}
    counts = Counter((y + v, x + u) for y, x in live for v in (-1, 0, 1)
                   for u in (-1, 0, 1) if u or v)
    alive = sum((n == 3 or n == 2 and (y, x) in live)
              for (y, x), n in counts.items() if 0 < x < 63 and 0 < y < 63)
    # A site can receive grains from its top and left before its single visit.
    fell = set()
    for j in range(1, 63):
        for i in range(1, 63):
            k = j * 64 + i
            if a[k] % 8 + (k - 64 in fell) + (k - 1 in fell) >= 4:
                fell.add(k)

    stock = 340
    cost = 0
    for v in a:
        order = stock < 56
        stock += 200 * order - v % 64
        cost += 20 * order + max(-stock, 0) * 5 + max(stock, 0) // 16
        stock = max(0, stock)

    # Accumulate water conservation in exact units of one 25,600th.
    stored = 6400
    drained = 0
    for p, q in zip(a, b):
        stored = min(25600, stored + 12 * p)
        discharge = min(stored, 10 * q)
        stored -= discharge
        drained += discharge
    mask = (1 << 1024) - 1
    rotate = lambda n: ((n << 1) & mask) | (n >> 1023)
    cells = sum((v % 2) << i for i, v in enumerate(a[:1024]))
    moves = 0
    for _ in range(12):
        incoming = rotate(cells) & ~cells
        moves += incoming.bit_count()
        cells = (cells & ~((incoming >> 1) | ((incoming & 1) << 1023))) | incoming

    response = integral = previous = 0.
    energy = []
    for target in a:
        error = target / 256 - response
        integral = min(1., max(-1., error + integral))
        response += 0.20 * error - 0.03 * previous + 0.006 * integral
        previous = error
        energy.append(error * error)

    # Rasterize from parametric coordinates, rounding half-steps upward.
    raster = 0
    for u, v in zip(a[:256], b):
        length = max(u, v)
        for k in range(1, length + 1):
            raster += ((2 * k * u + length) // (2 * length)) ^ ((2 * k * v + length) // (2 * length))

    pending = set(range(1, 96))
    path = here = 0
    while pending:
        distance, here = min((abs(a[here] - a[i]) + abs(b[here] - b[i]), i) for i in pending)
        pending.remove(here)
        path += distance
    spaces = []
    for v in a[:384]:
        length = v % 128 + 1
        k = next((i for i, free in enumerate(spaces) if free >= length), len(spaces))
        if k == len(spaces):
            spaces.append(256)
        spaces[k] -= length
    return dict(
        lifecells=alive, sand=len(fell), inventory=cost,
        reservoir=(6400 + 12 * sum(a) - drained) / 25600,
        traffic=moves, pid=fsum(energy), bresenham=raster, tour=path,
        lifespan=sum(max(0, (144 - p + q + 15) // (q + 16)) for p, q in zip(a[:2048], b)),
        bins=len(spaces),
    )


def answers(a, b):
    if len(a) != N or len(b) != N:
        raise ValueError("Both inputs must contain exactly 4,096 bytes")
    a, b = bytes(a), bytes(b)
    result = {}
    for group in [statistics, bits, ordering, text_cases, graphs, image_cases, physical,
                  geometry, products, signals, systems, simulations]:
        row = group(a, b)
        if len(row) != 10 or result.keys() & row.keys():
            raise ValueError("Duplicate or missing independent calculation")
        result.update(row)
    return result
