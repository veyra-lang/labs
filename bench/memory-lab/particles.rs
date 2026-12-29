// Linked into a single-threaded C runner or a standalone Wasm instance.
#![allow(static_mut_refs)]
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicI32, Ordering::Relaxed};

const LIMIT: usize = 1_048_600;
static NEW: AtomicI32 = AtomicI32::new(0);
static RESIZE: AtomicI32 = AtomicI32::new(0);
static RELEASE: AtomicI32 = AtomicI32::new(0);
static REQUEST: AtomicI32 = AtomicI32::new(0);

struct Meter;
unsafe impl GlobalAlloc for Meter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let p = System.alloc(layout);
        if !p.is_null() {
            NEW.fetch_add(1, Relaxed);
            REQUEST.fetch_add(layout.size() as i32, Relaxed);
        }
        p
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        let p = System.alloc_zeroed(layout);
        if !p.is_null() {
            NEW.fetch_add(1, Relaxed);
            REQUEST.fetch_add(layout.size() as i32, Relaxed);
        }
        p
    }
    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        let p = System.realloc(ptr, layout, size);
        if !p.is_null() {
            RESIZE.fetch_add(1, Relaxed);
            REQUEST.fetch_add(size as i32, Relaxed);
        }
        p
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        RELEASE.fetch_add(1, Relaxed);
        System.dealloc(ptr, layout)
    }
}
#[global_allocator]
static ALLOCATOR: Meter = Meter;
static mut POOL: Vec<i32> = Vec::new();
static mut USED: usize = 0;
static mut ACTIVE: bool = false;

fn acquire(pool: &mut Vec<i32>, needed: usize) {
    if needed <= pool.len() {
        return;
    }
    let next = needed.max(pool.len() * 2).max(8).min(LIMIT);
    pool.reserve_exact(next - pool.len());
    pool.resize(next, 0)
}

fn emit(p: &mut Vec<i32>, used: &mut usize, amount: i32, first: i32, life: i32) -> i32 {
    if amount < 0 || (amount as usize) > (LIMIT - *used) / 8 || life < 1 {
        return 0;
    }
    acquire(p, *used + amount as usize * 8);
    for i in 0..amount {
        let id = first + i;
        p[*used..*used + 8].copy_from_slice(&[
            id,
            (id * 197 + 31) & 65535,
            (id * 113 + 8191) & 65535,
            ((id * 43) & 1023) - 512,
            ((id * 61) & 1023) - 512,
            life,
            (id * 17 + 97) & 4095,
            (id * 131 + 171) & 65535,
        ]);
        *used += 8;
    }
    1
}
fn advance(p: &mut [i32], used: &mut usize, wind: i32, gravity: i32, tick: i32) {
    let mut write = 0;
    for k in (0..*used).step_by(8) {
        let ttl = p[k + 5] - 1;
        if ttl <= 0 {
            continue;
        }
        let id = p[k];
        let vx = p[k + 3] + wind + ((id + tick) & 3) - 1;
        let mut vy = p[k + 4] - gravity;
        let x = (p[k + 1] + vx) & 65535;
        let mut y = p[k + 2] + vy;
        if y < 0 {
            y = -y;
            vy = (-vy * 3) / 4;
        }
        if y > 65535 {
            y = 131070 - y;
            vy = -(vy * 3 / 4);
        }
        let energy = (p[k + 6] + (x & 63) + (y & 31)) & 4095;
        let colour = (p[k + 7] + energy + tick) & 65535;
        p[write..write + 8].copy_from_slice(&[id, x, y, vx, vy, ttl, energy, colour]);
        write += 8;
    }
    *used = write;
}

// The driver serializes every operation. No references escape the calls.
#[no_mangle]
pub unsafe extern "C" fn pool_op(op: i32, a: i32, b: i32, c: i32) -> i32 {
    for counter in [&NEW, &RESIZE, &RELEASE, &REQUEST] {
        counter.store(0, Relaxed);
    }
    match op {
        0 | 6 => (),
        1 => {
            ACTIVE = true;
            if cfg!(fixed) {
                acquire(&mut POOL, LIMIT)
            }
        }
        2 => return emit(&mut POOL, &mut USED, a, b, c),
        3 => advance(&mut POOL, &mut USED, a, b, c),
        4 => USED = 0,
        5 | 7 => {
            if cfg!(fixed) && op == 5 {
                POOL.fill(0)
            } else {
                POOL = Vec::new()
            }
            if op == 7 {
                ACTIVE = false
            }
            USED = 0;
        }
        _ => return -1,
    }
    1
}
#[no_mangle]
pub unsafe extern "C" fn pool_live() -> i32 {
    (USED / 8) as i32
}
#[no_mangle]
pub unsafe extern "C" fn pool_capacity() -> i32 {
    POOL.capacity() as i32
}
#[no_mangle]
pub unsafe extern "C" fn pool_fingerprint() -> i32 {
    let mut h: u32 = 16568;
    for value in &POOL[..USED] {
        h = (h.wrapping_mul(33) ^ (*value as u32)) & 0x7fffffff;
    }
    h as i32
}
#[no_mangle]
pub extern "C" fn pool_alloc() -> i32 {
    NEW.load(Relaxed)
}
#[no_mangle]
pub extern "C" fn pool_resize() -> i32 {
    RESIZE.load(Relaxed)
}
#[no_mangle]
pub extern "C" fn pool_free() -> i32 {
    RELEASE.load(Relaxed)
}
#[no_mangle]
pub extern "C" fn pool_requested() -> i32 {
    REQUEST.load(Relaxed)
}
#[no_mangle]
pub unsafe extern "C" fn pool_metadata() -> i32 {
    if ACTIVE {
        (std::mem::size_of::<Vec<i32>>() + std::mem::size_of::<usize>()) as i32
    } else {
        0
    }
}
#[no_mangle]
pub unsafe extern "C" fn pool_block() -> *mut i32 {
    if POOL.capacity() == 0 {
        std::ptr::null_mut()
    } else {
        POOL.as_mut_ptr()
    }
}
