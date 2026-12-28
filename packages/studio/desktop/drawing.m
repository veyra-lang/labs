// Quartz draws a compiled project's frame. Coordinates and input points
// are in the same top-left world space as the browser canvas.
#import "drawing.h"
#ifdef VG_METAL
#import "metal.h"
#endif
#import <CoreText/CoreText.h>
#import <ImageIO/ImageIO.h>

NSDictionary *VGMetadata(void) {
    static NSDictionary *data;
    if (!data) {
        NSString *base64 = [NSString stringWithUTF8String:vg_metadata()];
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
        data = [NSJSONSerialization JSONObjectWithData:bytes options:0 error:NULL];
    }
    return data;
}

NSString *VGLabel(NSString *value) {
    if (!value)
        return @"";
    NSArray *parts = [value componentsSeparatedByString:@"|"];
    BOOL ru = [NSLocale.preferredLanguages.firstObject hasPrefix:@"ru"];
    return parts[ru && parts.count > 1 ? 1 : 0];
}

NSString *VGTitle(const vg_frame *frame) {
    NSDictionary *data = VGMetadata();
    NSMutableArray *labels = [NSMutableArray arrayWithObject:VGLabel(data[@"name"])];
    if (!frame) {
        [labels addObject:VGLabel(@"Stopped on a runtime error|Остановка после ошибки")];
        return [labels componentsJoinedByString:@"   ·   "];
    }
    NSArray *values = data[@"values"];
    for (int i = 0; i < frame->valueCount; i++) {
        NSDictionary *entry = values[i];
        if ([entry[@"hidden"] boolValue])
            continue;
        NSString *value =
            [NSString stringWithFormat:@"%.*f", [entry[@"digits"] intValue], frame->values[i]];
        [labels addObject:[NSString stringWithFormat:@"%@ %@%@", VGLabel(entry[@"label"]), value,
                                                     VGLabel(entry[@"unit"])]];
    }
    return [labels componentsJoinedByString:@"   ·   "];
}

static inline double red(uint32_t n) { return ((n >> 16) & 255) / 255.0; }
static inline double green(uint32_t n) { return ((n >> 8) & 255) / 255.0; }
static inline double blue(uint32_t n) { return (n & 255) / 255.0; }
static uint32_t rgb(NSString *hex) {
    return hex.length == 7 ? (uint32_t)strtoul(hex.UTF8String + 1, NULL, 16) : 0;
}
static void fill(CGContextRef c, uint32_t n, double a) {
    CGContextSetRGBFillColor(c, red(n), green(n), blue(n), a);
}
static void stroke(CGContextRef c, uint32_t n, double a, double width) {
    CGContextSetRGBStrokeColor(c, red(n), green(n), blue(n), a);
    CGContextSetLineWidth(c, width);
}
static void circle(CGContextRef c, double x, double y, double r) {
    CGContextFillEllipseInRect(c, CGRectMake(x - r, y - r, 2 * r, 2 * r));
}
static void ring(CGContextRef c, double x, double y, double r) {
    CGContextStrokeEllipseInRect(c, CGRectMake(x - r, y - r, 2 * r, 2 * r));
}
static uint32_t tint(uint32_t color, double k) {
    k = fmin(1, fmax(-1, k));
    double offset = fmax(0, k) * 255;
    double factor = 255 * (1 - fabs(k));
    return ((uint32_t)(red(color) * factor + offset) << 16) |
           ((uint32_t)(green(color) * factor + offset) << 8) |
           (uint32_t)(blue(color) * factor + offset);
}

static void label(CGContextRef c, NSString *caption, uint32_t color, double h, double w) {
    if (!caption.length || h <= 0 || w <= 0)
        return;
    CTFontRef font = CTFontCreateWithName(CFSTR("Helvetica-Bold"), fmin(1024, h), NULL);
    CGColorRef ink = CGColorCreateGenericRGB(red(color), green(color), blue(color), 1);
    NSDictionary *style = @{
        (__bridge NSString *)kCTFontAttributeName : (__bridge id)font,
        (__bridge NSString *)kCTForegroundColorAttributeName : (__bridge id)ink
    };
    NSAttributedString *text = [[NSAttributedString alloc] initWithString:caption attributes:style];
    CTLineRef line = CTLineCreateWithAttributedString((__bridge CFAttributedStringRef)text);
    CGFloat ascent = 0, descent = 0;
    double width = CTLineGetTypographicBounds(line, &ascent, &descent, NULL);
    CGContextSaveGState(c);
    CGContextSetTextMatrix(c, CGAffineTransformIdentity);
    CGContextScaleCTM(c, fmin(1, w / fmax(1, width)), -1);
    CGContextSetTextPosition(c, -width / 2, -(ascent - descent) / 2);
    CTLineDraw(line, c);
    CGContextRestoreGState(c);
    CFRelease(line);
    CGColorRelease(ink);
    CFRelease(font);
}

static double random01(uint32_t *seed) {
    uint32_t v = *seed ? *seed : 7;
    v ^= v << 13;
    v ^= v >> 17;
    v ^= v << 5;
    *seed = v;
    return v / 4294967296.0;
}

static BOOL reduceMotion;
void VGSetReducedMotion(BOOL reduce) { reduceMotion = reduce; }

static void segment(CGContextRef c, double ax, double ay, double bx, double by) {
    CGContextMoveToPoint(c, ax, ay);
    CGContextAddLineToPoint(c, bx, by);
}

// Chart marks are in game coordinates. They never enter collision tests.
static void chart(CGContextRef c, double w, double h) {
    CGContextSaveGState(c);
    stroke(c, 0xecfff2, .19, .85);
    CGFloat dots[] = {2, 4};
    CGContextSetLineDash(c, 0, dots, 2);
    for (double x = 72; x < w; x += 72)
        segment(c, x, 0, x, h);
    for (double y = 72; y < h; y += 72)
        segment(c, 0, y, w, y);
    CGContextStrokePath(c);
    CGContextSetLineDash(c, 0, NULL, 0);
    stroke(c, 0xecfff2, .34, .8);
    for (double x = 72; x < w; x += 72)
        for (double y = 72; y < h; y += 72) {
            segment(c, x - 3, y, x + 3, y);
            segment(c, x, y - 3, x, y + 3);
        }
    for (int x = 0; x < w; x += 12) {
        int l = x % 72 ? 4 : 9;
        segment(c, x, 0, x, l);
        segment(c, x, h, x, h - l);
    }
    for (int y = 0; y < h; y += 12) {
        int l = y % 72 ? 4 : 9;
        segment(c, 0, y, l, y);
        segment(c, w, y, w - l, y);
    }
    CGContextStrokePath(c);
    if (w > 240 && h > 240) {
        CGContextTranslateCTM(c, 55, 55);
        stroke(c, 0xecfff2, .62, 1);
        ring(c, 0, 0, 26);
        ring(c, 0, 0, 29);
        for (int i = 0; i < 32; i++) {
            if (i)
                CGContextRotateCTM(c, M_PI / 16);
            segment(c, 0, -26, 0, i % 4 ? -29 : -32);
            CGContextStrokePath(c);
            if (i % 4)
                continue;
            double extent = i % 8 ? 17 : 36;
            for (int j = 0; j < 2; j++) {
                fill(c, j ? 0x176871 : 0xedfff1, .7);
                segment(c, j ? 5 : -5, -5, 0, -extent);
                CGContextAddLineToPoint(c, 0, 0);
                CGContextFillPath(c);
            }
        }
        ring(c, 0, 0, 2.4);
    }
    CGContextRestoreGState(c);
}

// An application contains one immutable project. Cache only its backdrop
// and the exact prefix of drawing records repeated on every frame. A state
// change can shorten the prefix at any time, including a rewind or restart.
// Check on the render thread, where both the window and capture paths run.
#ifdef VG_DIRECT
enum { DirectPaint = 1 };
#else
enum { DirectPaint = 0 };
#endif
enum { BackdropPixels = 4194304, StonePixels = 524288, MaxTerraces = 32, MaxPrefix = 384 };
typedef struct {
    CGImageRef image;
    CGAffineTransform transform;
    int width, height;
} Layer;
typedef struct {
    Layer tile;
    int layer, row;
    double width, height, radius;
    uint32_t color;
} Terrace;
static struct {
    Layer page;
    vg_shape *prefix;
    int retained;
    Terrace rocks[MaxTerraces];
    int filled;
    size_t area;
} cache;

static void clearLayer(Layer *layer) {
    if (layer->image)
        CGImageRelease(layer->image);
    *layer = (Layer){0};
}
static size_t layerBytes(Layer *layer) {
    return layer->image ? CGImageGetBytesPerRow(layer->image) * CGImageGetHeight(layer->image) : 0;
}
size_t VGRenderCacheBytes(void) {
    size_t bytes = layerBytes(&cache.page);
    if (cache.prefix)
        bytes += MaxPrefix * sizeof(vg_shape);
    for (int i = 0; i < cache.filled; i++)
        bytes += layerBytes(&cache.rocks[i].tile);
    return bytes;
}
static void freePaint(void) {
    clearLayer(&cache.page);
    for (int i = 0; i < cache.filled; i++)
        clearLayer(&cache.rocks[i].tile);
    free(cache.prefix);
    memset(&cache, 0, sizeof(cache));
}

static CGRect pixelsFor(CGRect rect, CGAffineTransform m) {
    return CGRectIntegral(CGRectApplyAffineTransform(rect, m));
}
static CGAffineTransform localMap(CGRect pixels, CGAffineTransform m) {
    m.tx -= pixels.origin.x;
    m.ty -= pixels.origin.y;
    return m;
}
static BOOL matches(Layer *layer, CGRect pixels, CGAffineTransform map) {
    return layer->image && pixels.size.width == layer->width &&
           pixels.size.height == layer->height &&
           CGAffineTransformEqualToTransform(map, layer->transform);
}
static CGContextRef beginLayer(CGRect pixels, CGAffineTransform map) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(
        NULL, pixels.size.width, pixels.size.height, 8, (size_t)pixels.size.width * 4, space,
        kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
    CGColorSpaceRelease(space);
    if (ctx) {
        CGContextConcatCTM(ctx, map);
        CGContextSetLineJoin(ctx, kCGLineJoinRound);
        CGContextSetLineCap(ctx, kCGLineCapRound);
    }
    return ctx;
}
static BOOL finishLayer(CGContextRef ctx, Layer *layer, CGRect pixels, CGAffineTransform map) {
    layer->image = CGBitmapContextCreateImage(ctx);
    layer->transform = map;
    layer->width = (int)pixels.size.width;
    layer->height = (int)pixels.size.height;
    CGContextRelease(ctx);
    return layer->image != NULL;
}
static void blit(CGContextRef ctx, Layer *layer, CGRect pixels) {
    CGContextSaveGState(ctx);
    // Return to physical pixels. No upscaling or subpixel interpolation is
    // involved. In particular a Retina window uses its own backing scale.
    CGContextConcatCTM(ctx, CGAffineTransformInvert(CGContextGetCTM(ctx)));
    CGContextSetInterpolationQuality(ctx, kCGInterpolationNone);
    CGContextDrawImage(ctx, pixels, layer->image);
    CGContextRestoreGState(ctx);
}

static void depthGradient(CGContextRef c, double w, double h) {
    // A diagonal depth gradient, sand banks, contours and fine hatching.
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    CGFloat bands[] = {0, .33, .68, 1};
    CGFloat colours[] = {.91, 1,   .85, .39, .03, .5,  .56, .15,
                         .12, .68, .74, .36, .02, .21, .31, .52};
    CGGradientRef depth = CGGradientCreateWithColorComponents(space, colours, bands, 4);
    CGContextDrawLinearGradient(c, depth, CGPointMake(0, h), CGPointMake(w, h * .18),
                                kCGGradientDrawsAfterEndLocation);
    CGGradientRelease(depth);
    CGColorSpaceRelease(space);
}

static void water(CGContextRef c, double w, double h, double seconds, uint32_t base) {
    CGContextSaveGState(c);
    uint32_t seed = 106876;
    const double length = h / 31;
    for (int i = -2; i < 34; i++) {
        double y = (i - .2) * length;
        for (int pass = 0; pass < 2; pass++) {
            CGContextBeginPath(c);
            for (int j = 0; j <= 96; j++) {
                double x = w * j / 96;
                double t = x / w;
                double drift = sin(seconds * .29 + t * 9.3) * 2.5;
                double py = y + sin(t * 16 + i * .4) * length * .76 +
                            cos(t * 6 + i * .21) * length * 1.6 +
                            sin(i * .1 + t * 38) * length * .21 + drift + pass * 4;
                if (j)
                    CGContextAddLineToPoint(c, x, py);
                else
                    CGContextMoveToPoint(c, x, py);
            }
            if (!pass) {
                stroke(c, i % 3 ? tint(base, -.41) : 0x125566, .07,
                       length * (.47 + (i % 5 == 1 ? .5 : 0)));
            } else {
                stroke(c, i % 4 ? 0xbbfcf4 : 0xfffce2, i % 4 ? .17 : .38, .7);
            }
            CGContextStrokePath(c);
        }
    }
    for (int i = 0; i < 500; i++) {
        const double x = random01(&seed) * w;
        const double y = random01(&seed) * h;
        double l = 1 + random01(&seed) * 9;
        if (i % 5 == 0)
            l *= 1.8;
        stroke(c, i % 3 ? 0xffffff : 0x004357, .17 + .14 * sin(x + seconds * .7), .76);
        segment(c, x, y, x + l, y - sin(y * .018) * l * .18);
        CGContextStrokePath(c);
    }
    chart(c, w, h);
    CGContextRestoreGState(c);
}

static void backdrop(CGContextRef c, const vg_frame *f, NSDictionary *data) {
    double w = f->width, h = f->height;
    NSString *type = data[@"surface"];
    uint32_t base = rgb(data[@"background"]), seed = 4086;
    fill(c, base, 1);
    CGContextFillRect(c, CGRectMake(0, 0, w, h));
    if ([type isEqualToString:@"plain"])
        return;
    if ([type isEqualToString:@"water"]) {
        depthGradient(c, w, h);
        return;
    }
    for (int i = 0; i < 24; i++) {
        fill(c, tint(base, -.15), .015 * i);
        CGContextFillRect(c, CGRectMake(0, h * i / 24, w, h / 24 + .5));
    }
    for (int i = 0; i < 750; i++) {
        double x = random01(&seed) * w, y = random01(&seed) * h;
        fill(c, i % 2 ? 0xffffff : 0x121619, .08);
        CGContextFillRect(c, CGRectMake(x, y, 1 + random01(&seed) * 10, .65));
    }
}

static void facet(CGContextRef c, CGPoint a, CGPoint b, CGPoint d, uint32_t color, int edge) {
    fill(c, color, 1);
    stroke(c, color, 1, .68);
    segment(c, a.x, a.y, b.x, b.y);
    CGContextAddLineToPoint(c, d.x, d.y);
    CGContextClosePath(c);
    CGContextDrawPath(c, kCGPathFillStroke);
    if (edge) {
        stroke(c, edge > 0 ? 0xfffae7 : 0x192121, edge > 0 ? .4 : .27, .72);
        segment(c, a.x, a.y, b.x, b.y);
        CGContextStrokePath(c);
    }
}

// Five ridges share corners. Clip them to the artist's actual silhouette.
static void surf(CGContextRef c, const vg_shape *s, CGPathRef path, double time) {
    const double w = s->width, h = s->height, side = fmin(w, h);
    if (side < 2)
        return;
    const double phase = (reduceMotion ? 0 : time) * 1.1 + s->row * 3.59;
    if ([VGMetadata()[@"surface"] isEqual:@"water"]) {
        CGContextSaveGState(c);
        CGContextSetLineCap(c, kCGLineCapButt);
        stroke(c, 0xe9fff2, .57, fmin(5.5, fmax(1.3, side * .048)));
        CGContextAddPath(c, path);
        CGContextStrokePath(c);
        CGFloat pattern[] = {6, 3, 11, 8, 2, 4, 1, 7, 10, 3, 13, 9, 7, 7, 1, 4, 3, 13};
        CGFloat spray[] = {1, 5, 3, 16, 1, 14, 2, 10, 1, 33};
        for (int i = 0; i < 2; i++) {
            CGContextSetLineDash(c, phase * (i ? -2 : 3.5), i ? spray : pattern, i ? 10 : 18);
            stroke(c, 0xe6ffff, i ? .55 : .88,
                   fmin(7, fmax(1.3, side * .072)) *
                       (i ? 2.37 + .6 * sin(phase) : 1.32 + .25 * sin(phase)));
            CGContextAddPath(c, path);
            CGContextStrokePath(c);
        }
        CGContextRestoreGState(c);
    }
}
static void facets(CGContextRef c, const vg_shape *s, CGPathRef path) {
    const double w = s->width, h = s->height, side = fmin(w, h);
    CGContextSaveGState(c);
    CGContextAddPath(c, path);
    CGContextEOClip(c);
    uint32_t seed = 38123 + (uint32_t)round(w * 13 + h * 17);
    enum { n = 16 };
    CGPoint outer[n], inner[n];
    const double summit = (random01(&seed) - .61) * w * .12;
    const CGPoint crest = CGPointMake(summit, -(.04 + random01(&seed) * .10) * h);
    const double stages[5][3] = {
        {.86, -.38, .26}, {.63, -.12, .42}, {.44, .14, .27}, {.22, .19, .22}, {0, .32, .16}};
    for (int i = 0; i < n; i++) {
        double t = i * M_PI * 2 / n;
        double distance = .58 / fmax(fabs(cos(t)), fabs(sin(t)));
        outer[i] = CGPointMake(w * cos(t) * distance, h * sin(t) * distance);
    }
    for (int layer = 0; layer < 5; layer++) {
        for (int i = 0; i < n; i++) {
            double t = i * M_PI * 2 / n;
            double r = stages[layer][0] * (.84 + .24 * random01(&seed));
            inner[i] = CGPointMake(w * cos(t) * r * .53 + (1 - r) * crest.x,
                                   h * sin(t) * r * .53 + (1 - r) * crest.y);
        }
        for (int i = 0; i < n; i++) {
            int j = (i + 1) % n;
            CGPoint a = outer[i], b = outer[j], d = inner[i];
            double sun = cos(atan2(a.y + b.y - 2 * crest.y, a.x + b.x - 2 * crest.x) + 2.35);
            double shade = stages[layer][1] + stages[layer][2] * sun + (random01(&seed) - .5) * .24;
            facet(c, a, b, d, tint(s->color, shade), sun > .2 && random01(&seed) > .55);
            if (layer < 4)
                facet(c, d, inner[j], b, tint(s->color, shade + (random01(&seed) - .5) * .35),
                      sun < .15 ? -1 : 0);
        }
        for (int i = 0; i < n; i++)
            outer[i] = inner[i];
    }
    for (int i = 0; i < fmin(135, side); i++) {
        const double x = (random01(&seed) - .5) * w, y = (random01(&seed) - .5) * h;
        fill(c, i % 3 ? 0x1e2c35 : 0xfffae7, i % 3 ? .15 : .34);
        CGContextFillRect(c, CGRectMake(x, y, .5 + random01(&seed) * 1.6, .64));
    }
    CGContextRestoreGState(c);
}
static BOOL rockLayer(CGContextRef c, const vg_shape *s, CGPathRef path) {
    if (s->alpha != 1 || !cache.page.image)
        return NO;
    CGAffineTransform m = CGContextGetCTM(c);
    CGRect pixels = pixelsFor(CGPathGetBoundingBox(path), m);
    double area = pixels.size.width * pixels.size.height;
    if (!isfinite(area) || !isfinite(pixels.origin.x) || !isfinite(pixels.origin.y) || area < 64 ||
        area > StonePixels || pixels.size.width > 2048 || pixels.size.height > 2048)
        return NO;
    CGAffineTransform map = localMap(pixels, m);
    int i = 0;
    for (; i < cache.filled; i++)
        if (cache.rocks[i].layer == s->layer && cache.rocks[i].row == s->row)
            break;
    if (i == MaxTerraces)
        return NO;
    Terrace *item = cache.rocks + i;
    if (i == cache.filled) {
        if (cache.area + area > StonePixels)
            return NO;
        cache.filled++;
        item->row = s->row;
        item->layer = s->layer;
    }
    Layer *tile = &item->tile;
    if (matches(tile, pixels, map) && item->color == s->color && item->width == s->width &&
        item->height == s->height && item->radius == s->radius) {
        blit(c, tile, pixels);
        return YES;
    }
    if (tile->image) {
        cache.area -= (size_t)tile->width * tile->height;
        clearLayer(tile);
        // Keep moving and morphing shapes on the direct path until their
        // geometry has repeated. Never repaint a stale image after editing.
        item->width = s->width;
        item->height = s->height;
        item->radius = s->radius;
        item->color = s->color;
        tile->transform = map;
        return NO;
    }
    if (tile->transform.a || tile->transform.b) {
        BOOL changed = !CGAffineTransformEqualToTransform(tile->transform, map) ||
                       item->width != s->width || item->height != s->height ||
                       item->radius != s->radius || item->color != s->color;
        item->width = s->width;
        item->height = s->height;
        item->radius = s->radius;
        item->color = s->color;
        tile->transform = map;
        if (changed)
            return NO;
    }
    if (cache.area + area > StonePixels)
        return NO;
    CGContextRef ctx = beginLayer(pixels, map);
    if (!ctx)
        return NO;
    facets(ctx, s, path);
    if (!finishLayer(ctx, tile, pixels, map))
        return NO;
    item->width = s->width;
    item->height = s->height;
    item->radius = s->radius;
    item->color = s->color;
    cache.area += (size_t)area;
    blit(c, tile, pixels);
    return YES;
}

static void stone(CGContextRef c, const vg_shape *s, CGPathRef path, double time) {
    if (fmin(s->width, s->height) < 2)
        return;
    surf(c, s, path, time);
    if (DirectPaint || !rockLayer(c, s, path))
        facets(c, s, path);
}

static CGImageRef sprite(NSString *identifier) {
    static NSMutableDictionary *images;
    if (!images)
        images = [NSMutableDictionary dictionary];
    if (!identifier)
        return NULL;
    if (!images[identifier]) {
        for (NSDictionary *file in VGMetadata()[@"assets"]) {
            if (![identifier isEqual:file[@"id"]])
                continue;
            NSData *png = [[NSData alloc] initWithBase64EncodedString:file[@"png"] options:0];
            CGImageSourceRef src = CGImageSourceCreateWithData((__bridge CFDataRef)png, NULL);
            if (!src)
                return NULL;
            CGImageRef image = CGImageSourceCreateImageAtIndex(src, 0, NULL);
            CFRelease(src);
            if (!image)
                return NULL;
            images[identifier] = CFBridgingRelease(image);
            break;
        }
    }
    return (__bridge CGImageRef)images[identifier];
}

static void beam(CGContextRef c, const vg_shape *s) {
    double width = s->width;
    if (width <= 0)
        return;
    if (s->glow > 0) {
        stroke(c, s->color, .2, width + s->glow);
        CGContextMoveToPoint(c, s->x, s->y);
        CGContextAddLineToPoint(c, s->x2, s->y2);
        CGContextStrokePath(c);
    }
    stroke(c, s->color, 1, width);
    CGContextMoveToPoint(c, s->x, s->y);
    CGContextAddLineToPoint(c, s->x2, s->y2);
    CGContextStrokePath(c);
    if (s->glow > 0) {
        stroke(c, tint(s->color, .72), 1, fmax(.7, width * .23));
        CGContextMoveToPoint(c, s->x, s->y);
        CGContextAddLineToPoint(c, s->x2, s->y2);
        CGContextStrokePath(c);
    }
}

static CGPathRef VGBorder(const vg_shape *s, NSDictionary *spec) CF_RETURNS_RETAINED;
static CGPathRef VGBorder(const vg_shape *s, NSDictionary *spec) {
    NSString *kind = spec[@"kind"];
    CGFloat w = s->width, h = s->height, r = s->radius;
    if ([kind isEqual:@"disc"] || [kind isEqual:@"ring"])
        return CGPathCreateWithEllipseInRect(CGRectMake(-r, -r, r * 2, r * 2), NULL);
    if ([kind isEqual:@"rect"]) {
        r = fmin(r, fmin(w, h) / 2);
        CGRect box = CGRectMake(-w / 2, -h / 2, w, h);
        return r == 0 ? CGPathCreateWithRect(box, NULL)
                      : CGPathCreateWithRoundedRect(box, r, r, NULL);
    }
    CGMutablePathRef path = CGPathCreateMutable();
    NSArray *points = spec[@"points"];
    if ([kind isEqual:@"kite"])
        points = @[ @1, @0, @(-.14), @(-1), @(-1), @0, @(-.14), @1 ];
    NSInteger sides = points.count ? points.count / 2 : [spec[@"sides"] integerValue];
    for (NSInteger i = 0; i < sides; i++) {
        double angle = 2 * M_PI * i / sides;
        double x = points.count ? [points[2 * i] doubleValue] : cos(angle);
        double y = points.count ? [points[2 * i + 1] doubleValue] : sin(angle);
        if (!i)
            CGPathMoveToPoint(path, NULL, x * w / 2, y * h / 2);
        else
            CGPathAddLineToPoint(path, NULL, x * w / 2, y * h / 2);
    }
    CGPathCloseSubpath(path);
    return path;
}

static void paint(CGContextRef c, const vg_shape *s, NSDictionary *spec, double time) {
    if (s->alpha <= 0)
        return;
    CGContextSetAlpha(c, s->alpha);
    NSString *kind = spec[@"kind"], *finish = spec[@"finish"];
    if ([kind isEqual:@"line"]) {
        beam(c, s);
        return;
    }
    CGContextTranslateCTM(c, s->x, s->y);
    CGContextRotateCTM(c, s->angle);
    double w = s->width, h = s->height;
    if ([kind isEqual:@"sprite"]) {
        CGImageRef image = sprite(spec[@"asset"]);
        if (image) {
            CGContextScaleCTM(c, 1, -1);
            CGContextDrawImage(c, CGRectMake(-w / 2, -h / 2, w, h), image);
        }
        return;
    }
    if ([kind isEqual:@"text"]) {
        NSString *value = [NSString stringWithFormat:@"%g", s->value];
        NSString *str = [VGLabel(spec[@"text"]) stringByReplacingOccurrencesOfString:@"{value}"
                                                                          withString:value];
        label(c, str, s->color, h, w);
        return;
    }
    CGPathRef path = VGBorder(s, spec);
    if (!path)
        return;
    if (s->shadow > 0) {
        CGContextSaveGState(c);
        CGContextTranslateCTM(c, 0, s->shadow);
        fill(c, 0x0b2433, .35);
        CGContextAddPath(c, path);
        CGContextFillPath(c);
        CGContextRestoreGState(c);
    }
    if (s->glow > 0) {
        stroke(c, s->color, .21, s->glow);
        CGContextAddPath(c, path);
        CGContextStrokePath(c);
    }
    if ([kind isEqual:@"ring"]) {
        stroke(c, s->color, 1, s->strokeWidth);
        CGContextAddPath(c, path);
        CGContextStrokePath(c);
        CGPathRelease(path);
        return;
    }
    fill(c, s->color, 1);
    CGContextAddPath(c, path);
    CGContextFillPath(c);
    if ([finish isEqual:@"stone"]) {
        stone(c, s, path, time);
    } else if (![finish isEqual:@"flat"]) {
        CGContextSaveGState(c);
        CGContextAddPath(c, path);
        CGContextClip(c);
        const BOOL metal = [finish isEqual:@"metal"];
        CGFloat stops[] = {0, metal ? .37 : .32, metal ? .55 : .78, 1};
        CGFloat colors[] = {1,
                            1,
                            1,
                            .65,
                            1,
                            1,
                            1,
                            .04,
                            metal ? 1 : 0,
                            metal ? 1 : .1,
                            metal ? 1 : .12,
                            metal ? .52 : .16,
                            0,
                            0,
                            0,
                            .33};
        CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
        CGGradientRef gradient = CGGradientCreateWithColorComponents(space, colors, stops, 4);
        CGContextDrawLinearGradient(c, gradient, CGPointMake(0, -h / 2), CGPointMake(0, h / 2), 0);
        CGGradientRelease(gradient);
        CGColorSpaceRelease(space);
        if ([finish isEqual:@"glass"]) {
            fill(c, 0xffffff, .5);
            circle(c, -w * .15, -h * .19, fmin(w, h) * .08);
        }
        CGContextRestoreGState(c);
    }
    if (s->strokeWidth > 0) {
        stroke(c, spec[@"stroke"] ? rgb(spec[@"stroke"]) : s->color, 1, s->strokeWidth);
        CGContextAddPath(c, path);
        CGContextStrokePath(c);
    }
    CGPathRelease(path);
}

static void effect(CGContextRef c, const vg_event *e, NSDictionary *spec) {
    const double p = e->age / [spec[@"duration"] doubleValue], fade = pow(1 - p, 1.5);
    NSString *kind = spec[@"effect"];
    uint32_t color = rgb(spec[@"color"]), seed = e->seed;
    CGContextTranslateCTM(c, e->x, e->y);
    CGContextSetAlpha(c, fade);
    if ([kind isEqual:@"label"]) {
        CGContextTranslateCTM(c, 0, reduceMotion ? -16 : -16 - 32 * p);
        NSString *title = VGLabel(spec[@"text"] ?: spec[@"label"]);
        title = [title
            stringByReplacingOccurrencesOfString:@"{value}"
                                      withString:[NSString stringWithFormat:@"%g", e->value]];
        CGContextSaveGState(c);
        CGContextTranslateCTM(c, 0, 1.5);
        label(c, title, 0x082330, 16, 280);
        CGContextRestoreGState(c);
        label(c, title, color, 16, 280);
    } else if ([kind isEqual:@"pulse"] || [kind isEqual:@"ring"] || reduceMotion) {
        const BOOL pulse = [kind isEqual:@"pulse"];
        const double r = reduceMotion ? 15
                         : pulse      ? 36 + 10 * sin(p * 2 * M_PI)
                                      : 7 + 39 * (1 - pow(1 - p, 3));
        if (pulse) {
            for (int i = 1; i <= 8; i++) {
                fill(c, color, .077);
                circle(c, 0, 0, r * i / 8);
            }
        }
        stroke(c, color, 1, pulse ? 4 : 2.5);
        ring(c, 0, 0, r);
    } else {
        const BOOL trail = [kind isEqual:@"trail"], spark = [kind isEqual:@"spark"];
        const BOOL aim = !trail && (e->dx != 0 || e->dy != 0);
        const double direction = atan2(e->dy, e->dx);
        for (int i = 0; i < MIN(128, [spec[@"count"] intValue]); i++) {
            const double turn = random01(&seed);
            const double angle = trail ? direction + M_PI + (turn - .5) * 1.5
                                 : aim ? direction + (turn - .5) * 2.1
                                       : turn * M_PI * 2;
            const double reach =
                trail ? 3 + random01(&seed) * 20 : 20 + random01(&seed) * (spark ? 61 : 97);
            const double r = reach * (1 - (1 - p) * (1 - p)), x = cos(angle), y = sin(angle);
            const double sx = x * r + (trail ? -e->dx * e->age * .08 : 0);
            const double sy = y * r + (trail ? -e->dy * e->age * .08 : spark ? 0 : 42 * p * p);
            const double size = (.6 + random01(&seed) * 2.2) * (1 - p * .45);
            CGContextSetAlpha(c, fade * (.5 + .5 * random01(&seed)));
            if (trail) {
                stroke(c, color, 1, 1.1);
                ring(c, sx, sy, size);
            } else if (spark) {
                stroke(c, color, 1, size);
                segment(c, sx, sy, sx + x * 8 * fade, sy + y * 8 * fade);
                CGContextStrokePath(c);
            } else {
                CGContextSaveGState(c);
                fill(c, tint(color, random01(&seed) * .5 - .25), 1);
                CGContextTranslateCTM(c, sx, sy);
                CGContextRotateCTM(c, angle + p * 4);
                CGContextFillRect(c, CGRectMake(-size, -size * .5, size * 2.7, size));
                CGContextRestoreGState(c);
            }
        }
    }
}
static void paintRange(CGContextRef c, const vg_frame *f, NSArray *layers, int from, int end) {
    const double seconds = (double)f->tick / f->hz;
    for (int i = from; i < end; i++) {
        CGContextSaveGState(c);
        paint(c, &f->shapes[i], layers[f->shapes[i].layer], seconds);
        CGContextRestoreGState(c);
    }
}

// A failed allocation, huge print surface or invalid transform leaves the
// caller on the uncached path, with its normal clip and drawing order.
static int fixedLayer(CGContextRef c, const vg_frame *f, NSDictionary *data, NSArray *layers) {
    static dispatch_once_t cleanup;
    dispatch_once(&cleanup, ^{
      atexit(freePaint);
    });
    CGAffineTransform transform = CGContextGetCTM(c);
    CGRect rect = CGRectMake(0, 0, f->width, f->height);
    CGRect pixels = pixelsFor(rect, transform);
    CGAffineTransform map = localMap(pixels, transform);
    double area = pixels.size.width * pixels.size.height;
    BOOL sea = [data[@"surface"] isEqual:@"water"];
    Layer *bg = &cache.page;
    if (bg->image && !matches(bg, pixels, map))
        freePaint();
    if (!isfinite(area) || !isfinite(map.tx) || !isfinite(map.ty) || area < 1 ||
        area > BackdropPixels || pixels.size.width > 8192 || pixels.size.height > 8192) {
        if (bg->image || cache.filled || cache.prefix)
            freePaint();
        return -1;
    }
    int keep = sea ? 0 : MIN(MaxPrefix, f->shapeCount);
    if (bg->image) {
        keep = MIN(keep, cache.retained);
        for (int i = 0; i < keep; i++)
            if (memcmp(f->shapes + i, cache.prefix + i, sizeof(vg_shape)) != 0) {
                keep = i;
                break;
            }
        if (keep != cache.retained)
            clearLayer(bg);
    }
    if (!bg->image) {
        if (keep && !cache.prefix)
            cache.prefix = malloc(MaxPrefix * sizeof(vg_shape));
        if (keep && !cache.prefix)
            keep = 0;
        CGContextRef ctx = beginLayer(pixels, map);
        if (!ctx) {
            return -1;
        }
        // Keep the sunlit water colour stable. The rolling contours, white
        // caps and the chart above it are recomputed from time each frame.
        CGContextClipToRect(ctx, rect);
        backdrop(ctx, f, data);
        paintRange(ctx, f, layers, 0, keep);
        if (!finishLayer(ctx, bg, pixels, map)) {
            return -1;
        }
        cache.retained = keep;
        if (keep)
            memcpy(cache.prefix, f->shapes, keep * sizeof(vg_shape));
    }
    blit(c, bg, pixels);
    return keep;
}

void VGRender(CGContextRef c, const vg_frame *f) {
    if (!f)
        return;
#ifdef VG_METAL
    if (f->nodeCount) {
        VGStageImage(c, f, reduceMotion);
        return;
    }
#endif
    NSDictionary *data = VGMetadata();
    CGContextSaveGState(c);

    CGContextSetLineJoin(c, kCGLineJoinRound);
    CGContextSetLineCap(c, kCGLineCapRound);
    NSArray *layers = data[@"graphics"], *events = data[@"events"];
    int first = DirectPaint ? -1 : fixedLayer(c, f, data, layers);
    CGContextClipToRect(c, CGRectMake(0, 0, f->width, f->height));
    if (first < 0) {
        backdrop(c, f, data);
        first = 0;
    }
    if ([data[@"surface"] isEqual:@"water"])
        water(c, f->width, f->height, reduceMotion ? 0 : (double)f->tick / f->hz,
              rgb(data[@"background"]));
    paintRange(c, f, layers, first, f->shapeCount);
    for (int i = 0; i < f->eventCount; i++) {
        CGContextSaveGState(c);
        effect(c, &f->events[i], events[f->events[i].kind]);
        CGContextRestoreGState(c);
    }
    CGContextRestoreGState(c);
}

BOOL VGSnapshot(const vg_frame *f, NSString *output) {
    if (!f || ((size_t)f->width * f->height) > 16777216)
        return NO;
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx =
        CGBitmapContextCreate(NULL, f->width, f->height, 8, (size_t)f->width * 4, space,
                              kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
    CGColorSpaceRelease(space);
    if (!ctx)
        return NO;
    CGContextTranslateCTM(ctx, 0, f->height);
    CGContextScaleCTM(ctx, 1, -1);
#ifdef VG_METAL
    if (f->nodeCount) {
        if (!VGStageImage(ctx, f, reduceMotion)) {
            CGContextRelease(ctx);
            return NO;
        }
    } else
#endif
        VGRender(ctx, f);
    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    if (!image)
        return NO;
    NSMutableData *data = [NSMutableData data];
    CGImageDestinationRef dest = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)data,
                                                                  CFSTR("public.png"), 1, NULL);
    BOOL ok = NO;
    if (dest) {
        CGImageDestinationAddImage(dest, image, NULL);
        ok = CGImageDestinationFinalize(dest);
        CFRelease(dest);
    }
    CGImageRelease(image);
    return ok && [data writeToFile:output options:NSDataWritingWithoutOverwriting error:NULL];
}
