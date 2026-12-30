#!/usr/bin/env python3
"""Draw the ground of Rover Rally: mud, snow, sand and ice.

    python3 tools/rover-soil.py web/rover-pack/files

Every picture is a square that repeats. Mud, snow and sand hold the slope of the
ground in red and green and its height in blue. Ice holds cracks in red, frost
in green and scratches in blue. The road shader adds the colours. Needs numpy
and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image

N = 1024


def cloud(seed, power, low=1, high=512, stretch=(1.0, 1.0)):
    """Smooth noise that repeats: a random spectrum with a given fall-off."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(N)[:, None] * N * stretch[1]
    fx = np.fft.rfftfreq(N)[None, :] * N * stretch[0]
    f = np.hypot(fx, fy)
    with np.errstate(divide="ignore"):
        size = np.where((f >= low) & (f <= high), f**-power, 0)
    phase = rng.uniform(0, 2 * np.pi, size.shape)
    picture = np.fft.irfft2(size * np.exp(1j * phase) * rng.normal(1, 0.3, size.shape), s=(N, N))
    return (picture - picture.mean()) / picture.std()


def cells(seed, count, jitter=0.9):
    """Distance to the nearest and second nearest point, and a random number of the nearest one."""
    rng = np.random.default_rng(seed)
    px = rng.uniform(0.5 - jitter / 2, 0.5 + jitter / 2, (count, count))
    py = rng.uniform(0.5 - jitter / 2, 0.5 + jitter / 2, (count, count))
    tag = rng.uniform(0, 1, (count, count))
    y, x = np.mgrid[0:N, 0:N] * (count / N)
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    first = np.full((N, N), 9.0)
    second = np.full((N, N), 9.0)
    name = np.zeros((N, N))
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx, cy = (ix + dx) % count, (iy + dy) % count
            d = np.hypot(ix + dx + px[cy, cx] - x, iy + dy + py[cy, cx] - y)
            near = d < first
            second = np.where(near, first, np.minimum(second, d))
            name = np.where(near, tag[cy, cx], name)
            first = np.where(near, d, first)
    return first, second, name


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bend(picture, dx, dy):
    """Move every point of a picture by a noise, to break straight shapes."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    x = (x + dx) % N
    y = (y + dy) % N
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    x1, y1 = (x0 + 1) % N, (y0 + 1) % N
    x0 %= N
    y0 %= N
    return (
        picture[y0, x0] * (1 - fx) * (1 - fy)
        + picture[y0, x1] * fx * (1 - fy)
        + picture[y1, x0] * (1 - fx) * fy
        + picture[y1, x1] * fx * fy
    )


def lumps(seed, count, lowest, size=(0.25, 0.55), warp=None):
    """Round clods of different size. `lowest` is the share of cells that stay empty."""
    first, _, name = cells(seed, count)
    radius = np.where(name > lowest, size[0] + (name - lowest) / (1 - lowest) * (size[1] - size[0]), 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        ball = np.sqrt(np.clip(1 - (first / np.maximum(radius, 1e-6)) ** 2, 0, 1)) * radius
    ball = np.where(radius > 0, ball, 0)
    return bend(ball, *warp) if warp else ball


def save(folder, name, red, green, blue, quality, size=N):
    rgb = np.stack([red, green, blue], -1)
    picture = Image.fromarray(np.uint8(np.clip(rgb, 0, 1) * 255 + 0.5), "RGB")
    if size < N:
        picture = picture.resize((size, size), Image.BOX)
    path = os.path.join(folder, name + ".webp")
    picture.save(path, quality=quality, method=6)
    print(name, os.path.getsize(path) // 1024, "KB")


def relief(folder, name, height, metres, quality=82, size=N):
    """height in metres on a square of `metres`."""
    step = metres / N
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * step)
    long = np.sqrt(1 + dx * dx + dy * dy)
    low, high = np.percentile(height, 0.5), np.percentile(height, 99.5)
    print(name, "height", round((high - low) * 1000, 1), "mm, slope", round(float(np.hypot(dx, dy).mean()), 3))
    save(folder, name, 0.5 - 0.5 * dx / long, 0.5 - 0.5 * dy / long, (height - low) / (high - low), quality, size)


def mud(folder):
    warp = (cloud(1, 1.6, 4) * 9, cloud(2, 1.6, 4) * 9)
    base = cloud(3, 1.75, 1, 90) * 0.0045
    churned = np.abs(cloud(4, 1.35, 5, 160))
    ridges = (1 - np.clip(churned, 0, 1.3) / 1.3) ** 2 * 0.0065
    big = lumps(5, 15, 0.45, (0.22, 0.6), warp) * 0.026
    mid = lumps(6, 38, 0.4, (0.2, 0.6), warp) * 0.012
    small = lumps(7, 96, 0.45, (0.2, 0.55)) * 0.0045
    where = smooth(-0.7, 0.9, cloud(8, 1.5, 1, 24))
    fine = cloud(9, 0.75, 60, 420) * 0.00045
    relief(folder, "mud", base + ridges * (0.4 + 0.6 * where) + (big + mid) * where + small * (0.3 + 0.7 * where) + fine, 2.2, 66)


def snow(folder):
    warp = (cloud(21, 1.7, 3) * 14, cloud(22, 1.7, 3) * 14)
    base = cloud(23, 1.9, 1, 60) * 0.006
    drift = bend(cloud(24, 1.5, 3, 90, (1.0, 2.6)), *warp) * 0.0018
    crumbs = lumps(25, 60, 0.72, (0.12, 0.5)) * 0.009
    tiny = lumps(26, 150, 0.55, (0.15, 0.5)) * 0.0024
    where = smooth(-0.2, 1.4, cloud(27, 1.5, 1, 20))
    fine = cloud(28, 0.55, 80, 500) * 0.0003
    relief(folder, "snow", base + drift + crumbs * where + tiny * (0.25 + 0.75 * where) + fine, 2.4, 86, 512)


def sand(folder):
    y, _ = np.mgrid[0:N, 0:N] / N
    bow = cloud(41, 1.9, 1, 14) * 0.045 + cloud(42, 1.6, 6, 60) * 0.006
    wave = ((y + bow) * 24) % 1.0
    # A ripple climbs slowly and drops on the lee side.
    ripple = np.where(wave < 0.68, wave / 0.68, (1 - wave) / 0.32)
    ripple = ripple * ripple * (3 - 2 * ripple)
    where = smooth(-1.1, 0.7, cloud(43, 1.6, 1, 12))
    base = cloud(44, 1.9, 1, 40) * 0.004
    pebbles = lumps(45, 74, 0.93, (0.15, 0.42)) * 0.014
    fine = cloud(46, 0.4, 100, 512) * 0.00026
    relief(folder, "sand", base + ripple * where * 0.0075 + pebbles + fine, 2.2, 86, 512)


def ice(folder):
    dx, dy = cloud(61, 1.8, 2) * 16, cloud(62, 1.8, 2) * 16
    crack = np.zeros((N, N))
    for seed, count, width, keep, power in ((63, 3, 0.012, 0.2, 1.0), (64, 6, 0.012, 0.52, 0.75), (65, 13, 0.014, 0.72, 0.5)):
        first, second, _ = cells(seed, count)
        line = 1 - smooth(0, width * count / 3, second - first)
        gaps = smooth(keep * 2 - 1, keep * 2 - 0.4, cloud(seed + 20, 1.5, 1, 18))
        crack = np.maximum(crack, bend(line, dx, dy) * gaps * power)
    glow = np.zeros((N, N))
    first, second, _ = cells(63, 3)
    glow = bend(1 - smooth(0, 0.16, second - first), dx, dy) * smooth(-1, 0.3, cloud(83, 1.5, 1, 18))
    red = np.clip(crack + glow * 0.22, 0, 1)
    frost = smooth(-1.1, 1.9, cloud(66, 1.5, 1, 200)) * 0.8 + 0.2 * smooth(-1, 2, cloud(67, 0.8, 30, 400))
    bubbles = lumps(68, 90, 0.9, (0.1, 0.35)) * 2.4 * smooth(0.1, 1.2, cloud(69, 1.6, 1, 10))
    rng = np.random.default_rng(70)
    scratch = np.zeros((N, N))
    for _ in range(130):
        x, y = rng.uniform(0, N, 2)
        a, size = rng.uniform(0, np.pi), rng.uniform(40, 260)
        turn = rng.normal(0, 0.0016)
        for t in np.arange(0, size, 0.6):
            x += np.cos(a) * 0.6
            y += np.sin(a) * 0.6
            a += turn * 0.6
            scratch[int(y) % N, int(x) % N] = max(scratch[int(y) % N, int(x) % N], min(1, 4 * t / size, 4 - 4 * t / size))
    save(folder, "ice", red, np.clip(frost + bubbles * 0.5, 0, 1), np.clip(scratch * 0.8 + bubbles * 0.3, 0, 1), 80)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "web/rover-pack/files"
    os.makedirs(out, exist_ok=True)
    for draw in (mud, snow, sand, ice):
        draw(out)
