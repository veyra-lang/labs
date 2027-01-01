/* Target-independent raster surface. One colour format, one set of controls
 * and one tick clock are shared by the Windows, Linux and capture paths. */
#include "board.h"
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <limits.h>
#include <errno.h>

typedef uint32_t Pixel;
typedef struct {
    float x, y, z;
} V3;
typedef struct {
    int kind, count, border;
    Pixel stroke;
    int style, asset;
    const char *text;
    float xy[128];
} Layer;
typedef struct {
    int index, digits;
    const char *label, *unit;
} Meter;
typedef struct {
    Pixel color;
    float duration;
    int count, kind;
} Effect;
typedef struct {
    unsigned offset;
    int width, height, wrapU, wrapV;
} Image;
typedef struct {
    int node, role, first, count;
    V3 origin;
    int texture, unlit, blend;
    float cutoff;
    V3 emissive;
} Part;
typedef struct {
    int kind;
    float height, width, depth;
    int framed;
    V3 x, y, z;
} NodeInfo;
typedef struct {
    int side, fixed, automatic;
    float width, yaw, pitch, zoom;
    V3 center;
    Pixel sky, horizon, sun, shade, surface, accent;
    int backdrop;
} Camera;
#include "art.h"

/* Mutable pixels and depth data belong to a single game instance. The
 * viewer supplies its own target, including optional desktop text strips. */
typedef struct {
    int width, height, total, top;
    float scale;
    Pixel *surface, *picture;
    float *depth, *lightMap;
    const unsigned char *art;
} DrawContext;

static inline float sat(float x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}
static inline int lo(float x, int max) {
    return !(x > 0) ? 0 : x >= max ? max : (int)x;
}
static inline int byte(float x) {
    return lo(x + .5f, 255);
}
static inline Pixel rgb3(float r, float g, float b) {
    return (Pixel)(byte(r) << 16 | byte(g) << 8 | byte(b));
}
static inline Pixel brighten(Pixel c, float light) {
    return rgb3(((c >> 16) & 255) * light, ((c >> 8) & 255) * light, (c & 255) * light);
}
static inline Pixel mix(Pixel base, Pixel tint, float a) {
    if (!(a > 0))
        return base;
    if (a >= 1)
        return tint;
    unsigned t = (unsigned)(a * 256), k = 256 - t;
    return (((base & 0xff00ff) * k + (tint & 0xff00ff) * t) >> 8 & 0xff00ff) |
           (((base & 0x00ff00) * k + (tint & 0x00ff00) * t) >> 8 & 0x00ff00);
}
static inline void dot2(const DrawContext *canvas, int x, int y, Pixel c, float a) {
    if ((unsigned)x < (unsigned)canvas->width && (unsigned)y < (unsigned)canvas->height) {
        Pixel *p = canvas->picture + y * canvas->width + x;
        *p = mix(*p, c, a);
    }
}
static inline unsigned noise(unsigned x) {
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    return x ^ (x >> 16);
}
static float wrap(float x, int mode) {
    if (mode == 10497)
        return x - floorf(x);
    if (mode == 33648)
        return 1 - fabsf(x - floorf(x * .5f) * 2 - 1);
    return sat(x);
}
static inline Pixel sample(const DrawContext *canvas, int index, float u, float v, float *alpha) {
    const Image *im = textures + index;
    int x = lo(wrap(u, im->wrapU) * im->width, im->width - 1);
    int y = lo(wrap(v, im->wrapV) * im->height, im->height - 1);
    const unsigned char *p = canvas->art + im->offset + 4 * ((size_t)y * im->width + x);
    *alpha = p[3] * (1.f / 255.f);
    return (unsigned)(p[0] << 16 | p[1] << 8 | p[2]);
}
/* Compact hand-drawn uppercase numerals and letters for portable status strips. */
static const unsigned char glyphs[][7] = {
    {14, 17, 19, 21, 25, 17, 14}, {4, 12, 4, 4, 4, 4, 14},      {14, 17, 1, 2, 4, 8, 31},
    {30, 1, 1, 14, 1, 1, 30},     {2, 6, 10, 18, 31, 2, 2},     {31, 16, 30, 1, 1, 17, 14},
    {6, 8, 16, 30, 17, 17, 14},   {31, 1, 2, 4, 8, 8, 8},       {14, 17, 17, 14, 17, 17, 14},
    {14, 17, 17, 15, 1, 2, 12},   {14, 17, 17, 31, 17, 17, 17}, {30, 17, 17, 30, 17, 17, 30},
    {15, 16, 16, 16, 16, 16, 15}, {30, 17, 17, 17, 17, 17, 30}, {31, 16, 16, 30, 16, 16, 31},
    {31, 16, 16, 30, 16, 16, 16}, {15, 16, 16, 23, 17, 17, 15}, {17, 17, 17, 31, 17, 17, 17},
    {14, 4, 4, 4, 4, 4, 14},      {7, 2, 2, 2, 2, 18, 12},      {17, 18, 20, 24, 20, 18, 17},
    {16, 16, 16, 16, 16, 16, 31}, {17, 27, 21, 17, 17, 17, 17}, {17, 25, 21, 19, 17, 17, 17},
    {14, 17, 17, 17, 17, 17, 14}, {30, 17, 17, 30, 16, 16, 16}, {14, 17, 17, 17, 21, 18, 13},
    {30, 17, 17, 30, 20, 18, 17}, {15, 16, 16, 14, 1, 1, 30},   {31, 4, 4, 4, 4, 4, 4},
    {17, 17, 17, 17, 17, 17, 14}, {17, 17, 17, 17, 17, 10, 4},  {17, 17, 17, 17, 21, 27, 17},
    {17, 17, 10, 4, 10, 17, 17},  {17, 17, 10, 4, 4, 4, 4},     {31, 1, 2, 4, 8, 16, 31},
    {0, 0, 0, 31, 0, 0, 0},       {0, 0, 0, 0, 0, 6, 6},        {1, 1, 2, 4, 8, 16, 16},
    {0, 12, 12, 0, 12, 12, 0},    {24, 25, 2, 4, 8, 19, 3},     {0, 0, 0, 0, 0, 4, 8},
    {14, 17, 1, 2, 4, 0, 4},      {0, 4, 4, 31, 4, 4, 0},       {0, 0, 0, 0, 0, 0, 0}};
static int glyph(unsigned c) {
    if (c >= '0' && c <= '9')
        return (int)c - '0';
    if (c >= 'a' && c <= 'z')
        c -= 32;
    if (c >= 'A' && c <= 'Z')
        return 10 + (int)c - 'A';
    const char *punct = "-./:%,?+ ";
    const char *match = strchr(punct, (int)c);
    return match ? 36 + (int)(match - punct) : 42;
}
static void label(const DrawContext *canvas, int x, int y, int size, Pixel color, const char *s, int right) {
    for (; *s && x + 5 * size <= right; s++) {
        if (((unsigned char)*s & 0xc0) == 0x80)
            continue;
        const unsigned char *rows = glyphs[glyph((unsigned char)*s)];
        for (int j = 0; j < 7 * size; j++)
            for (int i = 0; i < 5 * size; i++)
                if ((unsigned)(x + i) < (unsigned)canvas->width && (unsigned)(y + j) < (unsigned)canvas->total &&
                    (rows[j / size] & (16 >> (i / size))))
                    canvas->surface[(y + j) * canvas->width + x + i] = color;
        x += 6 * size;
    }
}
#ifdef VG_DESKTOP
static void hud(const DrawContext *canvas, const vg_frame *f, int paused) {
    const int base = HEADER + canvas->height;
    for (int j = 0; j < HEADER; j++)
        for (int x = 0; x < canvas->width; x++)
            canvas->surface[j * canvas->width + x] = mix(0x102032, 0x1f3842, (float)x / canvas->width);
    for (int i = 0; i < canvas->width * FOOTER; i++)
        canvas->surface[base * canvas->width + i] = 0x112230;
    const int nameWidth = canvas->width > 760 ? canvas->width / 3 : canvas->width / 4;
    label(canvas, 14, 14, 2, 0xf5f2e7, GAME_TITLE, nameWidth - 4);
    int available = canvas->width - nameWidth;
    for (int i = 0; i < METRIC_COUNT; i++) {
        const Meter *m = meters + i;
        int left = nameWidth + available * i / (METRIC_COUNT ? METRIC_COUNT : 1);
        int right = nameWidth + available * (i + 1) / (METRIC_COUNT ? METRIC_COUNT : 1);
        char value[96];
        snprintf(value, sizeof value, "%.*f%s", m->digits, f->values[m->index], m->unit);
        label(canvas, left, 6, 1, 0x94baba, m->label, right - 4);
        label(canvas, left, 19, 2, 0xffdb82, value, right - 4);
    }
    const char *prompt = f->result == VG_WON    ? "WON  /  R RESTART"
                         : f->result == VG_LOST ? "TRY AGAIN  /  R RESTART"
                         : paused               ? "PAUSED  /  ESC RESUME"
                                                : GAME_CONTROLS;
    label(canvas, 12, base + 11, 1, f->result ? 0xffdc73 : 0xbbd8e6, prompt, canvas->width - 130);
    label(canvas, canvas->width - 124, base + 11, 1, 0xe4faf5, "ESC PAUSE  R RESET", canvas->width - 4);
    if (paused || f->result) {
        const char *text = f->result == VG_WON    ? "YOU WON"
                           : f->result == VG_LOST ? "TRY AGAIN"
                                                  : "PAUSED";
        int wide = (int)strlen(text) * 18 + 60;
        for (int y = canvas->height / 2 - 39; y < canvas->height / 2 + 39; y++)
            for (int x = canvas->width / 2 - wide / 2; x < canvas->width / 2 + wide / 2; x++) {
                Pixel color = abs(y - canvas->height / 2) >= 37 ? 0xffda73 : 0x102234;
                dot2(canvas, x, y, color, .92f);
            }
        label(canvas, canvas->width / 2 - ((int)strlen(text) * 18 - 3) / 2, HEADER + canvas->height / 2 - 19, 3, 0xffdd85, text, canvas->width);
        const char *next = paused ? "ESC TO RESUME" : "R TO RESTART";
        label(canvas, canvas->width / 2 - (int)strlen(next) * 3, HEADER + canvas->height / 2 + 11, 1, 0xc0ece1, next, canvas->width);
    }
}
#endif
