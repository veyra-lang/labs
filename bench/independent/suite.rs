// The host lends each Wasm instance to exactly one synchronous call at a time.
type Words = [i32; 16384];
type Reals = [f32; 16384];
static mut A: Words = [0; 16384];
static mut E: Words = [0; 16384];
static mut X: Reals = [0.0; 16384];
static mut Y: Reals = [0.0; 16384];
static mut T: [u8; 16384] = [0; 16384];
static mut B: Words = [0; 16384];
static mut C: Words = [0; 16384];
static mut Z: Reals = [0.0; 16384];

macro_rules! plane {
    ($name:ident) => {
        unsafe { &mut *core::ptr::addr_of_mut!($name) }
    };
}

#[no_mangle]
pub extern "C" fn place(i: i32) -> *mut u8 {
    match i {
        0 => plane!(A).as_mut_ptr().cast(),
        1 => plane!(E).as_mut_ptr().cast(),
        2 => plane!(X).as_mut_ptr().cast(),
        3 => plane!(Y).as_mut_ptr().cast(),
        4 => plane!(T).as_mut_ptr(),
        5 => plane!(B).as_mut_ptr().cast(),
        6 => plane!(C).as_mut_ptr().cast(),
        7 => plane!(Z).as_mut_ptr().cast(),
        _ => core::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "C" fn task0() -> i32 {
    let (a, t, b) = (plane!(A), plane!(T), plane!(B));
    for i in 0..16384 {
        b[i] = 255.min((a[i] + 16384 + (t[i] & 127) as i32) >> 7);
    }
    b[0] + b[767] + b[16383]
}

#[no_mangle]
pub extern "C" fn task1() -> i32 {
    let (a, b) = (plane!(A), plane!(B));
    for row in 1..127 {
        for col in 1..127 {
            let p = row * 128 + col;
            let hi = a[p].max(a[p - 1].max(a[p + 1]).max(a[p - 128].max(a[p + 128])));
            let lo = a[p].min(a[p - 1].min(a[p + 1]).min(a[p - 128].min(a[p + 128])));
            b[p] = hi - lo;
        }
    }
    b[129] ^ b[529] ^ b[16254]
}

#[no_mangle]
pub extern "C" fn task2() -> i32 {
    let (a, t, b, c) = (plane!(A), plane!(T), plane!(B), plane!(C));
    b[..64].fill(0);
    c[..64].fill(0);
    for i in 0..16384 {
        let channel = (t[i] >> 2) as usize;
        b[channel] += a[i];
        c[channel] += 1;
    }
    b[3] ^ b[57] ^ c[31]
}

#[no_mangle]
pub extern "C" fn task3() -> i32 {
    let (a, e, t, b, c) = (plane!(A), plane!(E), plane!(T), plane!(B), plane!(C));
    let mut count = 0;
    for i in 0..16384 {
        if a[i] >= 0 && t[i] < 128 {
            b[count] = i as i32;
            c[count] = e[i];
            count += 1;
        }
    }
    count as i32
}

#[inline]
fn visit(b: &mut Words, c: &mut Words, t: &[u8; 16384], cell: usize, d: i32, tail: usize) -> usize {
    if b[cell] == 0 && t[cell] & 7 != 0 {
        b[cell] = d;
        c[tail] = cell as i32;
        tail + 1
    } else {
        tail
    }
}

#[no_mangle]
pub extern "C" fn task4() -> i32 {
    let (b, c, t) = (plane!(B), plane!(C), plane!(T));
    b[..9216].fill(0);
    b[0] = 1;
    c[0] = 0;
    let (mut head, mut tail) = (0, 1);
    while head < tail {
        let at = c[head] as usize;
        head += 1;
        let (d, col) = (b[at] + 1, at % 96);
        if col > 0 {
            tail = visit(b, c, t, at - 1, d, tail);
        }
        if col < 95 {
            tail = visit(b, c, t, at + 1, d, tail);
        }
        if at >= 96 {
            tail = visit(b, c, t, at - 96, d, tail);
        }
        if at < 9120 {
            tail = visit(b, c, t, at + 96, d, tail);
        }
    }
    tail as i32 + b[9215]
}

#[no_mangle]
pub extern "C" fn task5() -> i32 {
    let (a, b) = (plane!(A), plane!(B));
    let mut length = 0;
    for &key in a.iter() {
        let (mut low, mut high) = (0, length);
        while low < high {
            let mid = (low + high) >> 1;
            if b[mid] < key {
                low = mid + 1;
            } else {
                high = mid;
            }
        }
        b[low] = key;
        if low == length {
            length += 1;
        }
    }
    length as i32
}

#[no_mangle]
pub extern "C" fn task6() -> i32 {
    let (x, y, b, z) = (plane!(X), plane!(Y), plane!(B), plane!(Z));
    for i in 0..2048 {
        let mut best = 4096.0;
        let mut chosen = 0;
        for j in 0..16 {
            let dx = x[i] - x[2048 + j];
            let dy = y[i] - y[2048 + j];
            let d = dx * dx + dy * dy;
            if d < best {
                best = d;
                chosen = j as i32;
            }
        }
        b[i] = chosen;
        z[i] = best;
    }
    b[15] + b[2047]
}

#[no_mangle]
pub extern "C" fn task7() -> i32 {
    let (a, e, t) = (plane!(A), plane!(E), plane!(T));
    let mut count = 0;
    for i in 0..160 {
        for j in i + 1..160 {
            let span = t[i] as i32 + t[j] as i32;
            if (a[i] - a[j]).abs() <= 128 + span && (e[i] - e[j]).abs() <= 64 + span {
                count += 1;
            }
        }
    }
    count
}

#[no_mangle]
pub extern "C" fn task8() -> i32 {
    let (a, e, b, c) = (plane!(A), plane!(E), plane!(B), plane!(C));
    for lag in 0..8 {
        let mut sum: i64 = 0;
        for i in 0..2048 {
            sum += a[i] as i64 * e[i + lag] as i64;
        }
        b[lag] = sum as i32;
        c[lag] = (sum >> 32) as i32;
    }
    b[1] ^ c[5]
}

#[no_mangle]
pub extern "C" fn task9() -> f32 {
    let (x, y, z) = (plane!(X), plane!(Y), plane!(Z));
    let mut level = 0.0;
    for i in 0..16384 {
        let value = (x[i] - y[i]).abs();
        let speed = if value > level { 0.125 } else { 0.03125 };
        level += (value - level) * speed;
        z[i] = level;
    }
    level
}

#[no_mangle]
pub extern "C" fn task10() -> f32 {
    let (x, z) = (plane!(X), plane!(Z));
    for i in 2..16382 {
        z[i] = (x[i - 2] + x[i - 1] * 4.0 + x[i] * 6.0 + x[i + 1] * 4.0 + x[i + 2]) * 0.0625;
    }
    z[45] + z[16000]
}

#[no_mangle]
pub extern "C" fn task11() -> i32 {
    let (x, y, z) = (plane!(X), plane!(Y), plane!(Z));
    let mut count = 0;
    for i in 0..16384 {
        let u = x[i] - 16.0;
        let v = y[i] - 16.0;
        z[i] = u * 0.8 + v * 0.6;
        if u * 0.6 - v * 0.8 >= 0.0 {
            count += 1;
        }
    }
    count
}

#[no_mangle]
pub extern "C" fn task12() -> f32 {
    let (x, y, z) = (plane!(X), plane!(Y), plane!(Z));
    for row in 0..32 {
        for col in 0..32 {
            let mut sum = 0.0;
            for k in 0..32 {
                sum += x[row * 32 + k] * y[k * 32 + col];
            }
            z[row * 32 + col] = sum;
        }
    }
    z[0] + z[1023]
}

#[inline]
fn root(b: &mut Words, mut node: usize) -> usize {
    while b[node] as usize != node {
        b[node] = b[b[node] as usize];
        node = b[node] as usize;
    }
    node
}

#[no_mangle]
pub extern "C" fn task13() -> i32 {
    let (a, e, b) = (plane!(A), plane!(E), plane!(B));
    for i in 0..4096 {
        b[i] = i as i32;
    }
    let mut groups = 4096;
    for i in 0..16384 {
        let u = root(b, (a[i] & 4095) as usize);
        let v = root(b, (e[i] & 4095) as usize);
        if u != v {
            b[u.max(v)] = u.min(v) as i32;
            groups -= 1;
        }
    }
    groups
}

#[no_mangle]
pub extern "C" fn task14() -> i32 {
    let (t, b) = (plane!(T), plane!(B));
    let (mut escaped, mut quoted) = (false, false);
    let mut count = 0;
    for (i, &ch) in t.iter().enumerate() {
        if escaped {
            escaped = false;
        } else if quoted && ch == 92 {
            escaped = true;
        } else if ch == 34 {
            quoted = !quoted;
        } else if !quoted && ch == 44 {
            b[count] = i as i32;
            count += 1;
        }
    }
    count as i32
}

#[no_mangle]
pub extern "C" fn task15() -> i32 {
    let (a, e, b) = (plane!(A), plane!(E), plane!(B));
    let mut sum = 0;
    for i in 0..16384 {
        let n = (a[i] ^ e[i]).count_ones() as i32;
        b[i] = n;
        sum += n;
    }
    sum
}
