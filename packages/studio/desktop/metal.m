#import "metal.h"
#import "drawing.h"
#import <Metal/Metal.h>
#import <QuartzCore/QuartzCore.h>
#import <simd/simd.h>
#include <zlib.h>

typedef simd_float3 Vec;
typedef simd_float4 Row;
typedef simd_float4x4 Matrix;
typedef simd_float3x3 Basis;

typedef struct {
    Matrix view, shadow;
    Row direction, aim, right, up, player, option;
    Row sky, horizon, sun, shade, surface, accent, banks[18];
} Frame;
typedef struct {
    Row axisX, axisY, axisZ, origin, surface, light;
} Part;
typedef struct {
    float position[3], normal[3], uv[2];
    uint8_t tint[4];
    uint32_t part;
} Vertex;
_Static_assert(sizeof(Vertex) == 40 && sizeof(Part) == 96 && sizeof(Frame) == 608,
               "Metal stage layout");

enum Role { Root, Body, LeftFoot, RightFoot, Scarf, Light, Flag, Portal, Rotor, Shore, Boats };
typedef struct {
    enum Role role;
    int node;
    Vec pivot;
    Part style;
} Pose;
typedef struct {
    int kind;
    BOOL asset;
    Vec size;
    Basis basis;
    BOOL framed;
} Node;
enum { Scenery, Pilot, Bank, Key };
enum {
    Score,
    Lights,
    Required,
    Jumps,
    Falls,
    PlayerX,
    PlayerY,
    PlayerZ,
    VX,
    VY,
    VZ,
    Grounded,
    Ride,
    Home,
    Shield,
    Closed,
    StateCount
};

static Row row(Vec n, float w) { return simd_make_float4(n, w); }
static Row rgb(NSString *hex) {
    unsigned c = (unsigned)strtoul(hex.UTF8String + 1, NULL, 16);
    Row v = simd_make_float4((c >> 16) / 255.f, ((c >> 8) & 255) / 255.f, (c & 255) / 255.f, 1);
    for (int i = 0; i < 3; i++)
        v[i] = v[i] <= .04045 ? v[i] / 12.92 : powf((v[i] + .055) / 1.055, 2.4);
    return v;
}
static Vec xyz(NSArray *numbers) {
    return simd_make_float3([numbers[0] floatValue], [numbers[1] floatValue],
                            [numbers[2] floatValue]);
}
static Basis turn(float x, float y, float z) {
    float sx = sinf(x), sy = sinf(y), sz = sinf(z), cx = cosf(x), cy = cosf(y), cz = cosf(z);
    return (Basis){.columns = {{cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz},
                               {-cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz},
                               {sy, -sx * cy, cx * cy}}};
}
static Matrix projection(Vec center, Vec right, Vec up, Vec face, float width, float height,
                         float back, float far) {
    Row a = row(right, -simd_dot(right, center)) / width;
    Row b = row(up, -simd_dot(up, center)) / height;
    Row c = row(-face, simd_dot(face, center) + back) / far;
    Row w = {0, 0, 0, 1};
    return simd_transpose((Matrix){.columns = {a, b, c, w}});
}

static NSURL *resource(NSString *name) {
    NSURL *bundle = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:name];
    if ([bundle isFileURL] && [NSFileManager.defaultManager fileExistsAtPath:bundle.path])
        return bundle;
    NSURL *executable = NSBundle.mainBundle.executableURL;
    return [executable.URLByDeletingLastPathComponent URLByAppendingPathComponent:name];
}

static MTLSamplerAddressMode address(int mode) {
    if (mode == 10497)
        return MTLSamplerAddressModeRepeat;
    if (mode == 33648)
        return MTLSamplerAddressModeMirrorRepeat;
    return MTLSamplerAddressModeClampToEdge;
}

@interface Batch : NSObject
@property int first, count, texture;
@property BOOL blend, doubleSided;
@end
@implementation Batch
@end

@interface StageRenderer : NSObject
@property(readonly) id<MTLDevice> device;
- (BOOL)draw:(const vg_frame *)frame
      target:(id<MTLTexture>)target
    drawable:(id<CAMetalDrawable>)drawable
      reduce:(BOOL)reduce;
@end

@implementation StageRenderer {
    id<MTLCommandQueue> _queue;
    id<MTLLibrary> _library;
    id<MTLBuffer> _vertices;
    id<MTLBuffer> _parts[3];
    id<MTLTexture> _depth, _samples, _shadow;
    id<MTLRenderPipelineState> _solid, _cutout, _water, _sun;
    id<MTLDepthStencilState> _readWrite, _readOnly;
    NSArray<id<MTLTexture>> *_images;
    NSArray<id<MTLSamplerState>> *_samplers;
    NSArray<Batch *> *_groups;
    NSInteger _n, _nodesCount;
    NSUInteger _sampleCount, _slot;
    dispatch_semaphore_t _capacity;
    Frame _base;
    Pose *_poses;
    Node *_nodes;
    BOOL _side, _fixed, _autoZoom;
    float _yaw, _pitch, _width, _zoom;
    Vec _center;
}
- (id<MTLTexture>)targetWidth:(NSUInteger)w
                       height:(NSUInteger)h
                       format:(MTLPixelFormat)pixel
                      samples:(NSUInteger)count
                         read:(BOOL)read {
    MTLTextureDescriptor *d = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:pixel
                                                                                 width:w
                                                                                height:h
                                                                             mipmapped:NO];
    d.usage = MTLTextureUsageRenderTarget | (read ? MTLTextureUsageShaderRead : 0);
    d.storageMode = MTLStorageModePrivate;
    if (count > 1) {
        d.textureType = MTLTextureType2DMultisample;
        d.sampleCount = count;
    }
    return [_device newTextureWithDescriptor:d];
}

- (id<MTLRenderPipelineState>)pipeline:(NSString *)vs
                              fragment:(NSString *)fs
                                 blend:(BOOL)blend
                                shadow:(BOOL)shadow {
    MTLRenderPipelineDescriptor *d = [MTLRenderPipelineDescriptor new];
    d.vertexFunction = [_library newFunctionWithName:vs];
    d.fragmentFunction = [_library newFunctionWithName:fs];
    d.label = fs;
    d.rasterSampleCount = shadow ? 1 : _sampleCount;
    d.depthAttachmentPixelFormat = MTLPixelFormatDepth32Float;
    if (!shadow) {
        MTLRenderPipelineColorAttachmentDescriptor *color = d.colorAttachments[0];
        color.pixelFormat = MTLPixelFormatBGRA8Unorm_sRGB;
        color.blendingEnabled = blend;
        color.sourceRGBBlendFactor = MTLBlendFactorSourceAlpha;
        color.destinationRGBBlendFactor = MTLBlendFactorOneMinusSourceAlpha;
        color.sourceAlphaBlendFactor = MTLBlendFactorOne;
        color.destinationAlphaBlendFactor = MTLBlendFactorOneMinusSourceAlpha;
    }
    NSError *error = nil;
    id<MTLRenderPipelineState> p = [_device newRenderPipelineStateWithDescriptor:d error:&error];
    if (!p)
        NSLog(@"Pipeline %@: %@", fs, error);
    return p;
}

- (BOOL)loadGeometry:(NSDictionary *)info {
    int length = [info[@"bytes"] intValue];
    int vertexCount = [info[@"vertexCount"] intValue];
    int expected = [info[@"compressed"] intValue];
    if (length < 120 || length > 96 * 1024 * 1024 || vertexCount <= 0 ||
        vertexCount > length / 40 || vertexCount % 3 || expected <= 0 ||
        expected > 98 * 1024 * 1024)
        return NO;
    NSURL *url = resource(@"scene.zlib");
    NSNumber *size = nil;
    if (![url getResourceValue:&size forKey:NSURLFileSizeKey error:NULL] ||
        size.longLongValue != expected)
        return NO;
    NSData *archive = [NSData dataWithContentsOfURL:url
                                            options:NSDataReadingMappedIfSafe
                                              error:NULL];
    if (archive.length != (NSUInteger)expected)
        return NO;
    NSMutableData *data = [NSMutableData dataWithLength:length];
    uLongf finalLength = length;
    if (uncompress(data.mutableBytes, &finalLength, archive.bytes, archive.length) != Z_OK ||
        finalLength != (uLongf)length)
        return NO;
    NSArray *parts = info[@"parts"], *images = info[@"images"];
    if (!parts.count || parts.count > 65536)
        return NO;

    // Asset bytes are kept separately from generated code. Verify buffer
    // ranges and part IDs again before allowing a GPU buffer lookup.
    const Vertex *v = data.bytes;
    for (int i = 0; i < vertexCount; i++) {
        if (v[i].part >= parts.count)
            return NO;
        for (int j = 0; j < 3; j++)
            if (!isfinite(v[i].position[j]) || !isfinite(v[i].normal[j]))
                return NO;
        if (!isfinite(v[i].uv[0]) || !isfinite(v[i].uv[1]))
            return NO;
    }
    _vertices = [_device newBufferWithBytes:v
                                     length:40 * vertexCount
                                    options:MTLResourceStorageModeShared];
    if (!_vertices)
        return NO;
    NSMutableArray *textures = [NSMutableArray array], *samplers = [NSMutableArray array];
    for (int i = -1; i < (int)images.count; i++) {
        NSDictionary *image = i < 0 ? nil : images[i];
        int w = i < 0 ? 1 : [image[@"width"] intValue];
        int h = i < 0 ? 1 : [image[@"height"] intValue];
        int start = [image[@"offset"] intValue];
        if (w < 1 || h < 1 || w > 8192 || h > 8192 || start < 0 ||
            start + 4ull * w * h > data.length)
            return NO;
        uint32_t white = 0xffffffff;
        const void *pixels = i < 0 ? (const void *)&white : (const uint8_t *)data.bytes + start;
        MTLTextureDescriptor *desc =
            [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm_sRGB
                                                               width:w
                                                              height:h
                                                           mipmapped:NO];
        desc.usage = MTLTextureUsageShaderRead;
        id<MTLTexture> map = [_device newTextureWithDescriptor:desc];
        if (!map)
            return NO;
        [map replaceRegion:MTLRegionMake2D(0, 0, w, h)
               mipmapLevel:0
                 withBytes:pixels
               bytesPerRow:w * 4];
        MTLSamplerDescriptor *filter = [MTLSamplerDescriptor new];
        filter.minFilter = MTLSamplerMinMagFilterLinear;
        filter.magFilter = MTLSamplerMinMagFilterLinear;
        filter.sAddressMode = address([image[@"wrapS"] intValue]);
        filter.tAddressMode = address([image[@"wrapT"] intValue]);
        id<MTLSamplerState> sampler = [_device newSamplerStateWithDescriptor:filter];
        if (!sampler)
            return NO;
        [textures addObject:map];
        [samplers addObject:sampler];
    }
    _images = textures;
    _samplers = samplers;
    _n = parts.count;
    _poses = calloc(_n, sizeof(Pose));
    if (!_poses)
        return NO;
    for (int k = 0; k < 3; k++) {
        _parts[k] = [_device newBufferWithLength:_n * sizeof(Part)
                                         options:MTLResourceStorageModeShared];
        if (!_parts[k])
            return NO;
    }
    NSArray *roles = @[
        @"root", @"body", @"leftFoot", @"rightFoot", @"scarf", @"light", @"flag", @"portal",
        @"rotor", @"shore", @"boats"
    ];
    NSMutableArray *opaque = [NSMutableArray array], *translucent = [NSMutableArray array];
    int cursor = 0;
    for (int i = 0; i < _n; i++) {
        NSDictionary *p = parts[i];
        NSUInteger role = [roles indexOfObject:p[@"role"]];
        if (role == NSNotFound)
            return NO;
        Pose *item = _poses + i;
        item->role = (enum Role)role;
        item->node = [p[@"node"] intValue];
        if (item->node < -1 || item->node >= _nodesCount)
            return NO;
        item->pivot = xyz(p[@"origin"]);
        item->style.surface = simd_make_float4(1, [p[@"unlit"] boolValue] ? 1 : 0,
                                               [p[@"metal"] floatValue], [p[@"rough"] floatValue]);
        item->style.light = row(xyz(p[@"emissive"]), [p[@"cutoff"] floatValue]);
        int first = [p[@"first"] intValue], length = [p[@"count"] intValue],
            map = [p[@"texture"] intValue] + 1;
        BOOL blend = [p[@"blend"] boolValue], two = [p[@"double"] boolValue];
        if (first != cursor || length < 0 || length > vertexCount - first || length % 3 ||
            map < 0 || (NSUInteger)map >= textures.count)
            return NO;
        cursor += length;
        for (int j = first; j < cursor; j++)
            if (v[j].part != (uint32_t)i)
                return NO;
        NSMutableArray *list = blend ? translucent : opaque;
        Batch *b = list.lastObject;
        if (!b || b.first + b.count != first || b.texture != map || b.doubleSided != two) {
            b = [Batch new];
            b.first = first;
            b.texture = map;
            b.blend = blend;
            b.doubleSided = two;
            [list addObject:b];
        }
        b.count += length;
    }
    _groups = [opaque arrayByAddingObjectsFromArray:translucent];
    return cursor == vertexCount;
}
- (instancetype)init {
    if (!(self = [super init]))
        return nil;
    _device = MTLCreateSystemDefaultDevice();
    if (!_device) {
        fputs("The game needs an available Metal device.\n", stderr);
        return nil;
    }
    _queue = [_device newCommandQueue];
    _capacity = dispatch_semaphore_create(3);
    _sampleCount = [_device supportsTextureSampleCount:4] ? 4 : 1;
    NSError *issue = nil;
    NSString *source = [NSString stringWithContentsOfURL:resource(@"stage.metal")
                                                encoding:NSUTF8StringEncoding
                                                   error:&issue];
    if (!source) {
        NSLog(@"No shader source: %@", issue);
        return nil;
    }
    _library = [_device newLibraryWithSource:source options:nil error:&issue];
    if (!_library) {
        NSLog(@"Metal shader: %@", issue);
        return nil;
    }
    _solid = [self pipeline:@"stageVertex" fragment:@"stageFragment" blend:NO shadow:NO];
    _cutout = [self pipeline:@"stageVertex" fragment:@"stageFragment" blend:YES shadow:NO];
    _water = [self pipeline:@"oceanVertex" fragment:@"oceanFragment" blend:NO shadow:NO];
    _sun = [self pipeline:@"sunVertex" fragment:@"sunFragment" blend:NO shadow:YES];
    MTLDepthStencilDescriptor *depth = [MTLDepthStencilDescriptor new];
    depth.depthCompareFunction = MTLCompareFunctionLessEqual;
    depth.depthWriteEnabled = YES;
    _readWrite = [_device newDepthStencilStateWithDescriptor:depth];
    depth.depthWriteEnabled = NO;
    _readOnly = [_device newDepthStencilStateWithDescriptor:depth];
    _shadow = [self targetWidth:1536
                         height:1536
                         format:MTLPixelFormatDepth32Float
                        samples:1
                           read:YES];
    if (!_solid || !_cutout || !_water || !_sun || !_readOnly || !_readWrite || !_shadow || !_queue)
        return nil;
    NSDictionary *data = VGMetadata(), *camera = data[@"shot"], *info = data[@"geometry"],
                 *palette = info[@"palette"];
    NSArray *nodes = data[@"nodes"];
    if (!nodes.count || nodes.count > 4096)
        return nil;
    _nodesCount = nodes.count;
    _nodes = calloc(nodes.count, sizeof(Node));
    if (!_nodes)
        return nil;
    for (int i = 0; i < _nodesCount; i++) {
        NSDictionary *n = nodes[i];
        NSString *kind = n[@"kind"];
        _nodes[i] = (Node){
            [kind isEqual:@"player"]   ? Pilot
            : [kind isEqual:@"floor"]  ? Bank
            : [kind isEqual:@"switch"] ? Key
                                       : Scenery,
            [n[@"asset"] boolValue],
            { [n[@"width"] floatValue], [n[@"height"] floatValue], [n[@"depth"] floatValue] },
            matrix_identity_float3x3, NO};
        NSArray *basis = n[@"basis"];
        if (basis) {
            if (basis.count != 9)
                return nil;
            _nodes[i].framed = YES;
            for (int k = 0; k < 9; k++)
                _nodes[i].basis.columns[k / 3][k % 3] = [basis[k] floatValue];
        }
    }
    _side = [data[@"mode"] isEqual:@"2d"];
    _autoZoom = !camera;
    _fixed = [camera[@"mode"] isEqual:@"fixed"];
    _center = simd_make_float3([camera[@"x"] floatValue], [camera[@"y"] floatValue],
                               [camera[@"z"] floatValue]);
    _pitch = _side ? 0 : camera ? [camera[@"pitch"] floatValue] * M_PI / 180 : .515;
    _yaw = _side ? 0 : camera ? [camera[@"yaw"] floatValue] * M_PI / 180 : .31;
    _zoom = camera ? [camera[@"zoom"] floatValue] : 1;
    _width = [data[@"camera"] floatValue];
    _base.sky = rgb(palette[@"sky"]);
    _base.horizon = rgb(palette[@"horizon"]);
    _base.sun = rgb(palette[@"sun"]);
    _base.shade = rgb(palette[@"shade"]);
    _base.surface = rgb(palette[@"surface"]);
    _base.accent = rgb(palette[@"accent"]);
    _base.option.x = [@[ @"classic", @"city", @"draft", @"plain", @"transparent" ]
        indexOfObject:palette[@"backdrop"]];
    _base.option.y = 1.04;
    _base.option.w = _side;
    if (![self loadGeometry:info]) {
        fputs("The stage geometry is missing or does not match the program.\n", stderr);
        return nil;
    }
    return self;
}
- (void)dealloc {
    free(_poses);
    free(_nodes);
}

// Recreate every transform from the current tick. Seeking to a tick without
// drawing the previous one gives the same pose as continuous playback.
- (Frame)frame:(const vg_frame *)frame
        aspect:(float)aspect
         parts:(Part *)parts
        reduce:(BOOL)reduce {
    Frame camera = _base;
    float t = reduce ? 0 : (float)frame->tick / frame->hz;
    const double *v = frame->values;
    Vec player = {v[PlayerX], v[PlayerY], v[PlayerZ]};
    Vec aim =
        _fixed ? _center : simd_make_float3(player.x, fmaxf(-1, player.y * .72 + .85), player.z);
    const Vec eye = {sinf(_yaw) * cosf(_pitch), sinf(_pitch), cosf(_yaw) * cosf(_pitch)};
    const Vec right = {cosf(_yaw), 0, -sinf(_yaw)};
    const Vec up = simd_cross(eye, right);
    float width = (_autoZoom ? fminf(_width, 16) : _width) * .5;
    float halfH = fmaxf(_autoZoom ? 3.5 : 3.75, width / aspect) / _zoom;
    float halfW = halfH * aspect, distance = fmaxf(45, fmaxf(halfW, halfH) * 1.75);
    camera.direction = row(eye, 0);
    camera.aim = row(aim, t);
    camera.right = row(right, halfW);
    camera.up = row(up, halfH);
    camera.player = row(player, 0);
    camera.view = projection(aim, right, up, eye, halfW, halfH, distance, 3 * distance + 80);
    Vec light = simd_normalize(simd_make_float3(-11, 18, 8));
    Vec east = simd_normalize(simd_cross(simd_make_float3(0, 1, 0), light));
    const float span = fmaxf(11, fmaxf(halfW, halfH) * 1.67);
    camera.shadow =
        projection(aim, east, simd_cross(light, east), light, span, span, span * 2, span * 4);
    int banks = 0;
    for (int i = 0; i < frame->nodeCount && banks < 18; i++) {
        Node *node = _nodes + i;
        vg_node n = frame->nodes[i];
        if (node->kind != Bank || !n.enabled)
            continue;
        Vec halfSize = node->size * .5f;
        Basis a = node->basis;
        Vec center = simd_make_float3(n.x, n.y, n.z) - a.columns[1] * halfSize.y;
        Vec radius = simd_abs(a.columns[0]) * halfSize.x + simd_abs(a.columns[1]) * halfSize.y +
                     simd_abs(a.columns[2]) * halfSize.z;
        if (center.y - radius.y <= -1.9)
            camera.banks[banks++] =
                simd_make_float4(center.x, center.z, radius.x + .045, radius.z + .05);
    }
    camera.option.z = banks;
    float speed = hypotf(v[VX], v[VZ]);
    float stride = reduce ? 0 : (v[Grounded] ? sinf(frame->tick * .16) * fminf(1, speed / 4) : .25);
    Basis face = turn(0, speed > .12 ? atan2f(v[VX], v[VZ]) : 1.13, 0);
    Basis body = simd_mul(face, turn(fminf(speed * .026, .24), 0, sinf(t * 3) * .022));
    Vec chest = player + simd_make_float3(0, .054 * fabsf(stride) - .025, 0);
    for (int i = 0; i < _n; i++) {
        Pose item = _poses[i];
        Part *out = parts + i;
        *out = item.style;
        int k = item.node;
        Vec origin = item.pivot;
        Basis axes = matrix_identity_float3x3;
        if (k < 0) {
            if (_side)
                out->surface.x = 0;
            if (item.role == Boats)
                origin.y += .32 + .06 * sinf(t * 1.3);
        } else {
            vg_node s = frame->nodes[k];
            Node node = _nodes[k];
            out->surface.x = s.enabled ? 1 : 0;
            Vec world = node.kind == Pilot ? player : simd_make_float3(s.x, s.y, s.z);
            Vec pivot = item.pivot;
            switch (item.role) {
            case Body:
                axes = body;
                world = chest;
                break;
            case LeftFoot:
            case RightFoot: {
                float step = item.role == LeftFoot ? stride : -stride;
                pivot.y = .11 + fmaxf(0, step) * .115;
                pivot.z = step * .148;
                world = chest;
                axes = body;
                break;
            }
            case Scarf:
                axes =
                    simd_mul(body, turn(-.46 + sinf(t * 9) * .13 + fminf(.48, speed * .1), 0, 0));
                world = chest;
                break;
            case Light:
                axes = turn(0, _yaw + sinf(t * 2.35 + k) * .76, 0);
                pivot.y = node.size.y * .53 + .105 * sinf(t * 3 + k);
                break;
            case Flag:
                axes = turn(0, .27 + sinf(t * 4 + k) * .3, 0);
                pivot.y = node.size.y * (v[Home] == k ? .91 : .71);
                break;
            case Portal:
                axes = turn(0, _yaw, t * .75);
                if (v[Lights] != v[Required])
                    out->surface.x = 0;
                break;
            case Rotor:
                axes = turn(0, 0, -t * 2.7);
                break;
            default:
                break;
            }
            if (node.kind == Key && s.active)
                axes.columns[1] *= .25;
            if (node.framed) {
                axes = simd_mul(node.basis, axes);
                pivot = simd_mul(node.basis, pivot);
                out->axisX.w = 1;
            }
            origin =
                world + ((item.role == LeftFoot || item.role == RightFoot || item.role == Scarf)
                             ? simd_mul(body, pivot)
                             : pivot);
        }
        out->axisX = row(axes.columns[0], out->axisX.w);
        out->axisY = row(axes.columns[1], 0);
        out->axisZ = row(axes.columns[2], 0);
        out->origin = row(origin, 1);
    }
    return camera;
}

- (void)mesh:(id<MTLRenderCommandEncoder>)pass parts:(id<MTLBuffer>)parts shadow:(BOOL)shadow {
    [pass setFrontFacingWinding:MTLWindingCounterClockwise];
    [pass setVertexBuffer:_vertices offset:0 atIndex:0];
    [pass setVertexBuffer:parts offset:0 atIndex:1];
    if (shadow)
        [pass setDepthBias:.00025 slopeScale:1.55 clamp:.006];
    for (Batch *g in _groups) {
        [pass setRenderPipelineState:shadow ? _sun : (g.blend ? _cutout : _solid)];
        [pass setCullMode:g.doubleSided ? MTLCullModeNone : MTLCullModeBack];
        [pass setDepthStencilState:(!shadow && g.blend) ? _readOnly : _readWrite];
        [pass setFragmentTexture:_images[g.texture] atIndex:0];
        [pass setFragmentSamplerState:_samplers[g.texture] atIndex:0];
        [pass drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:g.first vertexCount:g.count];
    }
}

- (BOOL)draw:(const vg_frame *)frame
      target:(id<MTLTexture>)target
    drawable:(id<CAMetalDrawable>)drawable
      reduce:(BOOL)reduce {
    if (!target || !frame || frame->valueCount != StateCount || frame->nodeCount != _nodesCount)
        return NO;
    NSUInteger w = target.width, h = target.height;
    if (!_depth || _depth.width != w || _depth.height != h) {
        _depth = [self targetWidth:w
                            height:h
                            format:MTLPixelFormatDepth32Float
                           samples:_sampleCount
                              read:NO];
        if (_sampleCount > 1)
            _samples = [self targetWidth:w
                                  height:h
                                  format:target.pixelFormat
                                 samples:_sampleCount
                                    read:NO];
    }
    if (!_depth || (_sampleCount > 1 && !_samples))
        return NO;
    id<MTLCommandBuffer> batch = [_queue commandBuffer];
    if (!batch)
        return NO;
    if (dispatch_semaphore_wait(_capacity, dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC)))
        return NO;
    id<MTLBuffer> parts = _parts[_slot++ % 3];
    Frame camera = [self frame:frame aspect:(float)w / h parts:parts.contents reduce:reduce];

    MTLRenderPassDescriptor *sun = [MTLRenderPassDescriptor renderPassDescriptor];
    sun.depthAttachment.texture = _shadow;
    sun.depthAttachment.loadAction = MTLLoadActionClear;
    sun.depthAttachment.clearDepth = 1;
    sun.depthAttachment.storeAction = MTLStoreActionStore;
    id<MTLRenderCommandEncoder> pass = [batch renderCommandEncoderWithDescriptor:sun];
    [pass setVertexBytes:&camera length:sizeof(Frame) atIndex:2];
    [self mesh:pass parts:parts shadow:YES];
    [pass endEncoding];

    MTLRenderPassDescriptor *scene = [MTLRenderPassDescriptor renderPassDescriptor];
    scene.depthAttachment.texture = _depth;
    scene.depthAttachment.clearDepth = 1;
    scene.depthAttachment.loadAction = MTLLoadActionClear;
    scene.depthAttachment.storeAction = MTLStoreActionDontCare;
    MTLRenderPassColorAttachmentDescriptor *color = scene.colorAttachments[0];
    color.texture = _sampleCount > 1 ? _samples : target;
    if (_sampleCount > 1)
        color.resolveTexture = target;
    color.clearColor = MTLClearColorMake(0, 0, 0, 0);
    color.loadAction = MTLLoadActionClear;
    color.storeAction = _sampleCount > 1 ? MTLStoreActionMultisampleResolve : MTLStoreActionStore;
    pass = [batch renderCommandEncoderWithDescriptor:scene];
    [pass setVertexBytes:&camera length:sizeof(Frame) atIndex:2];
    [pass setFragmentBytes:&camera length:sizeof(Frame) atIndex:2];
    [pass setFragmentTexture:_shadow atIndex:1];
    [pass setRenderPipelineState:_water];
    [pass setDepthStencilState:_readWrite];
    [pass drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
    [self mesh:pass parts:parts shadow:NO];
    [pass endEncoding];

    if (drawable)
        [batch presentDrawable:drawable];
    else if (target.storageMode == MTLStorageModeManaged) {
        id<MTLBlitCommandEncoder> blit = [batch blitCommandEncoder];
        [blit synchronizeResource:target];
        [blit endEncoding];
    }
    dispatch_semaphore_t available = _capacity;
    [batch addCompletedHandler:^(id<MTLCommandBuffer> command) {
      if (command.error)
          NSLog(@"Render error: %@", command.error);
      dispatch_semaphore_signal(available);
    }];
    [batch commit];
    if (!drawable) {
        [batch waitUntilCompleted];
        return batch.status == MTLCommandBufferStatusCompleted;
    }
    return YES;
}
@end

static StageRenderer *renderer(void) {
    static StageRenderer *engine;
    // A headless replay never initialises the device.
    static dispatch_once_t ready;
    dispatch_once(&ready, ^{
      engine = [[StageRenderer alloc] init];
    });
    return engine;
}

// Present directly on a Metal layer for live play. Only the screenshot path
// allocates CPU-readable pixels or waits for the GPU to finish a frame.
@interface SurfaceView : NSView
@property(strong) CAMetalLayer *canvas;
@property(strong) CATextLayer *notice;
@end
@implementation SurfaceView
- (NSView *)hitTest:(NSPoint)point {
    return nil;
}
@end

NSView *VGStageSurface(void) {
    if (!renderer())
        return nil;
    SurfaceView *view = [[SurfaceView alloc] initWithFrame:NSZeroRect];
    view.wantsLayer = YES;
    view.canvas = [CAMetalLayer layer];
    view.canvas.device = renderer().device;
    view.canvas.pixelFormat = MTLPixelFormatBGRA8Unorm_sRGB;
    view.canvas.framebufferOnly = YES;
    view.canvas.opaque = NO;
    view.canvas.maximumDrawableCount = 3;
    [view.layer addSublayer:view.canvas];
    view.notice = [CATextLayer layer];
    view.notice.foregroundColor = NSColor.whiteColor.CGColor;
    view.notice.backgroundColor = [NSColor colorWithWhite:.075 alpha:.91].CGColor;
    view.notice.cornerRadius = 9;
    view.notice.alignmentMode = kCAAlignmentCenter;
    view.notice.fontSize = 17;
    view.notice.hidden = YES;
    [view.layer addSublayer:view.notice];
    return view;
}

static NSUInteger submitted;
NSUInteger VGSubmittedFrames(void) { return submitted; }
BOOL VGStagePresent(NSView *surface, const vg_frame *frame, NSString *message) {
    SurfaceView *view = (SurfaceView *)surface;
    if (!view || view.bounds.size.width < 1 || view.bounds.size.height < 1)
        return NO;
    CGFloat scale = fmin(view.window.backingScaleFactor ?: 1,
                         sqrt(4194304.0 / (NSWidth(view.bounds) * NSHeight(view.bounds))));
    CGSize pixels =
        CGSizeMake(round(NSWidth(view.bounds) * scale), round(NSHeight(view.bounds) * scale));
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    view.canvas.frame = view.bounds;
    view.canvas.contentsScale = scale;
    if (!CGSizeEqualToSize(view.canvas.drawableSize, pixels))
        view.canvas.drawableSize = pixels;
    view.notice.frame =
        CGRectMake(round(NSMidX(view.bounds) - 145), round(NSMidY(view.bounds) - 38), 290, 76);
    view.notice.contentsScale = scale;
    view.notice.string = message.length ? [@"\n" stringByAppendingString:message] : nil;
    view.notice.hidden = !message.length;
    [CATransaction commit];
    id<CAMetalDrawable> draw = [view.canvas nextDrawable];
    // Occluded or minimised windows do not necessarily have a drawable.
    if (!draw)
        return YES;
    ++submitted;
    return [renderer() draw:frame
                     target:draw.texture
                   drawable:draw
                     reduce:NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion];
}

BOOL VGStageMeasure(const vg_frame *frame) {
    StageRenderer *r = renderer();
    if (!r)
        return NO;
    static id<MTLTexture> output;
    if (!output) {
        MTLTextureDescriptor *d =
            [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm_sRGB
                                                               width:1280
                                                              height:720
                                                           mipmapped:NO];
        d.usage = MTLTextureUsageRenderTarget;
        d.storageMode = MTLStorageModePrivate;
        output = [r.device newTextureWithDescriptor:d];
    }
    return [r draw:frame target:output drawable:nil reduce:NO];
}

BOOL VGStageImage(CGContextRef context, const vg_frame *frame, BOOL reduced) {
    StageRenderer *r = renderer();
    if (!r)
        return NO;
    int w = frame->width, h = frame->height;
    if (w != 1280 || h != 720)
        return NO;
    MTLTextureDescriptor *d =
        [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm_sRGB
                                                           width:w
                                                          height:h
                                                       mipmapped:NO];
    d.usage = MTLTextureUsageRenderTarget;
    d.storageMode = r.device.hasUnifiedMemory ? MTLStorageModeShared : MTLStorageModeManaged;
    id<MTLTexture> output = [r.device newTextureWithDescriptor:d];
    if (![r draw:frame target:output drawable:nil reduce:reduced])
        return NO;
    NSMutableData *rgba = [NSMutableData dataWithLength:(NSUInteger)w * h * 4];
    [output getBytes:rgba.mutableBytes
         bytesPerRow:w * 4
          fromRegion:MTLRegionMake2D(0, 0, w, h)
         mipmapLevel:0];
    CGDataProviderRef bytes = CGDataProviderCreateWithCFData((__bridge CFDataRef)rgba);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef img = CGImageCreate(w, h, 8, 32, w * 4, space,
                                   kCGBitmapByteOrder32Little | kCGImageAlphaPremultipliedFirst,
                                   bytes, NULL, NO, kCGRenderingIntentDefault);
    CGColorSpaceRelease(space);
    CGDataProviderRelease(bytes);
    if (!img)
        return NO;
    CGContextSaveGState(context);
    CGContextTranslateCTM(context, 0, h);
    CGContextScaleCTM(context, 1, -1);
    CGContextDrawImage(context, CGRectMake(0, 0, w, h), img);
    CGContextRestoreGState(context);
    CGImageRelease(img);
    return YES;
}
