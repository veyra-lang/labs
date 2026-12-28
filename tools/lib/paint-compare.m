// Compare temporal drawing reuse with a second build that draws everything.
// Each pair receives the same board snapshot and the same pixel transform.
#import "drawing.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern void VGDirectRender(CGContextRef canvas, const vg_frame *frame);
extern void VGDirectSetReducedMotion(BOOL reduce);
static int w, h, n;
static uint64_t channels, aboveTwo, cumulative, changed;
static uint32_t worst, difference;
static CGContextRef canvas[2];
static void closeSurfaces(void) {
    if (canvas[0])
        CGContextRelease(canvas[0]);
    if (canvas[1])
        CGContextRelease(canvas[1]);
    canvas[0] = canvas[1] = NULL;
}
static void create(const vg_frame *f, double scale, double off) {
    closeSurfaces();
    w = (int)ceil(f->width * scale + off * 2);
    h = (int)ceil(f->height * scale + off * 2);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    for (int i = 0; i < 2; i++) {
        canvas[i] = CGBitmapContextCreate(NULL, w, h, 8, w * 4, space,
                                          kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
        if (!canvas[i])
            exit(2);
        CGContextTranslateCTM(canvas[i], off, h - off);
        CGContextScaleCTM(canvas[i], scale, -scale);
    }
    CGColorSpaceRelease(space);
}
static void compare(const vg_frame *f) {
    if (!f)
        exit(4);
    const size_t count = (size_t)w * h * 4;
    unsigned char *p = CGBitmapContextGetData(canvas[0]), *q = CGBitmapContextGetData(canvas[1]);
    memset(p, 15, count);
    memset(q, 15, count);
    VGDirectRender(canvas[0], f);
    VGRender(canvas[1], f);
    CGContextFlush(canvas[0]);
    CGContextFlush(canvas[1]);
    n++;
    channels += count;
    if (!memcmp(p, q, count))
        return;
    uint32_t delta = 0;
    uint64_t countChanged = 0;
    for (size_t i = 0; i < count; ++i) {
        uint32_t d = abs(p[i] - q[i]);
        if (!d)
            continue;
        countChanged++;
        if (d > delta)
            delta = d;
        if (d > 2)
            aboveTwo++;
        cumulative += d;
    }
    if (delta > worst) {
        fprintf(stderr, "%d x %d at step %d: %llu changed, peak %d\n", w, h, f->tick,
                (unsigned long long)countChanged, delta);
        worst = delta;
        difference = f->tick;
    }
    changed += countChanged;
}

int main(void) {
    @autoreleasepool {
        vg_game *game = vg_create();
        if (!game)
            return 3;
        const uint32_t length = vg_recorded_count();
        for (int pass = 0; pass < 4; pass++) {
            if (vg_reset(game))
                return 4;
            double scale = pass == 1 ? 2 : pass == 2 ? 1.31 : 1;
            double offset = pass == 2 ? .375 : 0;
            VGSetReducedMotion(pass == 3);
            VGDirectSetReducedMotion(pass == 3);
            const vg_frame *frame = vg_read(game);
            create(frame, scale, offset);
            compare(frame);
            int k = pass ? 18 : 180;
            uint32_t stride = (length + k - 1) / k;
            for (uint32_t i = 0; i < length; i++) {
                @autoreleasepool {
                    if (vg_step(game, vg_recorded_command(i)))
                        return 4;
                    if ((i + 1) % stride == 0 || i + 1 == length)
                        compare(vg_read(game));
                }
            }
            if (vg_verify(vg_read(game)))
                return 4;
            // Keep the cache alive across reset, including clock-dependent effects.
            if (vg_reset(game))
                return 4;
            compare(vg_read(game));
        }
        closeSurfaces();
        vg_free(game);
        printf("{\"frames\":%d,\"channels\":%llu,\"changed\":%llu,\"sum\":%llu,\"gt2\":%llu,"
               "\"peak\":%u,\"tick\":%u}\n",
               n, (unsigned long long)channels, (unsigned long long)changed,
               (unsigned long long)cumulative, (unsigned long long)aboveTwo, worst, difference);
    }
    return 0;
}
