// The programs of suite.vey in Rust. Arrays are bounds checked, as usual.
#![allow(static_mut_refs)]
#![allow(clippy::needless_range_loop)]
type Ints = [i32; 16384];
type Reals = [f32; 16384];
static mut A: Ints = [0; 16384];
static mut B: Ints = [0; 16384];
static mut C: Ints = [0; 16384];
static mut D: Ints = [0; 16384];
static mut X: Reals = [0.0; 16384];
static mut Y: Reals = [0.0; 16384];
static mut Z: Reals = [0.0; 16384];
static mut W: Reals = [0.0; 16384];
static mut T: [u8; 16384] = [0; 16384];
static mut U: [u8; 32768] = [0; 32768];
macro_rules! g {
    ($n:ident) => {
        unsafe { &mut *core::ptr::addr_of_mut!($n) }
    };
}

#[no_mangle]
pub extern "C" fn place(i: i32) -> *mut u8 {
    match i {
        0 => g!(A).as_mut_ptr().cast(),
        1 => g!(X).as_mut_ptr().cast(),
        2 => g!(Y).as_mut_ptr().cast(),
        _ => g!(T).as_mut_ptr().cast(),
    }
}

#[no_mangle]
pub extern "C" fn task0() -> i32 {
    let (a, b, c) = (g!(A), g!(B), g!(C));
    let mut tail = 0usize;
    b.fill(0);
    for i in 0..24 {
        let at = (a[i] & 16383) as usize;
        b[at] = 24;
        c[tail] = at as i32;
        tail += 1;
    }
    let mut head = 0usize;
    while head < tail {
        let at = c[head & 16383] as usize;
        head += 1;
        let light = b[at] - 1;
        if light > 0 {
            let column = at & 127;
            let mut visit = |next: usize| {
                if (a[next] & 7) != 0 && b[next] < light {
                    b[next] = light;
                    c[tail & 16383] = next as i32;
                    tail += 1;
                }
            };
            if column > 0 {
                visit(at - 1);
            }
            if column < 127 {
                visit(at + 1);
            }
            if at >= 128 {
                visit(at - 128);
            }
            if at < 16256 {
                visit(at + 128);
            }
        }
    }
    b.iter().sum()
}

#[no_mangle]
pub extern "C" fn task1() -> f32 {
    let (x, z, w) = (g!(X), g!(Z), g!(W));
    for row in 0..128 {
        for column in 2..126 {
            let i = row * 128 + column;
            z[i] = x[i - 2] * 0.0625 + x[i - 1] * 0.25 + x[i] * 0.375 + x[i + 1] * 0.25 + x[i + 2] * 0.0625;
        }
    }
    for row in 2..126 {
        for column in 2..126 {
            let i = row * 128 + column;
            w[i] = z[i - 256] * 0.0625 + z[i - 128] * 0.25 + z[i] * 0.375 + z[i + 128] * 0.25 + z[i + 256] * 0.0625;
        }
    }
    w[4200] + w[9000]
}

#[no_mangle]
pub extern "C" fn task2() -> i32 {
    let (b, c, x, y) = (g!(B), g!(C), g!(X), g!(Y));
    b[..1024].fill(-1);
    for i in 0..2048 {
        let cell = ((y[i] as i32 & 31) * 32 + (x[i] as i32 & 31)) as usize;
        c[i] = b[cell];
        b[cell] = i as i32;
    }
    let mut hits = 0;
    for i in 0..2048usize {
        let column = x[i] as i32 & 31;
        let row = y[i] as i32 & 31;
        for r in (row - 1).max(0)..(row + 2).min(32) {
            for q in (column - 1).max(0)..(column + 2).min(32) {
                let mut j = b[(r * 32 + q) as usize];
                while j > i as i32 {
                    let dx = x[i] - x[j as usize];
                    let dy = y[i] - y[j as usize];
                    if dx * dx + dy * dy < 0.16 {
                        hits += 1;
                    }
                    j = c[j as usize];
                }
            }
        }
    }
    hits
}

// WebAssembly has these as single instructions.
#[inline(always)]
fn lower(p: f32, q: f32) -> f32 {
    if q < p { q } else { p }
}
#[inline(always)]
fn upper(p: f32, q: f32) -> f32 {
    if p < q { q } else { p }
}

#[no_mangle]
pub extern "C" fn task3() -> f32 {
    let (x, y) = (g!(X), g!(Y));
    let mut total = 0.0;
    for ray in 0..64 {
        let (ox, oy) = (x[ray], y[ray]);
        let ix = 1.0 / (x[ray + 64] - 15.9);
        let iy = 1.0 / (y[ray + 64] - 15.9);
        let mut best = 1000.0;
        for i in 0..256 {
            let left = (x[i + 512] - ox) * ix;
            let right = (x[i + 512] + 0.8 - ox) * ix;
            let top = (y[i + 512] - oy) * iy;
            let bottom = (y[i + 512] + 0.8 - oy) * iy;
            let enter = upper(lower(left, right), lower(top, bottom));
            let leave = lower(upper(left, right), upper(top, bottom));
            if enter <= leave && leave >= 0.0 && enter < best {
                best = enter;
            }
        }
        total += best;
    }
    total
}

#[no_mangle]
pub extern "C" fn task4() -> f32 {
    let (x, y, z, w) = (g!(X), g!(Y), g!(Z), g!(W));
    for i in 0..1024 {
        z[i] = i as f32 * 0.1 + x[i] * 0.01;
        w[i] = y[i] * 0.02;
    }
    for _ in 0..8 {
        for i in 0..1023 {
            let dx = z[i + 1] - z[i];
            let dy = w[i + 1] - w[i];
            let length = (dx * dx + dy * dy).sqrt() + 0.0001;
            let pull = (length - 0.1) / length * 0.5;
            z[i] += dx * pull;
            w[i] += dy * pull;
            z[i + 1] -= dx * pull;
            w[i + 1] -= dy * pull;
        }
    }
    z[512] + w[700]
}

#[no_mangle]
pub extern "C" fn task5() -> i32 {
    let (a, b, c) = (g!(A), g!(B), g!(C));
    for i in 0..16384 {
        b[i] = (a[i] >> 3) & 1;
    }
    let mut alive = 0;
    for row in 1..127 {
        for column in 1..127 {
            let i = row * 128 + column;
            let n = b[i - 129] + b[i - 128] + b[i - 127] + b[i - 1] + b[i + 1] + b[i + 127] + b[i + 128] + b[i + 129];
            c[i] = (n == 3 || (n == 2 && b[i] == 1)) as i32;
            alive += c[i];
        }
    }
    alive
}

fn corner(px: i32, py: i32) -> f32 {
    let mut h = px.wrapping_mul(374761393).wrapping_add(py.wrapping_mul(668265263));
    h = (h ^ ((h as u32) >> 13) as i32).wrapping_mul(1274126177);
    ((h ^ ((h as u32) >> 16) as i32) & 65535) as f32 * 0.000_015_258_789
}

#[no_mangle]
pub extern "C" fn task6() -> f32 {
    let z = g!(Z);
    let mut sum = 0.0;
    for row in 0..64usize {
        for column in 0..64usize {
            let (mut size, mut weight, mut value) = (0.125f32, 0.5f32, 0.0f32);
            for _ in 0..2 {
                let px = column as f32 * size;
                let py = row as f32 * size;
                let (gx, gy) = (px as i32, py as i32);
                let fx = px - gx as f32;
                let fy = py - gy as f32;
                let sx = fx * fx * (3.0 - 2.0 * fx);
                let sy = fy * fy * (3.0 - 2.0 * fy);
                let top = corner(gx, gy) * (1.0 - sx) + corner(gx + 1, gy) * sx;
                let low = corner(gx, gy + 1) * (1.0 - sx) + corner(gx + 1, gy + 1) * sx;
                value += (top * (1.0 - sy) + low * sy) * weight;
                size *= 2.0;
                weight *= 0.5;
            }
            z[row * 64 + column] = value;
            sum += value;
        }
    }
    sum
}

#[no_mangle]
pub extern "C" fn task7() -> f32 {
    let (x, z, w) = (g!(X), g!(Z), g!(W));
    for row in 1..127 {
        for column in 1..127 {
            let i = row * 128 + column;
            let dx = x[i - 1] - x[i + 1];
            let dy = x[i - 128] - x[i + 128];
            let scale = 1.0 / (dx * dx + dy * dy + 4.0).sqrt();
            z[i] = dx * scale;
            w[i] = dy * scale;
        }
    }
    z[5000] + w[7000]
}

#[no_mangle]
pub extern "C" fn task8() -> i32 {
    let (a, b, c, d) = (g!(A), g!(B), g!(C), g!(D));
    b[..4096].fill(1 << 28);
    b[0] = 0;
    c[0] = 0;
    d[0] = 0;
    let mut size = 1usize;
    while size > 0 {
        let cost = c[0];
        let at = d[0];
        size -= 1;
        let (last_cost, last_at) = (c[size], d[size]);
        let mut hole = 0;
        while hole * 2 + 1 < size {
            let mut child = hole * 2 + 1;
            if child + 1 < size && c[child + 1] < c[child] {
                child += 1;
            }
            if c[child] >= last_cost {
                break;
            }
            c[hole] = c[child];
            d[hole] = d[child];
            hole = child;
        }
        c[hole] = last_cost;
        d[hole] = last_at;
        if cost > b[at as usize] {
            continue;
        }
        for side in 0..4 {
            let column = (at & 63) + (side == 0) as i32 - (side == 1) as i32;
            let row = (at >> 6) + (side == 2) as i32 - (side == 3) as i32;
            if !(0..=63).contains(&column) || !(0..=63).contains(&row) {
                continue;
            }
            let next = row * 64 + column;
            let reach = cost + 1 + (a[next as usize] & 15);
            if reach < b[next as usize] {
                b[next as usize] = reach;
                let mut k = size;
                size += 1;
                while k > 0 && c[(k - 1) >> 1] > reach {
                    c[k] = c[(k - 1) >> 1];
                    d[k] = d[(k - 1) >> 1];
                    k = (k - 1) >> 1;
                }
                c[k] = reach;
                d[k] = next;
            }
        }
    }
    b[4095]
}

#[no_mangle]
pub extern "C" fn task9() -> f32 {
    let (x, y, z, w) = (g!(X), g!(Y), g!(Z), g!(W));
    let (c0, s0, c1, s1) = (0.96f32, 0.28f32, 0.6f32, 0.8f32);
    for i in 0..4096 {
        let (px, py) = (x[i], y[i]);
        let k = x[i + 4096] * 0.03125;
        let ax = px * c0 - py * s0 + 1.5;
        let ay = px * s0 + py * c0 - 0.5;
        let bx = px * c1 - py * s1 - 2.0;
        let by = px * s1 + py * c1 + 1.0;
        z[i] = ax + (bx - ax) * k;
        w[i] = ay + (by - ay) * k;
    }
    z[77] + w[3000]
}

#[no_mangle]
pub extern "C" fn task10() -> i32 {
    let (t, u) = (g!(T), g!(U));
    let mut out = 0usize;
    let mut i = 0usize;
    while i < 16384 {
        let v = t[i];
        let mut n = 1usize;
        while n < 255 && i + n < 16384 && t[i + n] == v {
            n += 1;
        }
        u[out] = n as u8;
        u[out + 1] = v;
        out += 2;
        i += n;
    }
    let mut at = 0i32;
    let mut sum = 0i32;
    for k in 0..out >> 1 {
        let n = u[k * 2] as i32;
        let v = u[k * 2 + 1] as i32;
        for _ in 0..n {
            sum = sum.wrapping_mul(31).wrapping_add(v);
        }
        at += n;
    }
    sum ^ at ^ out as i32
}

#[no_mangle]
pub extern "C" fn task11() -> i32 {
    let (d, t) = (g!(D), g!(T));
    for i in 0..256 {
        let mut v = i as u32;
        for _ in 0..8 {
            v = (v >> 1) ^ (0xEDB8_8320 & (v & 1).wrapping_neg());
        }
        d[i] = v as i32;
    }
    let mut crc = -1i32;
    for i in 0..16384 {
        crc = d[((crc ^ t[i] as i32) & 255) as usize] ^ ((crc as u32) >> 8) as i32;
    }
    crc ^ -1
}
