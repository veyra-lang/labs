#include <wasm_simd128.h>
#define N 131072
float x[N], y[N], vx[N], vy[N], hx[N], hy[N];

__attribute__((export_name("step"))) void step(float mx, float my, float gust) {
    v128_t wmx = wasm_f32x4_splat(mx), wmy = wasm_f32x4_splat(my);
    v128_t wgust = wasm_f32x4_splat(gust), soft = wasm_f32x4_splat(0.004f);
    v128_t pull = wasm_f32x4_splat(0.05f), turn = wasm_f32x4_splat(0.9f);
    v128_t drag = wasm_f32x4_splat(0.88f);
    for (int i = 0; i < N; i += 4) {
        v128_t px = wasm_v128_load(x + i), py = wasm_v128_load(y + i);
        v128_t dx = wasm_f32x4_sub(px, wmx), dy = wasm_f32x4_sub(py, wmy);
        v128_t near = wasm_f32x4_add(wasm_f32x4_mul(dx, dx), wasm_f32x4_mul(dy, dy));
        v128_t blow = wasm_f32x4_div(wgust, wasm_f32x4_add(near, soft));
        v128_t sx = wasm_f32x4_sub(dx, wasm_f32x4_mul(dy, turn));
        v128_t sy = wasm_f32x4_add(dy, wasm_f32x4_mul(dx, turn));
        v128_t ax = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(hx + i), px), pull);
        v128_t ay = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(hy + i), py), pull);
        v128_t nx = wasm_f32x4_add(wasm_v128_load(vx + i), ax);
        v128_t ny = wasm_f32x4_add(wasm_v128_load(vy + i), ay);
        nx = wasm_f32x4_mul(wasm_f32x4_add(nx, wasm_f32x4_mul(sx, blow)), drag);
        ny = wasm_f32x4_mul(wasm_f32x4_add(ny, wasm_f32x4_mul(sy, blow)), drag);
        wasm_v128_store(vx + i, nx);
        wasm_v128_store(vy + i, ny);
        wasm_v128_store(x + i, wasm_f32x4_add(px, nx));
        wasm_v128_store(y + i, wasm_f32x4_add(py, ny));
    }
}
