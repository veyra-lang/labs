type Words = [i32; 16384];
type Reals = [f32; 16384];
static mut A: Words = [0; 16384];
static mut B: Words = [0; 16384];
static mut C: Words = [0; 16384];
static mut X: Reals = [0.0; 16384];
static mut Y: Reals = [0.0; 16384];
static mut Z: Reals = [0.0; 16384];
static mut T: [u8; 16384] = [0; 16384];

// One Wasm instance is called synchronously. Every borrow ends on return.
macro_rules! data {
    ($name:ident) => {
        unsafe { &mut *core::ptr::addr_of_mut!($name) }
    };
}

#[no_mangle]
pub extern "C" fn place(i: i32) -> *mut u8 {
    match i {
        0 => data!(A).as_mut_ptr().cast(),
        1 => data!(X).as_mut_ptr().cast(),
        2 => data!(Y).as_mut_ptr().cast(),
        3 => data!(T).as_mut_ptr(),
        4 => data!(B).as_mut_ptr().cast(),
        5 => data!(C).as_mut_ptr().cast(),
        _ => data!(Z).as_mut_ptr().cast(),
    }
}

#[no_mangle]
pub extern "C" fn task0() -> i32 {
    let (a, b, c, t) = (data!(A), data!(B), data!(C), data!(T));
    c[..16].fill(0);
    for &value in t.iter() {
        c[(value & 15) as usize] += 1;
    }
    let mut start = 0;
    for p in &mut c[..16] {
        let count = *p;
        *p = start;
        start += count;
    }
    for i in 0..16384 {
        let k = (t[i] & 15) as usize;
        b[c[k] as usize] = a[i];
        c[k] += 1;
    }
    b[0] ^ b[1234] ^ b[16383]
}

#[no_mangle]
pub extern "C" fn task1() -> i32 {
    let (a, b) = (data!(A), data!(B));
    for i in 0..128 {
        b[i] = a[i] & 255;
    }
    for row in 1..128 {
        for col in 0..128 {
            let i = row * 128 + col;
            let up = i - 128;
            let left = b[up - usize::from(col > 0)];
            let right = b[up + usize::from(col < 127)];
            b[i] = (a[i] & 255) + b[up].min(left.min(right));
        }
    }
    *b[16256..].iter().min().unwrap()
}

#[no_mangle]
pub extern "C" fn task2() -> i32 {
    let (a, t) = (data!(A), data!(T));
    let mut contacts = 0;
    for i in 0..192 {
        let px = a[i] & 1023;
        let py = (a[i] >> 10) & 1023;
        let radius = 16 + t[i] as i32;
        for j in i + 1..192 {
            let dx = (a[j] & 1023) - px;
            let dy = ((a[j] >> 10) & 1023) - py;
            let limit = radius + t[j] as i32;
            if dx * dx + dy * dy <= limit * limit {
                contacts += 1;
            }
        }
    }
    contacts
}

#[no_mangle]
pub extern "C" fn task3() -> f32 {
    let (x, y, z) = (data!(X), data!(Y), data!(Z));
    let mut estimate = 0.0;
    for i in 0..16384 {
        let delta = x[i] - y[i];
        estimate += (delta - estimate) * 0.0625;
        z[i] = estimate;
    }
    estimate
}

#[no_mangle]
pub extern "C" fn task4() -> i32 {
    let (a, t, b) = (data!(A), data!(T), data!(B));
    for i in 0..16384 {
        let k = (t[i] & 15) as i32;
        let back = 16 - k;
        let rb = ((a[i] & 0xff00ff) * k + 0x200080 * back) >> 4;
        let g = ((a[i] & 0x00ff00) * k + 0x004000 * back) >> 4;
        b[i] = (rb & 0xff00ff) | (g & 0x00ff00);
    }
    b[3] ^ b[8191]
}

#[no_mangle]
pub extern "C" fn task5() -> i32 {
    let (a, t, b) = (data!(A), data!(T), data!(B));
    b[..1024].fill(0);
    let mut granted = 0;
    for i in 0..16384 {
        let target = (a[i] & 1023) as usize;
        if i as i32 >= b[target] {
            granted += 1;
            b[target] = i as i32 + 16 + (t[i] as i32) * 3;
        }
    }
    granted
}

#[no_mangle]
pub extern "C" fn task6() -> f32 {
    let (x, z) = (data!(X), data!(Z));
    for row in 0..128 {
        let mut horizon = 0.0f32;
        for col in 0..128 {
            let i = row * 128 + col;
            horizon = if x[i] > horizon - 0.375 {
                x[i]
            } else {
                horizon - 0.375
            };
            z[i] = horizon - x[i];
        }
    }
    z[400] + z[16000]
}

#[no_mangle]
pub extern "C" fn task7() -> i32 {
    let t = data!(T);
    let mut best = 0;
    let mut streak = 0;
    let mut previous = 0;
    for &power in t.iter() {
        if power == 0 {
            streak = 0;
        } else if power < previous {
            streak = 1;
        } else {
            streak += 1;
        }
        previous = power;
        best = best.max(streak);
    }
    best
}

#[no_mangle]
pub extern "C" fn task8() -> f32 {
    let (x, y, z) = (data!(X), data!(Y), data!(Z));
    let ux = x[13] * 0.015625;
    let uy = y[31] * 0.015625;
    let cx = x[9];
    let cy = y[7];
    for i in 0..16384 {
        z[i] = (x[i] - cx) * ux + (y[i] - cy) * uy;
    }
    z[512] + z[4095]
}

#[no_mangle]
pub extern "C" fn task9() -> i32 {
    let (a, b) = (data!(A), data!(B));
    for row in 0..128 {
        let mut sum = 0;
        for col in 0..128 {
            let i = row * 128 + col;
            sum += a[i] & 255;
            b[i] = sum + if row == 0 { 0 } else { b[i - 128] };
        }
    }
    let mut peak = 0;
    for row in 8..128 {
        for col in 8..128 {
            let i = row * 128 + col;
            let size = b[i] - b[i - 8] - b[i - 1024] + b[i - 1032];
            peak = peak.max(size);
        }
    }
    peak
}

#[no_mangle]
pub extern "C" fn task10() -> i32 {
    let (a, b) = (data!(A), data!(B));
    b[..16].fill(-1);
    for &value in a.iter() {
        if value > b[15] {
            let mut j = 15;
            while j > 0 && b[j - 1] < value {
                b[j] = b[j - 1];
                j -= 1;
            }
            b[j] = value;
        }
    }
    b[0] - b[15]
}

#[no_mangle]
pub extern "C" fn task11() -> i32 {
    let (a, t) = (data!(A), data!(T));
    let mut total = 0u64;
    for i in 0..16384 {
        total += a[i] as u64 * ((t[i] & 15) as u64 + 1);
    }
    (total >> 32) as i32 ^ total as i32
}
