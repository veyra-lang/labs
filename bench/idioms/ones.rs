// Four Rust implementations in the same Wasm module. One host writes
// precisely 4096 words, then calls these functions without concurrent writes.
use core::arch::wasm32::*;

const N: usize = 4096;
static mut INPUT: [i32; N] = [0; N];

#[no_mangle]
pub extern "C" fn input() -> *mut i32 {
    core::ptr::addr_of_mut!(INPUT).cast()
}

#[no_mangle]
pub unsafe extern "C" fn scan() -> u32 {
    let words = &*core::ptr::addr_of!(INPUT);
    let mut total = 0;
    for &value in words {
        let mut word = value;
        while word != 0 {
            word &= word.wrapping_sub(1);
            total += 1;
        }
    }
    total
}

#[no_mangle]
pub unsafe extern "C" fn idiom() -> u32 {
    let words = &*core::ptr::addr_of!(INPUT);
    words.iter().map(|word| word.count_ones()).sum()
}

#[no_mangle]
pub unsafe extern "C" fn packed() -> u32 {
    let ptr = input().cast::<v128>();
    let mut total = u32x4_splat(0);
    // Each byte holds at most 8 * 16 = 128. Widen before accumulating
    // another block. v128_load accepts an unaligned address.
    for block in 0..N / 64 {
        let mut a = u8x16_splat(0);
        let mut b = a;
        let mut c = a;
        let mut d = a;
        for offset in 0..4 {
            let base = ptr.add(block * 16 + offset * 4);
            a = u8x16_add(a, u8x16_popcnt(v128_load(base)));
            b = u8x16_add(b, u8x16_popcnt(v128_load(base.add(1))));
            c = u8x16_add(c, u8x16_popcnt(v128_load(base.add(2))));
            d = u8x16_add(d, u8x16_popcnt(v128_load(base.add(3))));
        }
        let bytes = u8x16_add(u8x16_add(a, b), u8x16_add(c, d));
        let words = u16x8_extadd_pairwise_u8x16(bytes);
        total = u32x4_add(total, u32x4_extadd_pairwise_u16x8(words));
    }
    u32x4_extract_lane::<0>(total)
        + u32x4_extract_lane::<1>(total)
        + u32x4_extract_lane::<2>(total)
        + u32x4_extract_lane::<3>(total)
}

// Explicit constant offsets remove the inner loop. This is intentionally a
// separate entry, so the shorter hand-vectorised version stays in the chart.
#[no_mangle]
pub unsafe extern "C" fn unrolled() -> u32 {
    let ptr = input().cast::<v128>();
    let mut total = u32x4_splat(0);
    for block in 0..N / 64 {
        let base = ptr.add(block * 16);
        macro_rules! bits {
            ($i:expr) => {
                u8x16_popcnt(v128_load(base.add($i)))
            };
        }
        macro_rules! four {
            ($i:expr) => {
                u8x16_add(
                    u8x16_add(bits!($i), bits!($i + 1)),
                    u8x16_add(bits!($i + 2), bits!($i + 3)),
                )
            };
        }
        let bytes = u8x16_add(
            u8x16_add(four!(0), four!(4)),
            u8x16_add(four!(8), four!(12)),
        );
        let sums = u32x4_extadd_pairwise_u16x8(u16x8_extadd_pairwise_u8x16(bytes));
        total = u32x4_add(total, sums);
    }
    u32x4_extract_lane::<0>(total)
        + u32x4_extract_lane::<1>(total)
        + u32x4_extract_lane::<2>(total)
        + u32x4_extract_lane::<3>(total)
}
