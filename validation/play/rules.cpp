// Independent implementation of Engine's 2D starter. Keep the observable
// columns in manifest order. The host snapshots these words between calls.
#include <stdint.h>

namespace {
constexpr float dt = 1.f / 60;
constexpr int gather = 0, bite = 1, flutter = 2;
struct Game {
    int32_t tick, objects, count;
    uint32_t night;
    float x, y, vx, vy, heading, span, blink;
    int32_t pollen, lives, left, outcome, rest, safe;
    int32_t tag[128];
    float ox[128], oy[128], w[128], h[128], radius[128], angle[128], value[128];
    int32_t when[128], kind[128];
    float ex[128], ey[128], ev[128], edx[128], edy[128];
    float mx[3], my[3], turn[3];
    float bx[3], by[3], dx[3], dy[3], size[3];
};
static_assert(sizeof(Game) == 1961 * 4);
Game g;

float square(float x) { return x * x; }
float mix(float x, float y, float t) { return x + (y - x) * t; }
float clamp(float x, float low, float high) { return x < low ? low : x > high ? high : x; }
float wave(int tick, int n) { return __builtin_fabsf(float(tick % n) / float(n) * 4.f - 2.f) - 1.f; }
float draw() {
    g.night = g.night * 747796405u - 1403630843u;
    const uint32_t s = g.night;
    const uint32_t x = ((s >> ((s >> 28) + 4)) ^ s) * 277803737u;
    return float(((x >> 22) ^ x) >> 8) * (1.f/16777216);
}
void emit(int kind, float x, float y) {
    const int i = g.count & 127;
    g.when[i] = g.tick;
    g.kind[i] = kind;
    g.ex[i] = x;
    g.ey[i] = y;
    g.ev[i] = 1.f;
    g.edx[i] = g.edy[i] = 0.f;
    ++g.count;
}
bool clear(float x, float y) {
    for (int j = 0; j < g.objects; ++j) {
        if (square(x - g.ox[j]) + square(y - g.oy[j]) < square(g.radius[j] + 26.f))
            return false;
    }
    return true;
}
bool far(int i) {
    if (square(g.mx[i] - g.x) + square(g.my[i] - g.y) < square(120.f)) return false;
    for (int j = 0; j < 3; ++j) {
        if (j != i && square(g.mx[i] - g.mx[j]) + square(g.my[i] - g.my[j]) < square(90.f))
            return false;
    }
    return true;
}
void plant(int i) {
    for (int n = 0; n < 40; ++n) {
        g.mx[i] = mix(60.f, 900.f, draw());
        g.my[i] = mix(70.f, 490.f, draw());
        if (clear(g.mx[i], g.my[i]) && far(i)) return;
    }
}
void fly(int command) {
    float x = float((command & 2) != 0) - float((command & 1) != 0);
    float y = float((command & 8) != 0) - float((command & 4) != 0);
    if (g.rest > 0) --g.rest;
    const bool burst = g.rest == 0 && (x != 0.f || y != 0.f) && (command & 16);
    if (burst) {
        g.rest = 60;
        if (g.safe < 20) g.safe = 20;
        emit(flutter, g.x, g.y);
    }
    const float len = __builtin_sqrtf(x*x + y*y);
    if (len > 1.f) {
        x /= len;
        y /= len;
    }
    x *= 215.f;
    y *= 215.f;
    if (burst) {
        g.vx = x * 3.f;
        g.vy = y * 3.f;
    }
    const float pull = g.rest > 45 ? .05f : .16f;
    g.vx = mix(g.vx, x, pull);
    g.vy = mix(g.vy, y, pull);
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    for (int i = 0; i < g.objects; ++i) {
        const float ax = g.x - g.ox[i], ay = g.y - g.oy[i];
        const float limit = g.radius[i] + 12.f;
        const float d = ax*ax + ay*ay;
        if (d < limit * limit && d > .01f) {
            const float push = limit / __builtin_sqrtf(d);
            g.x = g.ox[i] + ax * push;
            g.y = g.oy[i] + ay * push;
        }
    }
    g.x = clamp(g.x, 20.f, 940.f);
    g.y = clamp(g.y, 20.f, 520.f);
    g.heading = mix(g.heading, g.vx/215.f * .5f, .2f);
    g.span = 40.f + 14.f * wave(g.tick, 10);
}
void hunt(int i) {
    float x = g.x - g.bx[i], y = g.y - g.by[i];
    const float r = __builtin_sqrtf(x*x + y*y);
    const float d = r < 1.f ? 1.f : r;
    x /= d;
    y /= d;
    for (int j = 0; j < 3; ++j) {
        const float ax = g.bx[i] - g.bx[j], ay = g.by[i] - g.by[j];
        const float a = ax*ax + ay*ay;
        if (i != j && a < square(80.f) && a > .01f) {
            x += ax/a * 30.f;
            y += ay/a * 30.f;
        }
    }
    const float rate = 112.f * (1.f + .25f * float(i));
    g.dx[i] = mix(g.dx[i], x * rate, .03f);
    g.dy[i] = mix(g.dy[i], y * rate, .03f);
    g.bx[i] += g.dx[i] * dt;
    g.by[i] += g.dy[i] * dt;
    g.size[i] = 56.f + 12.f * wave(g.tick + i*5, 16);
    if (!g.safe && square(g.bx[i] - g.x) + square(g.by[i] - g.y) < square(24.f)) {
        --g.lives;
        g.safe = 120;
        emit(bite, g.x, g.y);
        if (!g.lives) g.outcome = 2;
    }
}
}

extern "C" const void *observe() { return &g; }
extern "C" void restart() {
    g = {};
    g.night = 42;
    g.objects = 5;
    constexpr float bush[][3] = {
        {220,150,46}, {470,275,62}, {735,140,50}, {250,400,54}, {720,400,44}
    };
    for (int i = 0; i < g.objects; ++i) {
        g.tag[i] = 1;
        g.ox[i] = bush[i][0];
        g.oy[i] = bush[i][1];
        g.w[i] = g.h[i] = 1.f;
        g.radius[i] = bush[i][2];
    }
    g.x = 480.f;
    g.y = 450.f;
    g.span = 48.f;
    g.blink = 1.f;
    g.lives = 3;
    g.left = 45;
    g.safe = 60;
    for (int i = 0; i < 3; ++i) plant(i);
    for (int i = 0; i < 3; ++i) {
        g.bx[i] = 160.f + 320.f * float(i);
        g.by[i] = 90.f;
        g.size[i] = 64.f;
    }
}
extern "C" void step(int32_t command) {
    if (g.outcome == 1 || g.outcome == 2) return;
    ++g.tick;
    if (g.safe > 0) --g.safe;
    fly(command);
    for (int i = 0; i < 3; ++i) hunt(i);
    for (int i = 0; i < 3; ++i) {
        g.turn[i] += .6f * dt;
        if (square(g.mx[i] - g.x) + square(g.my[i] - g.y) < square(30.f)) {
            ++g.pollen;
            emit(gather, g.mx[i], g.my[i]);
            plant(i);
        }
    }
    g.blink = g.safe && g.tick % 10 < 5 ? .45f : 1.f;
    g.left = 45 - g.tick/60;
    if (!g.outcome && g.pollen >= 12) g.outcome = 1;
    if (!g.outcome && g.left <= 0) g.outcome = 2;
}
