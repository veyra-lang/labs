// A native macOS window. Gameplay lives in the C11 module emitted by Veyra.
// The window knows the actions, metrics and drawing data but no game rules.
#import <AppKit/AppKit.h>
#import <CommonCrypto/CommonDigest.h>
#include <sys/stat.h>
#import <QuartzCore/QuartzCore.h>
#import <Carbon/Carbon.h>
#import "drawing.h"
#import "audio.h"
#ifdef VG_METAL
#import "metal.h"
#endif

static NSDictionary *VGState(const vg_frame *frame) {
    if (!frame)
        return nil;
    NSMutableDictionary *out = [@{
        @"tick" : @(frame->tick),
        @"won" : [NSNumber numberWithBool:frame->result == VG_WON],
        @"lost" : [NSNumber numberWithBool:frame->result == VG_LOST]
    } mutableCopy];
    NSArray *readouts = VGMetadata()[@"values"];
    if (frame->nodeCount)
        [out removeObjectForKey:@"lost"];
    for (int i = 0; i < frame->valueCount; i++) {
        NSDictionary *line = readouts[i];
        if ([line[@"type"] isEqual:@"bool"])
            out[line[@"id"]] = [NSNumber numberWithBool:frame->values[i] != 0];
        else
            out[line[@"id"]] = @(frame->values[i]);
    }
    return out;
}

static int capture(int argc, const char *argv[], BOOL check) {
    if ((check && argc != 2) || (!check && argc != 4))
        return 2;
    uint32_t length = vg_recorded_count();
    if (check && !length) {
        fputs("Build a recording to use --verify.\n", stderr);
        return 2;
    }
    uint32_t limit = length;
    if (!check) {
        char *end = NULL;
        long steps = strtol(argv[2], &end, 10);
        if (!argv[2][0] || *end || steps < 0 || steps > 36000 || (length && steps > length)) {
            fputs("Choose a frame within the recording or at most 36,000 ticks.\n", stderr);
            return 2;
        }
        limit = (uint32_t)steps;
    }
    vg_game *game = vg_create();
    if (!game)
        return 3;
    int code = 0;
    for (uint32_t i = 0; i < limit; i++) {
        code = vg_step(game, vg_recorded_command(i));
        if (code)
            break;
    }
    const vg_frame *f = code ? NULL : vg_read(game);
    if (!f) {
        fprintf(stderr, "Game stopped. Status %d.\n", code);
        vg_free(game);
        return 3;
    }
    if (check) {
        vg_difference detail;
        if (vg_verify_detail(f, &detail) != 0) {
            fprintf(stderr, "Recording differs at %s. Expected %.17g, received %.17g.\n",
                    detail.field, detail.expected, detail.actual);
            vg_free(game);
            return 4;
        }
    } else if (!VGSnapshot(f, [NSString stringWithUTF8String:argv[3]])) {
        fputs("Choose a new PNG path and a canvas of at most 16,777,216 pixels.\n", stderr);
        code = 5;
    }
    NSDictionary *state = VGState(f);
    NSDictionary *payload = @{
        @"state" : state,
        @"shapes" : @(f->shapeCount),
        @"nodes" : @(f->nodeCount),
        @"effects" : @(f->eventCount)
    };
    NSData *encoded = [NSJSONSerialization dataWithJSONObject:payload
                                                      options:NSJSONWritingSortedKeys
                                                        error:NULL];
    if (encoded) {
        fwrite(encoded.bytes, 1, encoded.length, stdout);
        putchar('\n');
    }
    vg_free(game);
    return code;
}

// An explicit, offline profiling run. Each row covers a non-overlapping
// interval of simulation steps followed by one render of the last state.
// Loading, shader compilation, chosen warm-up frame and presentation are
// outside the timings. A Metal sample waits for the command to complete.
static BOOL drawSample(const vg_frame *f, CGContextRef c) {
    if (!f)
        return NO;
#ifdef VG_METAL
    if (f->nodeCount)
        return VGStageMeasure(f);
#endif
    if (!c)
        return NO;
    VGRender(c, f);
    CGContextFlush(c);
    return YES;
}
// Bind each optional PNG to one tick. Encoding and checksumming run in
// a second pass so saving pictures cannot inflate the timing series.
static NSString *captureHash(NSString *path) {
    NSData *image = [NSData dataWithContentsOfFile:path
                                           options:NSDataReadingMappedIfSafe
                                             error:NULL];
    if (!image.length || image.length > 80 * 1024 * 1024)
        return nil;
    unsigned char hash[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(image.bytes, (CC_LONG)image.length, hash);
    NSMutableString *text = [NSMutableString stringWithCapacity:sizeof(hash) * 2];
    for (size_t i = 0; i < sizeof(hash); i++)
        [text appendFormat:@"%02x", hash[i]];
    return text;
}
static int frames(NSString *directory, NSMutableArray *hashes) {
    const uint32_t length = vg_recorded_count();
    if (!length || !directory.length) {
        fputs("Build a recording and choose a new directory for the PNG files.\n", stderr);
        return 2;
    }
    vg_game *game = vg_create();
    if (!game)
        return 3;
    const vg_frame *first = vg_read(game);
    if (!first || ((size_t)first->width * first->height) > 16777216) {
        vg_free(game);
        return 3;
    }
    if (mkdir(directory.fileSystemRepresentation, 0700) != 0) {
        fputs("Choose a new folder for the frames.\n", stderr);
        vg_free(game);
        return 5;
    }
    const uint32_t stride = (length + 179) / 180;
    int code = 0;
    for (uint32_t tick = 0; tick < length; tick++) {
        if (vg_status(game) != VG_RUNNING || vg_step(game, vg_recorded_command(tick))) {
            code = 3;
            break;
        }
        if ((tick + 1) % stride != 0 && tick + 1 != length)
            continue;
        @autoreleasepool {
            const vg_frame *f = vg_read(game);
            NSString *file = [NSString stringWithFormat:@"%06u.png", tick + 1];
            NSString *path = [directory stringByAppendingPathComponent:file];
            if (!f || !VGSnapshot(f, path)) {
                code = 5;
                break;
            }
            if (hashes) {
                NSString *hash = captureHash(path);
                if (!hash) {
                    code = 5;
                    break;
                }
                [hashes addObject:hash];
            }
        }
    }
    if (!code && vg_verify(vg_read(game)))
        code = 4;
    vg_free(game);
    if (code)
        fprintf(stderr, "Frame export stopped with status %d. Partial output left in place.\n",
                code);
    return code;
}

static int saveCapture(NSDictionary *report, NSString *folder) {
    NSMutableArray *hashes = [NSMutableArray array];
    int status = frames(folder, hashes);
    if (status)
        return status;
    if (hashes.count != [report[@"samples"] count])
        return 4;
    NSMutableDictionary *summary = [report mutableCopy];
    summary[@"images"] = hashes;
    NSData *json = [NSJSONSerialization dataWithJSONObject:summary
                                                   options:NSJSONWritingSortedKeys
                                                     error:NULL];
    NSString *path = [folder stringByAppendingPathComponent:@"run.json"];
    if (!json || ![json writeToFile:path options:NSDataWritingWithoutOverwriting error:NULL])
        return 5;
    puts("Choose Open JSON in Game frame timings and select run.json with the PNG files.");
    return 0;
}
static int profileRun(NSString *folder) {
    const uint32_t length = vg_recorded_count();
    if (!length) {
        fputs("Build a recording to use --profile.\n", stderr);
        return 2;
    }
    vg_game *game = vg_create();
    if (!game)
        return 3;
    const vg_frame *f = vg_read(game);
    if (!f || ((size_t)f->width * f->height) > 16777216) {
        vg_free(game);
        return 3;
    }
    CGContextRef ctx = NULL;
    if (!f->nodeCount) {
        CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        ctx = CGBitmapContextCreate(NULL, f->width, f->height, 8, (size_t)f->width * 4, space,
                                    kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
        CGColorSpaceRelease(space);
        if (!ctx) {
            vg_free(game);
            return 5;
        }
        CGContextTranslateCTM(ctx, 0, f->height);
        CGContextScaleCTM(ctx, 1, -1);
    }
    const uint32_t chunk = (length + 179) / 180;
    NSMutableArray *samples = [NSMutableArray array];
    int status = drawSample(f, ctx) ? 0 : 5;
    size_t cached = VGRenderCacheBytes();
    for (uint32_t begin = 0; !status && begin < length; begin += chunk) {
        @autoreleasepool {
            const uint32_t end = MIN(length, begin + chunk);
            double start = CACurrentMediaTime();
            for (uint32_t tick = begin; tick < end; tick++) {
                if (vg_status(game) != VG_RUNNING || vg_step(game, vg_recorded_command(tick))) {
                    status = 3;
                    break;
                }
            }
            if (status)
                break;
            double advanced = CACurrentMediaTime();
            f = vg_read(game);
            double sampled = CACurrentMediaTime();
            if (!drawSample(f, ctx)) {
                status = 5;
                break;
            }
            double finished = CACurrentMediaTime();
            size_t bytes = VGRenderCacheBytes();
            if (bytes > cached)
                cached = bytes;
            [samples addObject:@{
                @"tick" : @(end),
                @"steps" : @(end - begin),
                @"logicMs" : @((advanced - start) * 1000),
                @"frameDataMs" : @((sampled - advanced) * 1000),
                @"drawMs" : @((finished - sampled) * 1000),
                @"shapes" : @(f->shapeCount),
                @"nodes" : @(f->nodeCount),
                @"events" : @(f->eventCount)
            }];
        }
    }
    if (!status && vg_verify(f) != 0)
        status = 4;
    if (!status) {
        NSDictionary *report = @{
            @"format" : @"veyra.game-profile.1",
            @"target" : @"macOS",
            @"renderer" : f->nodeCount ? @"Metal" : @"Quartz",
            @"storage" : @{
                @"simulation" : @(vg_simulation_bytes()),
                @"board" : @(vg_board_bytes()),
                @"drawingCache" : @(cached)
            },
            @"width" : @(f->width),
            @"height" : @(f->height),
            @"hz" : @(f->hz),
            @"samples" : samples,
            @"state" : VGState(f)
        };
        if (folder) {
            if (ctx)
                CGContextRelease(ctx);
            vg_free(game);
            return saveCapture(report, folder);
        }
        NSData *bytes = [NSJSONSerialization dataWithJSONObject:report
                                                        options:NSJSONWritingSortedKeys
                                                          error:NULL];
        if (bytes) {
            fwrite(bytes.bytes, 1, bytes.length, stdout);
            putchar('\n');
        } else
            status = 6;
    }
    if (ctx)
        CGContextRelease(ctx);
    vg_free(game);
    if (status)
        fprintf(stderr, "Profile stopped with status %d.\n", status);
    return status;
}

static NSString *virtualKey(unsigned short code) {
    switch (code) {
    case kVK_LeftArrow:
        return @"ArrowLeft";
    case kVK_RightArrow:
        return @"ArrowRight";
    case kVK_UpArrow:
        return @"ArrowUp";
    case kVK_DownArrow:
        return @"ArrowDown";
    case kVK_Space:
        return @"Space";
    case kVK_Return:
    case kVK_ANSI_KeypadEnter:
        return @"Enter";
    case kVK_Shift:
        return @"ShiftLeft";
    case kVK_RightShift:
        return @"ShiftRight";
    default:
        break;
    }
    static const unsigned short letters[] = {
        kVK_ANSI_A, kVK_ANSI_B, kVK_ANSI_C, kVK_ANSI_D, kVK_ANSI_E, kVK_ANSI_F, kVK_ANSI_G,
        kVK_ANSI_H, kVK_ANSI_I, kVK_ANSI_J, kVK_ANSI_K, kVK_ANSI_L, kVK_ANSI_M, kVK_ANSI_N,
        kVK_ANSI_O, kVK_ANSI_P, kVK_ANSI_Q, kVK_ANSI_R, kVK_ANSI_S, kVK_ANSI_T, kVK_ANSI_U,
        kVK_ANSI_V, kVK_ANSI_W, kVK_ANSI_X, kVK_ANSI_Y, kVK_ANSI_Z};
    for (int i = 0; i < 26; i++)
        if (code == letters[i])
            return [NSString stringWithFormat:@"Key%c", 'A' + i];
    static const unsigned short digits[] = {kVK_ANSI_0, kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3,
                                            kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7,
                                            kVK_ANSI_8, kVK_ANSI_9};
    for (int i = 0; i < 10; i++)
        if (code == digits[i])
            return [NSString stringWithFormat:@"Digit%d", i];
    return nil;
}

@interface BoardView : NSView
- (void)resetGame;
- (void)pauseGame;
- (void)releaseInput;
- (void)update:(NSTimer *)timer;
- (void)advance:(double)seconds;
- (BOOL)smoke:(NSString *)out;
- (void)lostFocus;
- (void)saveRun:(id)sender;
- (void)toolbar;
- (void)stateChanged;
@end

@implementation BoardView {
    vg_game *_game;
    const vg_frame *_frame;
    NSMutableSet<NSString *> *_keys;
    NSMutableDictionary<NSString *, NSNumber *> *_bits;
    uint32_t _edge;
    BOOL _paused, _pointer, _down, _pressed;
    double _u, _v, _pressX, _pressY, _last, _carry;
    NSString *_message;
    NSView *_surface;
    NSButton *_play, *_back, *_watch, *_restart, *_save, *_mute;
    VGSound *_sound;
    BOOL _muted;
    NSSlider *_slider;
    NSTextField *_time;
    NSMutableData *_history;
    NSUInteger _target, _position;
    BOOL _seeking, _branch, _showPlaying;
}
- (instancetype)initWithFrame:(NSRect)frame {
    if ((self = [super initWithFrame:frame])) {
        _keys = [NSMutableSet new];
        _bits = [NSMutableDictionary new];
        int i = 0;
        for (NSDictionary *item in VGMetadata()[@"actions"]) {
            for (NSString *code in item[@"keys"])
                _bits[code] = @(1u << i);
            ++i;
        }
        VGSetReducedMotion(NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion);
        _game = vg_create();
        if (!_game)
            return nil;
        _frame = vg_read(_game);
        if (!_frame)
            return nil;
        self.accessibilityElement = YES;
        self.accessibilityRole = NSAccessibilityGroupRole;
        self.accessibilityLabel = VGLabel(VGMetadata()[@"goal"]);
        self.accessibilityHelp = VGLabel(VGMetadata()[@"instructions"]);
        _history = [NSMutableData data];
        _paused = YES;
        _message = @"Ready\nClick to play";
        NSArray *args = NSProcessInfo.processInfo.arguments;
        if (VGMetadata()[@"audio"] && ![args containsObject:@"--smoke-layer"] &&
            ![args containsObject:@"--smoke-view"])
            _sound = [[VGSound alloc] initOffline:NO];
#ifdef VG_METAL
        if (_frame->nodeCount &&
            ![NSProcessInfo.processInfo.arguments containsObject:@"--smoke-view"]) {
            _surface = VGStageSurface();
            if (!_surface)
                return nil;
            [self addSubview:_surface];
        }
#endif
        [self toolbar];
    }
    return self;
}
- (void)dealloc {
    vg_free(_game);
}
- (BOOL)acceptsFirstResponder {
    return YES;
}
- (BOOL)isFlipped {
    return YES;
}
- (BOOL)isOpaque {
    return YES;
}
- (NSRect)playfield {
    if (!_frame)
        return NSZeroRect;
    NSSize size = self.bounds.size;
    CGFloat remaining = fmax(1, size.height - 86);
    double s = fmin(size.width / _frame->width, remaining / _frame->height);
    double w = s * _frame->width, h = s * _frame->height;
    return NSMakeRect((size.width - w) / 2, (remaining - h) / 2, w, h);
}
- (void)drawRect:(NSRect)rect {
    [[NSColor colorWithSRGBRed:.075 green:.095 blue:.105 alpha:1] setFill];
    NSRectFill(self.bounds);
    _surface.hidden = !_frame;
#ifdef VG_METAL
    if (_frame && _surface) {
        _surface.frame = self.playfield;
        if (!VGStagePresent(_surface, _frame, _message)) {
            [_surface removeFromSuperview];
            _surface = nil;
            _message = @"Display unavailable";
            _paused = YES;
        }
    }
#endif
    if (_frame && !_surface) {
        NSRect target = self.playfield;
        CGContextRef c = NSGraphicsContext.currentContext.CGContext;
        CGContextSaveGState(c);
        CGContextTranslateCTM(c, target.origin.x, target.origin.y);
        CGContextScaleCTM(c, target.size.width / _frame->width,
                          target.size.height / _frame->height);
        VGRender(c, _frame);
        CGContextRestoreGState(c);
    }
    if (_message.length && (!_surface || !_frame)) {
        NSRect box = NSMakeRect(NSMidX(self.bounds) - 145, NSMidY(self.bounds) - 50, 290, 72);
        [[NSColor colorWithWhite:.075 alpha:.91] setFill];
        [[NSBezierPath bezierPathWithRoundedRect:box xRadius:8 yRadius:8] fill];
        NSMutableParagraphStyle *center = [NSMutableParagraphStyle new];
        center.alignment = NSTextAlignmentCenter;
        [_message drawInRect:NSInsetRect(box, 6, 9)
              withAttributes:@{
                  NSFontAttributeName : [NSFont boldSystemFontOfSize:17],
                  NSForegroundColorAttributeName : NSColor.whiteColor,
                  NSParagraphStyleAttributeName : center
              }];
    }
    NSString *bottom = @"Esc pauses. Option-R restarts.";
    NSString *help =
        [NSString stringWithFormat:@"%@   %@", VGLabel(VGMetadata()[@"instructions"]), bottom];
    [help drawInRect:NSMakeRect(13, self.bounds.size.height - 43, self.bounds.size.width - 26, 40)
        withAttributes:@{
            NSFontAttributeName : [NSFont systemFontOfSize:13],
            NSForegroundColorAttributeName : [NSColor colorWithWhite:.88 alpha:1]
        }];
}
- (void)updateTitle {
    self.window.title = VGTitle(_frame);
    self.accessibilityValue = self.window.title;
}
- (void)releaseInput {
    [_keys removeAllObjects];
    _edge = 0;
    _down = _pointer = _pressed = NO;
}
- (void)describe:(NSButton *)button icon:(NSString *)icon text:(NSString *)text {
    NSString *title = VGLabel(text);
    button.toolTip = title;
    button.accessibilityLabel = title;
    button.image = [NSImage imageWithSystemSymbolName:icon accessibilityDescription:title];
}
- (NSButton *)control:(NSString *)image text:(NSString *)text action:(SEL)action {
    NSButton *item = [NSButton buttonWithTitle:@"" target:self action:action];
    item.bordered = NO;
    item.imagePosition = NSImageOnly;
    item.contentTintColor = NSColor.whiteColor;
    [self describe:item icon:image text:text];
    [self addSubview:item];
    return item;
}
- (void)toolbar {
    self.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    _play = [self control:@"pause.fill" text:@"Pause" action:@selector(toggle:)];
    _back = [self control:@"gobackward"
                     text:@"Go back one second"
                   action:@selector(back:)];
    _restart = [self control:@"arrow.counterclockwise"
                        text:@"Start again"
                      action:@selector(restart:)];
    if (vg_recorded_count())
        _watch = [self control:@"play.rectangle"
                          text:@"Play the original recording"
                        action:@selector(watch:)];
    _save = [self control:@"square.and.arrow.down"
                     text:@"Save inputs for Studio"
                   action:@selector(saveRun:)];
    if (_sound)
        _mute = [self control:@"speaker.wave.2.fill" text:@"Mute effects" action:@selector(mute:)];
    _slider = [NSSlider sliderWithValue:0
                               minValue:0
                               maxValue:1
                                 target:self
                                 action:@selector(scrub:)];
    _slider.continuous = YES;
    _slider.trackFillColor = [NSColor colorWithSRGBRed:.96 green:.5 blue:.28 alpha:1];
    _slider.accessibilityLabel = @"Recording position in ticks";
    [self addSubview:_slider];
    _time = [NSTextField labelWithString:@"0.00"];
    _time.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
    _time.alignment = NSTextAlignmentCenter;
    _time.textColor = [NSColor colorWithWhite:.91 alpha:1];
    [self addSubview:_time];
    [self stateChanged];
}
- (void)layout {
    [super layout];
    CGFloat y = self.bounds.size.height - 82;
    CGFloat w = self.bounds.size.width;
    _play.frame = NSMakeRect(10, y, 34, 32);
    _back.frame = NSMakeRect(44, y, 34, 32);
    CGFloat pos = 78;
    if (_watch) {
        _watch.frame = NSMakeRect(78, y, 34, 32);
        pos += 34;
    }
    if (_mute) {
        _mute.frame = NSMakeRect(pos, y, 34, 32);
        pos += 34;
    }
    _slider.frame = NSMakeRect(pos + 6, y + 5, fmax(36, w - pos - 168), 22);
    _time.frame = NSMakeRect(w - 160, y + 7, 80, 20);
    _restart.frame = NSMakeRect(w - 80, y, 34, 32);
    _save.frame = NSMakeRect(w - 46, y, 34, 32);
}
- (NSUInteger)count {
    return _history.length / sizeof(int32_t);
}
- (void)stateChanged {
    BOOL valid = _frame && _frame->tick > 0;
    BOOL ended = !_frame || _frame->result != VG_RUNNING;
    BOOL playing = !ended && !_paused && !_seeking;
    if (_showPlaying != playing || !_play.image) {
        _showPlaying = playing;
        [self describe:_play
                  icon:playing ? @"pause.fill" : @"play.fill"
                  text:playing ? @"Pause" : @"Play"];
    }
    NSUInteger total = self.count;
    _play.enabled = !_seeking;
    _back.enabled = valid && !_seeking;
    _save.enabled = valid && !_seeking && (NSUInteger)_frame->tick <= total;
    _slider.enabled = total > 0;
    _slider.maxValue = MAX(1, total);
    NSUInteger tick = _seeking ? _target : (_frame ? _frame->tick : 0);
    _slider.doubleValue = MIN(tick, total);
    _time.stringValue =
        _frame ? [NSString stringWithFormat:@"%.2f %@", (double)tick / _frame->hz, @"s"]
               : @"";
    _time.toolTip = [NSString stringWithFormat:@"Tick %lu", (unsigned long)tick];
    [self updateTitle];
    self.needsDisplay = YES;
}
- (void)mute:(id)sender {
    _muted = !_muted;
    [_sound clear];
    [self describe:_mute
              icon:_muted ? @"speaker.slash.fill" : @"speaker.wave.2.fill"
              text:_muted ? @"Unmute effects" : @"Mute effects"];
    [self.window makeFirstResponder:self];
}
- (void)fail {
    [_sound clear];
    _frame = NULL;
    _seeking = NO;
    _paused = YES;
    _message = @"Runtime error\nOption-R to restart";
    [self stateChanged];
}
- (void)finished {
    if (!_frame) {
        [self fail];
        return;
    }
    if (_frame->result == VG_WON)
        _message = @"You won\nClick to play again";
    else if (_frame->result == VG_LOST)
        _message = @"Try again\nClick to restart";
    else
        _message = nil;
    [self stateChanged];
}
- (void)resetGame {
    [_sound clear];
    [self releaseInput];
    _last = _carry = 0;
    _seeking = _paused = _branch = NO;
    _position = _target = 0;
    _history = [NSMutableData data];
    _frame = vg_reset(_game) ? NULL : vg_read(_game);
    [self finished];
    [self.window makeFirstResponder:self];
}
- (void)pauseGame {
    if (_seeking)
        return;
    _last = _carry = 0;
    [self releaseInput];
    if (_frame && _frame->result == VG_RUNNING) {
        _paused = !_paused;
        if (_paused)
            [_sound clear];
        _message = _paused ? @"Paused\nEsc to resume" : nil;
        [self stateChanged];
    }
}
- (void)lostFocus {
    [_sound clear];
    [self releaseInput];
    if (!_paused && !_seeking)
        [self pauseGame];
}
- (void)watch:(id)sender {
    if (!vg_recorded_count())
        return;
    [self resetGame];
    [_history setLength:vg_recorded_count() * sizeof(int32_t)];
    int32_t *words = _history.mutableBytes;
    for (uint32_t i = 0; i < vg_recorded_count(); i++)
        words[i] = vg_recorded_command(i);
    [self stateChanged];
}
- (void)restart:(id)sender {
    [self resetGame];
}
- (void)toggle:(id)sender {
    if (!_frame || _frame->result != VG_RUNNING)
        [self resetGame];
    else
        [self pauseGame];
    [self.window makeFirstResponder:self];
}
// Restoring an old point may require a long simulation. Split the work over
// refreshes and keep just the inputs. A second drag replaces the destination.
- (void)continueSeek {
    if (!_seeking)
        return;
    CFTimeInterval deadline = CACurrentMediaTime() + .005;
    const int32_t *commands = _history.bytes;
    while (_position < _target) {
        if (vg_status(_game) != VG_RUNNING || vg_step(_game, commands[_position])) {
            [self fail];
            return;
        }
        ++_position;
        if (CACurrentMediaTime() >= deadline)
            break;
    }
    _frame = vg_read(_game);
    if (!_frame) {
        [self fail];
        return;
    }
    if (_position == _target) {
        _seeking = NO;
        [self finished];
    } else {
        _message = @"Replaying inputs";
        [self stateChanged];
    }
}
- (void)go:(NSUInteger)target {
    [_sound clear];
    [self releaseInput];
    _last = _carry = 0;
    _target = MIN(target, self.count);
    _paused = _seeking = YES;
    _branch = NO;
    if (_target < _position || !_frame) {
        if (vg_reset(_game)) {
            [self fail];
            return;
        }
        _position = 0;
    }
    [self continueSeek];
}
- (void)scrub:(NSSlider *)sender {
    [self go:(NSUInteger)llround(sender.doubleValue)];
}
- (void)back:(id)sender {
    if (!_frame)
        return;
    [self go:_position > (NSUInteger)_frame->hz ? _position - _frame->hz : 0];
    [self.window makeFirstResponder:self];
}
- (NSData *)recording {
    if (!_frame || !_position || _seeking || _position > self.count)
        return nil;
    const int32_t *input = _history.bytes;
    NSMutableArray *pairs = [NSMutableArray array];
    for (NSUInteger i = 0; i < _position;) {
        NSUInteger end = i + 1;
        while (end < _position && input[i] == input[end])
            end++;
        [pairs addObject:@[ @(input[i]), @(end - i) ]];
        i = end;
    }
    NSDictionary *take = @{
        @"format" : _frame->nodeCount ? @"veyra.replay.1" : @"veyra.game-replay.1",
        @"commands" : pairs,
        @"state" : VGState(_frame)
    };
    return [NSJSONSerialization dataWithJSONObject:take options:NSJSONWritingSortedKeys error:NULL];
}
- (void)saveRun:(id)sender {
    if (!_save.enabled)
        return;
    [self lostFocus];
    NSData *data = [self recording];
    if (!data)
        return;
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.title = @"Save recording";
    panel.message = @"Open this file in Studio with the same project. It contains controls and final values.";
    panel.nameFieldStringValue = @"recording.json";
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    if (result != NSModalResponseOK)
                        return;
                    NSError *error = nil;
                    if (![data writeToURL:panel.URL options:NSDataWritingAtomic error:&error])
                        [NSApp presentError:error];
                  }];
}
- (void)takeControl {
    if (_paused)
        [self pauseGame];
    _branch = YES;
}
- (void)keyDown:(NSEvent *)event {
    if (event.isARepeat || _seeking)
        return;
    if (event.keyCode == kVK_Escape) {
        [self pauseGame];
        return;
    }
    if (event.keyCode == kVK_ANSI_R && (event.modifierFlags & NSEventModifierFlagOption)) {
        [self resetGame];
        return;
    }
    if (!_frame || _frame->result != VG_RUNNING) {
        if (event.keyCode == kVK_Space || event.keyCode == kVK_Return)
            [self resetGame];
        return;
    }
    NSString *key = virtualKey(event.keyCode);
    if (key && _bits[key]) {
        [self takeControl];
        _edge |= [_bits[key] unsignedIntValue];
        [_keys addObject:key];
    }
}
- (void)keyUp:(NSEvent *)event {
    NSString *key = virtualKey(event.keyCode);
    if (key)
        [_keys removeObject:key];
}
- (void)flagsChanged:(NSEvent *)event {
    if (_seeking)
        return;
    NSString *key = virtualKey(event.keyCode);
    if (![key hasPrefix:@"Shift"])
        return;
    if ((event.modifierFlags & NSEventModifierFlagShift) == 0) {
        [_keys removeObject:@"ShiftLeft"];
        [_keys removeObject:@"ShiftRight"];
    } else if ([_keys containsObject:key])
        [_keys removeObject:key];
    else if (_bits[key]) {
        [self takeControl];
        [_keys addObject:key];
        _edge |= [_bits[key] unsignedIntValue];
    }
}
- (void)updatePoint:(NSEvent *)event {
    NSPoint pos = [self convertPoint:event.locationInWindow fromView:nil];
    NSRect box = self.playfield;
    _pointer = NSPointInRect(pos, box) || _down;
    if (_pointer) {
        _u = fmin(1, fmax(0, (pos.x - NSMinX(box)) / fmax(1, box.size.width)));
        _v = fmin(1, fmax(0, (pos.y - NSMinY(box)) / fmax(1, box.size.height)));
    }
}
- (void)mouseDown:(NSEvent *)event {
    if (!_frame || _frame->result != VG_RUNNING) {
        [self resetGame];
        return;
    }
    if (_seeking ||
        !NSPointInRect([self convertPoint:event.locationInWindow fromView:nil], self.playfield))
        return;
    [self.window makeFirstResponder:self];
    [self takeControl];
    [self updatePoint:event];
    if (!_pointer)
        return;
    _down = _pressed = YES;
    _pressX = _u;
    _pressY = _v;
}
- (void)mouseUp:(NSEvent *)event {
    _down = NO;
    [self updatePoint:event];
}
- (void)mouseDragged:(NSEvent *)event {
    [self updatePoint:event];
}
- (void)mouseMoved:(NSEvent *)event {
    [self updatePoint:event];
}
- (void)advance:(double)seconds {
    if (_seeking) {
        [self continueSeek];
        return;
    }
    if (_paused || !_frame || _frame->result != VG_RUNNING)
        return;
    _carry += fmin(seconds, .1) * _frame->hz;
    const vg_frame *sampled = NULL;
    int steps = 0;
    while (_carry >= 1) {
        if (_branch) {
            if (_position < self.count)
                [_history setLength:_position * sizeof(int32_t)];
            _branch = NO;
        }
        BOOL replay = _position < self.count;
        int32_t word;
        if (replay)
            word = ((const int32_t *)_history.bytes)[_position];
        else {
            uint32_t actions = _edge;
            for (NSString *key in _keys)
                actions |= [_bits[key] unsignedIntValue];
            word = vg_command(actions, _pointer || _pressed, _pressed || _down,
                              _pressed ? _pressX : _u, _pressed ? _pressY : _v);
        }
        _pressed = NO;
        _edge = 0;
        _carry -= 1;
        if (vg_step(_game, word)) {
            [self fail];
            return;
        }
        if (_sound && !_muted) {
            sampled = vg_read(_game);
            [_sound present:sampled];
        }
        if (!replay && _position < 36000)
            [_history appendBytes:&word length:sizeof(word)];
        _position++;
        steps++;
        if (vg_status(_game) != VG_RUNNING)
            break;
        if (replay && _position == self.count) {
            _paused = YES;
            _carry = 0;
            break;
        }
    }
    if (!steps)
        return;
    _frame = sampled ? sampled : vg_read(_game);
    if (_sound && (_paused || (_frame && _frame->result != VG_RUNNING))) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 2), dispatch_get_main_queue(), ^{
            if (self->_paused || !self->_frame || self->_frame->result != VG_RUNNING)
                [self->_sound clear];
        });
    }
    if (!_frame || _frame->result != VG_RUNNING) {
        [self finished];
        return;
    }
    if (_paused || _frame->tick % 6 < steps)
        [self stateChanged];
    self.needsDisplay = YES;
}
- (void)update:(NSTimer *)timer {
    double now = CACurrentMediaTime();
    if (_last > 0)
        [self advance:now - _last];
    _last = now;
}
- (BOOL)smoke:(NSString *)out {
    if (!_frame || _frame->tick)
        return NO;
    if (!_paused)
        [self pauseGame];
    [self advance:.08];
    if (_frame->tick)
        return NO;
    [self pauseGame];
    [self advance:.1];
    if (!_frame || (!_frame->tick && _frame->hz >= 10))
        return NO;
    [self resetGame];
    if (vg_recorded_count()) {
        [self watch:nil];
        NSUInteger total = vg_recorded_count();
        [self go:total];
        while (_seeking)
            [self continueSeek];
        if (vg_verify(_frame))
            return NO;
        if (out) {
            NSData *take = [self recording];
            if (!take || ![take writeToFile:out options:NSDataWritingWithoutOverwriting error:NULL])
                return NO;
        }
        NSUInteger stop = total / 2;
        [self go:stop];
        while (_seeking)
            [self continueSeek];
        if (!_frame || _position != stop || self.count != total)
            return NO;
        if (out) {
            [self layoutSubtreeIfNeeded];
            NSBitmapImageRep *buf = [self bitmapImageRepForCachingDisplayInRect:self.bounds];
            if (!buf)
                return NO;
            [self cacheDisplayInRect:self.bounds toBitmapImageRep:buf];
            NSData *png = [buf representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            if (![png writeToFile:[out stringByAppendingPathExtension:@"png"]
                          options:NSDataWritingWithoutOverwriting
                            error:NULL])
                return NO;
        }
        [self toggle:nil];
        while (_frame && _position < total && !_paused && _frame->result == VG_RUNNING)
            [self advance:.1];
        if (vg_verify(_frame))
            return NO;
        [self go:0];
        while (_seeking)
            [self continueSeek];
        [self takeControl];
        [self advance:1.02 / _frame->hz];
        if (_frame->hz >= 10 && self.count != 1)
            return NO;
        [self resetGame];
    }
    return _frame && _frame->tick == 0;
}
@end

@interface LocalApp : NSObject <NSApplicationDelegate, NSWindowDelegate>
@property(strong) NSWindow *window;
@property(strong) BoardView *view;
@property(strong) NSTimer *clock;
@end
@implementation LocalApp
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSDictionary *data = VGMetadata();
    CGFloat w = [data[@"width"] doubleValue], h = [data[@"height"] doubleValue];
    NSSize screen = NSScreen.mainScreen.visibleFrame.size;
    CGFloat scale = fmin(1.5, fmin(screen.width * .85 / w, screen.height * .82 / h));
    NSRect frame = NSMakeRect(0, 0, fmax(480, w * scale), fmax(320, h * scale + 86));
    self.window = [[NSWindow alloc]
        initWithContentRect:frame
                  styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable |
                            NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskClosable
                    backing:NSBackingStoreBuffered
                      defer:NO];
    self.window.contentMinSize = NSMakeSize(400, 270);
    self.window.delegate = self;
    self.window.releasedWhenClosed = NO;
    self.window.acceptsMouseMovedEvents = YES;
    self.view = [[BoardView alloc] initWithFrame:frame];
    if (!self.view) {
        [NSApp terminate:nil];
        return;
    }
    self.window.contentView = self.view;
    [self.window center];
    [self.window makeFirstResponder:self.view];
    self.window.title = VGLabel(data[@"name"]);
    NSMenuItem *save = [NSApp.mainMenu.itemArray.firstObject.submenu
        insertItemWithTitle:@"Save recording"
                     action:@selector(saveRun:)
              keyEquivalent:@"s"
                    atIndex:0];
    save.target = self.view;
    [self.window makeKeyAndOrderFront:nil];
    self.clock = [NSTimer scheduledTimerWithTimeInterval:1.0 / 60
                                                  target:self.view
                                                selector:@selector(update:)
                                                userInfo:nil
                                                 repeats:YES];
}
- (void)windowWillClose:(NSNotification *)notification {
    [self.clock invalidate];
    self.clock = nil;
    [self.view releaseInput];
}
- (void)windowDidResignKey:(NSNotification *)notification {
    [self.view lostFocus];
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc > 1 && !strcmp(argv[1], "--audio"))
            return argc == 3 ? VGOfflineAudio([NSString stringWithUTF8String:argv[2]]) : 2;
        if (argc == 3 && !strcmp(argv[1], "--frames"))
            return frames([NSString stringWithUTF8String:argv[2]], nil);
        if (argc == 3 && !strcmp(argv[1], "--capture")) {
            NSString *folder = [NSString stringWithUTF8String:argv[2]];
            return folder.length ? profileRun(folder) : 2;
        }
        if (argc == 2 && !strcmp(argv[1], "--profile"))
            return profileRun(nil);
        if (argc > 1 && !strcmp(argv[1], "--verify"))
            return capture(argc, argv, YES);
        if (argc > 1 && !strcmp(argv[1], "--frame"))
            return capture(argc, argv, NO);
        BOOL live = argc == 2 && !strcmp(argv[1], "--smoke-layer");
        if (live || (argc > 1 && !strcmp(argv[1], "--smoke-view"))) {
            [NSApplication sharedApplication];
            [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
            NSRect frame = NSMakeRect(0, 0, 960, 626);
            NSWindow *test = [[NSWindow alloc] initWithContentRect:frame
                                                         styleMask:NSWindowStyleMaskBorderless
                                                           backing:NSBackingStoreBuffered
                                                             defer:NO];
            BoardView *view = [[BoardView alloc] initWithFrame:frame];
            if (!view)
                return 7;
            test.contentView = view;
#ifdef VG_METAL
            if (live) {
                [test.contentView layoutSubtreeIfNeeded];
                [test.contentView display];
                [CATransaction flush];
                if (!VGSubmittedFrames()) {
                    fputs("No Metal drawable.\n", stderr);
                    return 8;
                }
                puts("Metal layer received a drawable.");
            }
#endif
            if (![view smoke:argc > 2 ? [NSString stringWithUTF8String:argv[2]] : nil])
                return 7;
            puts("AppKit view advanced, paused and reset.");
            return 0;
        }
        if (argc > 1 && strncmp(argv[1], "-psn_", 5) != 0) {
            puts("Run without arguments to play.\n"
                 "--frame TICK output.png   Save one frame\n"
                 "--verify                  Check the recorded run\n"
                 "--profile                 Print simulation and render times as JSON\n"
                 "--frames DIRECTORY        Save the profiled ticks as individual PNGs\n"
                 "--capture DIRECTORY       Save run.json and matching PNGs");
            return 2;
        }
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        NSMenu *bar = [NSMenu new];
        NSMenuItem *appItem = [NSMenuItem new];
        [bar addItem:appItem];
        NSMenu *menu = [NSMenu new];
        [appItem setSubmenu:menu];
        [menu addItemWithTitle:@"Quit"
                        action:@selector(terminate:)
                 keyEquivalent:@"q"];
        NSApp.mainMenu = bar;
        LocalApp *app = [LocalApp new];
        NSApp.delegate = app;
        [NSApp run];
    }
    return 0;
}
