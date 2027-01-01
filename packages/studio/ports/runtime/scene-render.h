/* Orthographic software renderer for the same vertex stream and articulated
 * pivots as the Metal player. Projection and pose are derived from one tick.
 * No graphics API or JavaScript runtime is needed to render a replay. */
#include <float.h>
typedef struct {
    V3 x, y, z;
} Basis;
typedef struct {
    V3 center, right, up, eye;
    float scale;
    int w, h;
} View;
typedef struct {
    V3 p, n;
    float u, v;
    unsigned char rgba[4];
    uint32_t part;
} Vertex;
typedef struct {
    V3 screen, shadow;
    float u, v, r, g, b, a;
} Point;
_Static_assert(sizeof(Vertex) == 40, "Expected 40-byte Studio vertex records");
enum { SHADOW = 480 };
static inline V3 plus(V3 a, V3 b) {
    return (V3){a.x + b.x, a.y + b.y, a.z + b.z};
}
static inline V3 minus(V3 a, V3 b) {
    return (V3){a.x - b.x, a.y - b.y, a.z - b.z};
}
static inline V3 times(V3 a, float t) {
    return (V3){a.x * t, a.y * t, a.z * t};
}
static inline float dot3(V3 a, V3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
static inline V3 cross3(V3 a, V3 b) {
    return (V3){a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
static inline V3 unit(V3 a) {
    return times(a, 1 / sqrtf(fmaxf(.000001f, dot3(a, a))));
}
static inline V3 rotate(Basis m, V3 p) {
    return plus(plus(times(m.x, p.x), times(m.y, p.y)), times(m.z, p.z));
}
static Basis turn(float x, float y, float z) {
    float sx = sinf(x), sy = sinf(y), sz = sinf(z), cx = cosf(x), cy = cosf(y), cz = cosf(z);
    return (Basis){{cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz},
                   {-cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz},
                   {sy, -sx * cy, cx * cy}};
}
static Basis compose(Basis a, Basis b) {
    return (Basis){rotate(a, b.x), rotate(a, b.y), rotate(a, b.z)};
}
static inline V3 projection(View view, V3 p) {
    V3 t = minus(p, view.center);
    return (V3){view.w * .5f + dot3(t, view.right) * view.scale,
                view.h * .5f - dot3(t, view.up) * view.scale, dot3(t, view.eye)};
}
static float shadowFactor(const DrawContext *canvas, float x, float y, float z) {
    if (!(x >= 1 && x < SHADOW - 1 && y >= 1 && y < SHADOW - 1))
        return 1;
    int j = (int)y, i = (int)x, k = i + j * SHADOW;
    z += .154f;
    float fraction = (canvas->lightMap[k] > z) + (canvas->lightMap[k + 1] > z) + (canvas->lightMap[k + SHADOW] > z) +
                     (canvas->lightMap[k + SHADOW + 1] > z);
    return 1 - fraction * .095f;
}
static void triangle(const DrawContext *canvas, const Part *part, Point a, Point b, Point c, int shadow) {
    V3 p = shadow ? a.shadow : a.screen, q = shadow ? b.shadow : b.screen,
       r = shadow ? c.shadow : c.screen;
    float dx = q.x - p.x, dy = q.y - p.y, ex = r.x - p.x, ey = r.y - p.y;
    float area = dx * ey - dy * ex;
    if (!(fabsf(area) > .0001f))
        return;
    int width = shadow ? SHADOW : canvas->width, height = shadow ? SHADOW : canvas->height;
    int x0 = lo(fminf(p.x, fminf(q.x, r.x)), width),
        x1 = lo(fmaxf(p.x, fmaxf(q.x, r.x)) + 1, width);
    int y0 = lo(fminf(p.y, fminf(q.y, r.y)), height),
        y1 = lo(fmaxf(p.y, fmaxf(q.y, r.y)) + 1, height);
    if (x1 <= x0 || y1 <= y0)
        return;
    const float inv = 1 / area;
    float *zBuffer = shadow ? canvas->lightMap : canvas->depth;
    for (int y = y0; y < y1; y++)
        for (int x = x0; x < x1; x++) {
            float ux = x + .5f - p.x, uy = y + .5f - p.y;
            float l = (ux * ey - uy * ex) * inv, m = (dx * uy - dy * ux) * inv, n = 1 - l - m;
            if (l < -.00001f || m < -.00001f || n < -.00001f)
                continue;
            float z = p.z * n + q.z * l + r.z * m;
            int idx = y * width + x;
            if (z < zBuffer[idx])
                continue;
#define INTERP(k) (n * a.k + l * b.k + m * c.k)
            float alpha = INTERP(a), op = 1;
            Pixel tex = 0xffffff;
            if (part->texture >= 0) {
                tex = sample(canvas, part->texture, INTERP(u), INTERP(v), &op);
                alpha *= op;
            }
            if (alpha < part->cutoff || alpha <= 0)
                continue;
            if (shadow) {
                if (alpha > .49f)
                    zBuffer[idx] = z;
                continue;
            }
            float light = part->unlit
                              ? 1
                              : shadowFactor(canvas, INTERP(shadow.x), INTERP(shadow.y), INTERP(shadow.z));
            Pixel color = rgb3(INTERP(r) * light * ((tex >> 16) & 255) / 255,
                               INTERP(g) * light * ((tex >> 8) & 255) / 255,
                               INTERP(b) * light * (tex & 255) / 255);
            float haze = sat((-z - 9) * .026f) * .80f;
            color = mix(color, camera.horizon, haze);
            canvas->picture[idx] = mix(canvas->picture[idx], color, alpha);
            if (!part->blend)
                zBuffer[idx] = z;
#undef INTERP
        }
}
static void sea(const DrawContext *canvas, const View *view, const vg_frame *frame, float t) {
    /* Intersect camera rays with the playfield's mean water level. This also
     * clips the lower parts of the islands, which extend below the sea. */
    int wet = camera.backdrop == 0 && !camera.side && view->eye.y > .01f;
    struct Bank {
        float x, z, rx, rz;
    } banks[18];
    int count = 0;
    for (int k = 0; k < frame->nodeCount && count < 18; k++) {
        vg_node n = frame->nodes[k];
        NodeInfo info = objects[k];
        if (!n.enabled || info.kind != 3)
            continue;
        V3 half = {info.width * .5f, info.height * .5f, info.depth * .5f};
        V3 center = {n.x, n.y - half.y, n.z};
        if (info.framed) {
            center = minus((V3){n.x, n.y, n.z}, times(info.y, half.y));
            V3 a = times(info.x, half.x), b = times(info.y, half.y), c = times(info.z, half.z);
            half = (V3){fabsf(a.x) + fabsf(b.x) + fabsf(c.x),
                        fabsf(a.y) + fabsf(b.y) + fabsf(c.y),
                        fabsf(a.z) + fabsf(b.z) + fabsf(c.z)};
        }
        if (center.y - half.y <= -1.9f)
            banks[count++] = (struct Bank){center.x, center.z, half.x + .05f, half.z + .05f};
    }
    for (int y = 0; y < canvas->height; y++) {
        float f = (float)y / canvas->height;
        Pixel row = mix(camera.sky, camera.horizon, sat(f * 1.6f));
        V3 anchor = plus(view->center, times(view->up, (canvas->height * .5f - y) / view->scale));
        float distance = wet ? (-1.98f - anchor.y) / view->eye.y : -FLT_MAX;
        if (wet)
            anchor = plus(anchor, times(view->eye, distance));
        for (int x = 0; x < canvas->width; x++) {
            int index = y * canvas->width + x;
            canvas->depth[index] = distance;
            if (!wet) {
                float dx = (float)x / canvas->width - .76f, dy = f - .21f;
                float glow = sat(1 - 5 * (dx * dx + dy * dy));
                Pixel c = mix(row, camera.sun, glow * glow * .23f);
                if (camera.backdrop == 0 && f > .78f)
                    c = mix(camera.surface, camera.accent, (1 - f) * 1.6f);
                canvas->picture[index] = c;
                continue;
            }
            V3 point = plus(anchor, times(view->right, (x - .5f * canvas->width) / view->scale));
            float nearest = 100;
            for (int i = 0; i < count; i++) {
                float a = fmaxf(0, fabsf(point.x - banks[i].x) - banks[i].rx),
                      b = fmaxf(0, fabsf(point.z - banks[i].z) - banks[i].rz);
                nearest = fminf(nearest, a * a + b * b);
            }
            float shore = sqrtf(nearest);
            float strength = .13f + .27f * sat(1 - shore * .7f) + .21f * (1.f - f);
            float wave = fabsf(shore - .16f - .048f * sinf(point.x * 5 + point.z * 9 + t * 2.6f));
            float foam = sat(1 - wave * 14);
            float u = point.x * 1.5f + .14f * t, v = point.z * 4 + .1f * sinf(point.x * 2 + t);
            float du = u - floorf(u) - .5f, dv = v - floorf(v) - .5f;
            unsigned seed = noise((unsigned)(int)floorf(fmodf(u, 65536.f)) +
                                  131u * (unsigned)(int)floorf(fmodf(v, 65536.f)));
            if ((seed & 7u) == 0 && du * du + 16 * dv * dv < .14f)
                strength += .24f + .16f * sinf(t * 2 + (seed & 255));
            Pixel c = mix(camera.surface, camera.accent, strength);
            c = mix(c, 0xecfff5, .76f * foam);
            c = mix(c, camera.horizon, sat((-distance - 6) * .035f) * .8f);
            canvas->picture[index] = c;
        }
    }
}
static int pose(const vg_frame *f, const Part *p, float t, V3 player, Basis body, float stride,
                float speed, Basis *axes, V3 *origin) {
    const double *s = f->values;
    V3 pivot = p->origin;
    *axes = turn(0, 0, 0);
    if (p->node < 0) {
        if (camera.side)
            return 0;
        if (p->role == 10)
            pivot.y += .32f + .06f * sinf(t * 1.3f);
        *origin = pivot;
        return 1;
    }
    vg_node node = f->nodes[p->node];
    if (!node.enabled)
        return 0;
    NodeInfo info = objects[p->node];
    V3 world = info.kind == 1 ? player : (V3){node.x, node.y, node.z};
    if (p->role >= 1 && p->role <= 4) {
        world = plus(player, (V3){0, .054f * fabsf(stride) - .025f, 0});
        *axes = body;
        if (p->role == 2 || p->role == 3) {
            float step = p->role == 2 ? stride : -stride;
            pivot.y = .11f + fmaxf(0, step) * .115f;
            pivot.z = step * .148f;
        }
        if (p->role == 4)
            *axes =
                compose(body, turn(-.46f + sinf(t * 9) * .13f + fminf(.48f, speed * .1f), 0, 0));
        if (p->role != 1)
            pivot = rotate(body, pivot);
    } else if (p->role == 5) {
        *axes = turn(0, camera.yaw + sinf(t * 2.35f + p->node) * .76f, 0);
        pivot.y = info.height * .53f + .105f * sinf(t * 3 + p->node);
    } else if (p->role == 6) {
        *axes = turn(0, .27f + sinf(t * 4 + p->node) * .3f, 0);
        pivot.y = info.height * (s[13] == p->node ? .91f : .71f);
    } else if (p->role == 7) {
        if (s[1] != s[2])
            return 0;
        *axes = turn(0, camera.yaw, t * .75f);
    } else if (p->role == 8)
        *axes = turn(0, 0, -t * 2.7f);
    if (info.kind == 2 && node.active)
        axes->y = times(axes->y, .25f);
    if (info.framed) {
        Basis basis = {info.x, info.y, info.z};
        pivot = rotate(basis, pivot);
        *axes = compose(basis, *axes);
    }
    *origin = plus(world, pivot);
    return 1;
}
static void paint(const DrawContext *canvas, const vg_frame *f) {
    float t = (float)f->tick / f->hz;
    const double *v = f->values;
    V3 player = {v[5], v[6], v[7]};
    V3 aim =
        camera.fixed ? camera.center : (V3){player.x, fmaxf(-1, .72f * player.y + .85f), player.z};
    V3 eye = {sinf(camera.yaw) * cosf(camera.pitch), sinf(camera.pitch),
              cosf(camera.yaw) * cosf(camera.pitch)};
    V3 right = {cosf(camera.yaw), 0, -sinf(camera.yaw)};
    float halfWidth = (camera.automatic ? fminf(camera.width, 16) : camera.width) * .5f;
    float halfHeight =
        fmaxf(camera.automatic ? 3.5f : 3.75f, halfWidth * (float)canvas->height / canvas->width) / camera.zoom;
    View view = {aim, right, cross3(eye, right), eye, .5f * canvas->height / halfHeight, canvas->width, canvas->height};
    V3 light = unit((V3){-11, 18, 8}), east = unit(cross3((V3){0, 1, 0}, light));
    View sun = {
        aim,    east,  cross3(light, east), light, SHADOW / fmaxf(22, 3.34f * halfHeight * canvas->width / canvas->height),
        SHADOW, SHADOW};
    float speed = hypotf(v[8], v[10]);
    float stride = v[11] ? sinf(f->tick * .16f) * fminf(1, speed * .25f) : .25f;
    Basis face = turn(0, speed > .12f ? atan2f(v[8], v[10]) : 1.13f, 0);
    Basis body = compose(face, turn(fminf(.026f * speed, .24f), 0, sinf(t * 3) * .022f));
    sea(canvas, &view, f, t);
    for (int i = 0; i < SHADOW * SHADOW; i++)
        canvas->lightMap[i] = -FLT_MAX;
    for (int pass = 0; pass < 3; pass++)
        for (int i = 0; i < PART_COUNT; i++) {
            const Part *p = parts + i;
            if ((pass == 1 && p->blend) || (pass == 2 && !p->blend))
                continue;
            Basis axes;
            V3 origin;
            if (!pose(f, p, t, player, body, stride, speed, &axes, &origin))
                continue;
            int framed = p->node >= 0 && objects[p->node].framed;
            Basis normals = axes;
            if (framed)
                normals = (Basis){cross3(axes.y, axes.z), cross3(axes.z, axes.x), cross3(axes.x, axes.y)};
            for (int j = p->first; j < p->first + p->count; j += 3) {
                Point pts[3];
                for (int k = 0; k < 3; k++) {
                    Vertex src;
                    memcpy(&src, canvas->art + (size_t)(j + k) * sizeof(Vertex), sizeof src);
                    V3 world = plus(origin, rotate(axes, src.p));
                    V3 normal = rotate(normals, src.n);
                    if (framed)
                        normal = times(normal, 1 / sqrtf(fmaxf(1e-20f, dot3(normal, normal))));
                    float intensity =
                        p->unlit ? 1
                                 : (.67f + .44f * fmaxf(0, dot3(normal, light)) + .12f * normal.y);
                    pts[k] = (Point){projection(view, world),
                                     projection(sun, world),
                                     src.u,
                                     src.v,
                                     src.rgba[0] * intensity + p->emissive.x * 144,
                                     src.rgba[1] * intensity + p->emissive.y * 144,
                                     src.rgba[2] * intensity + p->emissive.z * 144,
                                     src.rgba[3] * (1.f / 255.f)};
                }
                triangle(canvas, p, pts[0], pts[1], pts[2], pass == 0);
            }
        }
}
