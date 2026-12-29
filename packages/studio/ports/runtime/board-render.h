/* Analytic edges and real sprite pixels. Coordinates are transformed back
 * into each shape's local space to preserve the Studio's pointer geometry. */
static float lineDistance(float x, float y, float a, float b, float c, float d) {
    float dx = c - a, dy = d - b, l = dx * dx + dy * dy;
    float t = l > 0 ? sat(((x - a) * dx + (y - b) * dy) / l) : 0;
    return hypotf(x - a - dx * t, y - b - dy * t);
}
static float pathDistance(const Layer *l, float x, float y, float hw, float hh) {
    float nearest = 1e8f;
    int inside = 0;
    float a = l->xy[(l->count - 1) * 2] * hw, b = l->xy[(l->count - 1) * 2 + 1] * hh;
    for (int i = 0; i < l->count; i++) {
        float c = l->xy[i * 2] * hw, d = l->xy[i * 2 + 1] * hh;
        if ((b > y) != (d > y) && x < (c - a) * (y - b) / (d - b) + a)
            inside = !inside;
        float dx = c - a, dy = d - b, len = dx * dx + dy * dy;
        float t = len > 0 ? sat(((x - a) * dx + (y - b) * dy) / len) : 0;
        float u = x - a - dx * t, v = y - b - dy * t;
        nearest = fminf(nearest, u * u + v * v);
        a = c;
        b = d;
    }
    return (inside ? -1.f : 1.f) * sqrtf(nearest);
}
static void background2(const DrawContext *canvas, const vg_frame *f) {
    const float t = (float)f->tick / f->hz;
    for (int j = 0; j < canvas->height; j++) {
        const float y = (float)j / canvas->height;
        Pixel row = mix(brighten(BACKGROUND, 1.10f), brighten(BACKGROUND, .86f), y);
        float offset = sinf(y * 52 + t * 1.5f) * 7;
        unsigned wave = noise((unsigned)(j / 8));
        for (int i = 0; i < canvas->width; i++) {
            int grain = (int)(noise((unsigned)(i + j * canvas->width)) & 15) - 7;
            Pixel color = row;
            if (SURFACE == 2) {
                int crest = (int)(i + offset + t * 11 + wave % 127) % 145;
                if ((j % 8) == 0 && crest < (int)(wave % 28))
                    color = mix(color, 0xdfffff, .38f);
                if ((j % 8) == 1 && crest < (int)(wave % 28))
                    color = mix(color, 0x10565b, .10f);
            } else if (SURFACE == 3 && (j % 28 == 0 || i % 28 == 0))
                color = mix(color, 0x89e2db, .055f);
            if (SURFACE != 0)
                color = brighten(color, 1 + grain * (SURFACE == 1 ? .004f : .002f));
            canvas->picture[j * canvas->width + i] = color;
        }
    }
}
static void shape2(const DrawContext *canvas, const vg_shape *s, const Layer *l) {
    if (s->alpha <= 0 || fabs(s->x) > 1e8 || fabs(s->y) > 1e8 || !isfinite(s->angle) ||
        (l->kind == 3 && (fabs(s->x2) > 1e8 || fabs(s->y2) > 1e8)))
        return;
    float x = (float)s->x * canvas->scale, y = (float)s->y * canvas->scale;
    float x2 = (float)s->x2 * canvas->scale, y2 = (float)s->y2 * canvas->scale;
    float cs = cosf((float)fmod(s->angle, 6.28318530718)),
          sn = sinf((float)fmod(s->angle, 6.28318530718));
    float hw = (float)s->width * canvas->scale * .5f, hh = (float)s->height * canvas->scale * .5f;
    float r = (float)s->radius * canvas->scale;
    float stroke = (float)s->strokeWidth * canvas->scale, glow = (float)s->glow * canvas->scale,
          shadow = (float)s->shadow * canvas->scale;
    if (l->kind == 7) {
        char text[256];
        const char *place = strstr(l->text, "{value}");
        if (place)
            snprintf(text, sizeof text, "%.*s%.0f%s", (int)(place - l->text), l->text, s->value,
                     place + 7);
        else
            snprintf(text, sizeof text, "%s", l->text);
        int size = 1 + lo(hh * .235f, 7);
        while (size > 1 && (int)strlen(text) * 6 * size > 2 * hw)
            size--;
        label(canvas, (int)x - (int)strlen(text) * 3 * size, canvas->top + (int)y - 7 * size / 2, size, s->color,
              text, canvas->width);
        return;
    }
    if (l->kind == 1 && !(stroke > 0))
        return;
    if (l->kind == 8 && (!(hw > 0) || !(hh > 0) || l->asset < 0 || l->asset >= IMAGE_COUNT))
        return;
    float pad = 2 + stroke + glow * 1.7f + shadow;
    float rx = l->kind < 2 ? r : l->kind == 3 ? hw : fabsf(hw * cs) + fabsf(hh * sn);
    float ry = l->kind < 2 ? r : l->kind == 3 ? hw : fabsf(hw * sn) + fabsf(hh * cs);
    int x0 = lo((l->kind == 3 ? fminf(x, x2) : x) - rx - pad, canvas->width),
        x1 = lo((l->kind == 3 ? fmaxf(x, x2) : x) + rx + pad, canvas->width);
    int y0 = lo((l->kind == 3 ? fminf(y, y2) : y) - ry - pad, canvas->height),
        y1 = lo((l->kind == 3 ? fmaxf(y, y2) : y) + ry + pad, canvas->height);
    for (int j = y0; j < y1; j++)
        for (int i = x0; i < x1; i++) {
            float a = i + .5f - x, b = j + .5f - y, u = cs * a + sn * b, v = cs * b - sn * a;
            float alpha = (float)s->alpha, d;
            Pixel tint = s->color;
            if (l->kind == 8) {
                if (fabsf(u) > hw || fabsf(v) > hh)
                    continue;
                float opacity;
                tint = sample(canvas, l->asset, .5f + u / (2 * hw), .5f + v / (2 * hh), &opacity);
                dot2(canvas, i, j, tint, alpha * opacity);
                continue;
            }
            if (l->kind == 0)
                d = sqrtf(a * a + b * b) - r;
            else if (l->kind == 1)
                d = fabsf(sqrtf(a * a + b * b) - r) - stroke * .5f;
            else if (l->kind == 3)
                d = lineDistance(i + .5f, j + .5f, x, y, x2, y2) - hw;
            else if (l->kind == 2) {
                float rad = fminf(r, fminf(hw, hh));
                float dx = fabsf(u) - hw + rad, dy = fabsf(v) - hh + rad;
                float px = fmaxf(dx, 0), py = fmaxf(dy, 0);
                d = sqrtf(px * px + py * py) + fminf(fmaxf(dx, dy), 0) - rad;
            } else
                d = pathDistance(l, u, v, hw, hh);
            if (d > 0) {
                if (glow > 0 && d < glow * 1.65f) {
                    float w = 1 - d / (glow * 1.65f);
                    dot2(canvas, i, j, tint, alpha * .5f * w * w);
                }
                if (shadow > 0 && d < shadow && b > 0)
                    dot2(canvas, i, j, 0x142435, alpha * .28f * (1 - d / shadow));
            }
            if (l->border && l->kind != 1 && stroke > 0)
                dot2(canvas, i, j, l->stroke, alpha * sat(.5f + stroke - d));
            if (d > .5f)
                continue;
            if (l->style >= 1 && l->style <= 3) {
                float q = sat(.5f + v / fmaxf(2, hh * 2));
                tint = brighten(tint, 1.09f - .30f * q);
                tint = mix(tint, 0xffffff, .27f * sat(1 - fabsf(q - .23f) * 6));
                if (d > -1.75f)
                    tint = mix(tint, 0xffffff, .26f);
            } else if (l->style == 4) {
                float n = (float)(noise((unsigned)i / 4 + (unsigned)j / 4 * 183u) % 100) / 100;
                tint = brighten(tint, .88f + .22f * n);
            } else if (l->style == 5 && l->kind == 3 && d < -hw * .55f)
                tint = mix(tint, 0xffffff, .74f);
            if (l->kind == 1 && l->border && fabsf(d + stroke * .5f) < .75f)
                tint = l->stroke;
            dot2(canvas, i, j, tint, alpha * sat(.5f - d));
        }
}
static void paint(const DrawContext *canvas, const vg_frame *f) {
    background2(canvas, f);
    for (int k = 0; k < f->shapeCount; k++) {
        const vg_shape *s = f->shapes + k;
        if (s->layer >= 0 && s->layer < LAYER_COUNT)
            shape2(canvas, s, layers + s->layer);
    }
    for (int k = 0; k < f->eventCount; k++) {
        const vg_event *e = f->events + k;
        if (e->kind < 0 || e->kind >= EFFECT_COUNT)
            continue;
        const Effect *fx = effects + e->kind;
        float a = sat(e->age / fmaxf(fx->duration, .01f));
        Layer brush = {.kind = fx->kind == 2 ? 1 : 0};
        for (int p = 0; p < fx->count; p++) {
            unsigned s = noise(e->seed + p);
            float th = (s & 4095) * .001534f, r = fx->kind == 2 ? 0 : a * (12 + (s >> 12) % 36);
            vg_shape item = {.color = fx->color,
                             .alpha = 1 - a,
                             .x = e->x + cosf(th) * r,
                             .y = e->y + sinf(th) * r,
                             .radius = fx->kind == 2 ? 4 + 36 * a : (1 - a) * 3 + .6,
                             .strokeWidth = 2};
            shape2(canvas, &item, &brush);
        }
    }
}
