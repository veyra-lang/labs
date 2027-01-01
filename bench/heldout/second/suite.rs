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

fn sift(b: &mut [i32], start: usize) {
    let size = b.len();
    let value = b[start];
    let mut at = start;
    while at * 2 + 1 < size {
        let mut child = at * 2 + 1;
        if child + 1 < size && b[child + 1] > b[child] {
            child += 1;
        }
        if b[child] <= value {
            break;
        }
        b[at] = b[child];
        at = child;
    }
    b[at] = value;
}

#[no_mangle]
pub extern "C" fn task0() -> i32 {
    let (a, b) = (g!(A), g!(B));
    b[..4096].copy_from_slice(&a[..4096]);
    for i in (0..2048).rev() {
        sift(&mut b[..4096], i);
    }
    for last in (1..4096).rev() {
        b.swap(0, last);
        sift(&mut b[..last], 0);
    }
    b[0] ^ (b[1000] * 3) ^ b[4095]
}

#[no_mangle]
pub extern "C" fn task1() -> f32 {
    let (x, y, z, w) = (g!(X), g!(Y), g!(Z), g!(W));
    for i in 0..256 {
        let (px, py) = (x[i], y[i]);
        let (mut ax, mut ay, mut seen) = (0.0f32, 0.0f32, 0);
        for j in 0..256 {
            let dx = x[j] - px;
            let dy = y[j] - py;
            if dx * dx + dy * dy < 64.0 {
                ax += dx;
                ay += dy;
                seen += 1;
            }
        }
        z[i] = ax / seen as f32;
        w[i] = ay / seen as f32;
    }
    z[7] + w[200]
}

#[no_mangle]
pub extern "C" fn task2() -> f32 {
    let (x, w) = (g!(X), g!(W));
    let (mut p, mut q, mut r, mut s) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
    for (out, &sample) in w.iter_mut().zip(x.iter()) {
        let first = sample * 0.0675 + p;
        p = sample * 0.1349 + first * 1.143 + q;
        q = sample * 0.0675 - first * 0.4128;
        let second = first * 0.0675 + r;
        r = first * 0.1349 + second * 1.143 + s;
        s = first * 0.0675 - second * 0.4128;
        *out = second;
    }
    w[5000] + w[16383]
}

#[no_mangle]
pub extern "C" fn task3() -> i32 {
    let mut sum = 0;
    for row in 0..96 {
        for column in 0..96 {
            let mut u = (column - 48) as f32 * 0.03125;
            let mut v = (row - 48) as f32 * 0.03125;
            let mut n = 0;
            while n < 48 && u * u + v * v < 4.0 {
                let next = u * u - v * v - 0.745;
                v = 2.0 * u * v + 0.113;
                u = next;
                n += 1;
            }
            sum += n;
        }
    }
    sum
}

#[no_mangle]
pub extern "C" fn task4() -> f32 {
    let (x, y, z, w) = (g!(X), g!(Y), g!(Z), g!(W));
    let m: [f32; 10] = core::array::from_fn(|k| x[8200 + k] * 0.1);
    for i in 0..4096 {
        let (px, py, pz) = (x[i], y[i], x[i + 4096]);
        let scale = 1.0 / (px * m[8] + py * m[9] + pz + 1.0);
        z[i] = (px * m[0] + py * m[1] + pz * m[2] + m[3]) * scale;
        w[i] = (px * m[4] + py * m[5] + pz * m[6] + m[7]) * scale;
    }
    z[77] + w[4000]
}

fn find(c: &mut Ints, i: usize) -> usize {
    let mut at = i;
    while c[at] != at as i32 {
        c[at] = c[c[at] as usize];
        at = c[at] as usize;
    }
    at
}

fn join(c: &mut Ints, i: usize, j: usize) {
    let p = find(c, i);
    let q = find(c, j);
    if p != q {
        c[p.max(q)] = p.min(q) as i32;
    }
}

#[no_mangle]
pub extern "C" fn task5() -> i32 {
    let (a, c) = (g!(A), g!(C));
    for i in 0..16384 {
        c[i] = i as i32;
    }
    for i in 0..16384 {
        if (a[i] & 1) != 0 {
            if (i & 127) > 0 && (a[i - 1] & 1) != 0 {
                join(c, i, i - 1);
            }
            if i >= 128 && (a[i - 128] & 1) != 0 {
                join(c, i, i - 128);
            }
        }
    }
    let mut islands = 0;
    for i in 0..16384 {
        if (a[i] & 1) != 0 && c[i] == i as i32 {
            islands += 1;
        }
    }
    islands
}

#[no_mangle]
pub extern "C" fn task6() -> i32 {
    let (d, t) = (g!(D), g!(T));
    for j in 0..257 {
        d[j] = j as i32;
    }
    for i in 1..257 {
        let mut corner = d[0];
        d[0] = i as i32;
        let letter = t[i - 1];
        for j in 1..257 {
            let above = d[j];
            let change = if letter == t[511 + j] { 0 } else { 1 };
            d[j] = (above + 1).min(d[j - 1] + 1).min(corner + change);
            corner = above;
        }
    }
    d[256]
}

fn probe(b: &Ints, key: i32) -> usize {
    let mut slot = ((key as u32).wrapping_mul(0x9e3779b1) >> 18) as usize & 16383;
    while b[slot] != -1 && b[slot] != key {
        slot = (slot + 1) & 16383;
    }
    slot
}

#[no_mangle]
pub extern "C" fn task7() -> i32 {
    let (a, b, d) = (g!(A), g!(B), g!(D));
    b.fill(-1);
    for i in 0..8192 {
        let key = a[i];
        let slot = probe(b, key);
        b[slot] = key;
        d[slot] = i as i32;
    }
    let mut sum = 0i32;
    for i in 4096..12288 {
        let key = a[i];
        let slot = probe(b, key);
        if b[slot] == key {
            sum = sum.wrapping_add(d[slot]);
        }
    }
    sum
}

#[no_mangle]
pub extern "C" fn task8() -> i32 {
    let (d, x, y, z) = (g!(D), g!(X), g!(Y), g!(Z));
    z.fill(1000.0);
    d.fill(0);
    for i in 0..64 {
        let (ax, ay) = (x[i] * 4.0, y[i] * 4.0);
        let (bx, by) = (ax + x[i + 64] - 16.0, ay + y[i + 64] - 16.0);
        let (cx, cy) = (ax + x[i + 128] - 16.0, ay + y[i + 128] - 16.0);
        let area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if area * area > 1.0 {
            let turn = 1.0 / area;
            let left = (ax.min(bx).min(cx) as i32).max(0) as usize;
            let right = (ax.max(bx).max(cx) as i32 + 1).min(128).max(0) as usize;
            let top = (ay.min(by).min(cy) as i32).max(0) as usize;
            let bottom = (ay.max(by).max(cy) as i32 + 1).min(128).max(0) as usize;
            for row in top..bottom {
                for column in left..right {
                    let px = column as i32 as f32 + 0.5;
                    let py = row as i32 as f32 + 0.5;
                    let u = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * turn;
                    let v = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * turn;
                    let s = 1.0 - u - v;
                    if u >= 0.0 && v >= 0.0 && s >= 0.0 {
                        let depth = u * x[i + 192] + v * x[i + 256] + s * x[i + 320];
                        let at = row * 128 + column;
                        if depth < z[at] {
                            z[at] = depth;
                            d[at] = i as i32 + 1;
                        }
                    }
                }
            }
        }
    }
    d.iter().sum()
}

fn tie(z: &mut Reals, w: &mut Reals, i: usize, j: usize) {
    let dx = z[j] - z[i];
    let dy = w[j] - w[i];
    let far = (dx * dx + dy * dy).sqrt() + 0.0001;
    let pull = (far - 1.0) / far * 0.5;
    z[i] += dx * pull;
    w[i] += dy * pull;
    z[j] -= dx * pull;
    w[j] -= dy * pull;
}

#[no_mangle]
pub extern "C" fn task9() -> f32 {
    let (x, y, z, w) = (g!(X), g!(Y), g!(Z), g!(W));
    for i in 0..2048 {
        z[i] = (i & 63) as i32 as f32 + x[i] * 0.02;
        w[i] = (i >> 6) as i32 as f32 + y[i] * 0.02;
    }
    for _ in 0..4 {
        for row in 0..32 {
            for column in 0..63 {
                tie(z, w, row * 64 + column, row * 64 + column + 1);
            }
        }
        for row in 0..31 {
            for column in 0..64 {
                tie(z, w, row * 64 + column, row * 64 + column + 64);
            }
        }
    }
    z[1000] + w[2000]
}

#[no_mangle]
pub extern "C" fn task10() -> i32 {
    let (d, t) = (g!(D), g!(T));
    d[..1024].fill(0);
    let (mut hash, mut length, mut words) = (5381i32, 0, 0);
    for &letter in t.iter() {
        if letter < 4 {
            if length > 0 {
                d[(hash & 1023) as usize] += 1;
                words += 1;
            }
            hash = 5381;
            length = 0;
        } else {
            hash = hash.wrapping_mul(33) ^ letter as i32;
            length += 1;
        }
    }
    let mut most = 0;
    for i in 0..1024 {
        most = most.max(d[i]);
    }
    words * 1000 + most
}

#[no_mangle]
pub extern "C" fn task11() -> f32 {
    let (x, y) = (g!(X), g!(Y));
    let mut total = 0.0f32;
    for row in 0..32 {
        for column in 0..64 {
            let u = (column - 32) as f32 * 0.03125;
            let v = (16 - row) as f32 * 0.03125;
            let k = 1.0 / (u * u + v * v + 1.0).sqrt();
            let mut far = 0.0f32;
            for _ in 0..32 {
                let px = u * k * far;
                let py = v * k * far + 1.0;
                let pz = k * far;
                let mut near = py;
                for ball in 0..6 {
                    let dx = px - x[ball] * 0.25 + 4.0;
                    let dy = py - 1.0;
                    let dz = pz - y[ball] * 0.25 - 3.0;
                    let gap = (dx * dx + dy * dy + dz * dz).sqrt() - 0.8;
                    if gap < near {
                        near = gap;
                    }
                }
                if near < 0.001 || far > 20.0 {
                    break;
                }
                far += near;
            }
            total += far;
        }
    }
    total
}
