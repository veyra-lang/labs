#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import "veyra_port.h"

/* Opaque sRGB words arrive from the same C renderer used by the desktop
 * player. The image owns a copy, so the compositor never reads a live frame. */
static UIImage *Picture(vgp_game *game, BOOL rotated) {
    const vgp_layout *layout = vgp_size(game);
    const uint32_t *pixels = vgp_pixels(game);
    if (!pixels || !layout) return nil;
    size_t width = layout->width, height = layout->height;
    CFDataRef copy = CFDataCreate(NULL, (const UInt8 *)pixels, (CFIndex)(width * height * 4));
    if (!copy) return nil;
    CGDataProviderRef data = CGDataProviderCreateWithCFData(copy);
    CGColorSpaceRef colors = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef image = data && colors ? CGImageCreate(width, height, 8, 32, width * 4, colors,
        kCGBitmapByteOrder32Little | kCGImageAlphaNoneSkipFirst, data,NULL,YES,
        kCGRenderingIntentDefault) : NULL;
    UIImage *result = image ? [UIImage imageWithCGImage:image scale:1
        orientation:rotated ? UIImageOrientationRight : UIImageOrientationUp] : nil;
    if (image) CGImageRelease(image);
    if (data) CGDataProviderRelease(data);
    if (colors) CGColorSpaceRelease(colors);
    CFRelease(copy);
    return result;
}
static UIColor *Paint(unsigned color) {
    return [UIColor colorWithRed:(color >> 16 & 255) / 255.0
                           green:(color >> 8 & 255) / 255.0
                            blue:(color & 255) / 255.0 alpha:1];
}
static NSData *Resource(NSString *name) {
    NSURL *url = [NSBundle.mainBundle URLForResource:name withExtension:nil];
    return url ? [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:nil] : nil;
}
static NSURL *LocalFile(NSString *name) {
    NSURL *dir = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                    inDomains:NSUserDomainMask].firstObject;
    if (!dir || ![NSFileManager.defaultManager createDirectoryAtURL:dir
        withIntermediateDirectories:YES attributes:nil error:nil]) return nil;
    return [dir URLByAppendingPathComponent:name];
}

@class VGPlayer;
@interface VGSurface : UIImageView
@property(nonatomic, weak) VGPlayer *player;
@property(nonatomic, weak) UITouch *contact;
@end
@interface VGClock : NSObject
@property(nonatomic, weak) VGPlayer *player;
- (void)frame:(CADisplayLink *)link;
@end
@interface VGControl : UIButton
@end
@implementation VGControl
- (BOOL)accessibilityActivate {
    [self sendActionsForControlEvents:UIControlEventTouchDown];
    [self sendActionsForControlEvents:UIControlEventTouchUpInside];
    return YES;
}
@end

@interface VGPlayer : UIViewController
- (void)suspend;
- (void)frame:(CADisplayLink *)clock;
- (void)touch:(UITouch *)touch phase:(int)phase;
@end

@implementation VGSurface
- (void)touchesBegan:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
    if (!self.contact) {
        self.contact = touches.anyObject;
        [self.player touch:self.contact phase:VGP_DOWN];
    }
}
- (void)touchesMoved:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
    if (self.contact && [touches containsObject:self.contact])
        [self.player touch:self.contact phase:VGP_MOVE];
}
- (void)touchesEnded:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
    if (self.contact && [touches containsObject:self.contact]) {
        [self.player touch:self.contact phase:VGP_UP];
        self.contact = nil;
    }
}
- (void)touchesCancelled:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event {
    if (self.contact) [self.player touch:self.contact phase:VGP_CANCEL];
    self.contact = nil;
}
@end
@implementation VGClock
- (void)frame:(CADisplayLink *)link { [self.player frame:link]; }
@end

@implementation VGPlayer {
    vgp_game *_main, *_preview;
    NSDictionary *_profile;
    VGSurface *_surface;
    UILabel *_title, *_status;
    UIButton *_reset, *_play, *_replay;
    NSMutableArray<UIButton *> *_buttons;
    NSMutableDictionary<NSString *, NSNumber *> *_heldKeys;
    CADisplayLink *_clock;
    CFTimeInterval _previous;
    BOOL _rotated, _testing;
    int _shownTick;
}
- (BOOL)prefersStatusBarHidden { return YES; }
- (BOOL)canBecomeFirstResponder { return YES; }
- (void)dealloc {
    [_clock invalidate];
    vgp_close(_preview);
    vgp_close(_main);
}
- (vgp_game *)game { return _preview ? _preview : _main; }
- (vgp_game *)createGame {
    NSData *art = Resource(@"art.bin");
    vgp_options options;
    vgp_defaults(&options);
    vgp_game *game = NULL;
    int status = vgp_open(&game, &options, art.bytes, art.length);
    return status == VGP_OK ? game : NULL;
}
- (UIButton *)button:(NSString *)name tint:(unsigned)color action:(SEL)action {
    UIButton *b = [UIButton buttonWithType:UIButtonTypeSystem];
    [b setTitle:name forState:UIControlStateNormal];
    b.titleLabel.font = [UIFont systemFontOfSize:13 weight:UIFontWeightSemibold];
    b.titleLabel.adjustsFontSizeToFitWidth = YES;
    b.titleLabel.minimumScaleFactor = .7;
    b.backgroundColor = Paint(color);
    b.tintColor = Paint(color == 0x17343e ? 0xeffbf2 : 0x0a1c24);
    b.layer.cornerRadius = 12;
    b.exclusiveTouch = NO;
    [b addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
    [self.view addSubview:b];
    return b;
}
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = Paint(0x0a1c24);
    self.view.multipleTouchEnabled = YES;
    _status = [UILabel new];
    _status.font = [UIFont systemFontOfSize:14 weight:UIFontWeightMedium];
    _status.textColor = Paint(0xb0c9c4);
    _status.adjustsFontSizeToFitWidth = YES;
    _status.minimumScaleFactor = .78;
    [self.view addSubview:_status];
    NSData *metadata = Resource(@"profile.json");
    _profile = metadata ? [NSJSONSerialization JSONObjectWithData:metadata options:0 error:nil] : nil;
    if (![_profile isKindOfClass:NSDictionary.class] || ![[_profile objectForKey:@"projectSHA256"]
         isEqualToString:[NSString stringWithUTF8String:vgp_project()]] || !(_main = [self createGame])) {
        _status.numberOfLines = 0;
        _status.text = @"Could not open this game. Check its native code and bundled artwork.";
        return;
    }
    _title = [UILabel new];
    _title.font = [UIFont systemFontOfSize:20 weight:UIFontWeightBold];
    _title.textColor = Paint(0xeffbf2);
    _title.text = _profile[@"name"];
    [self.view addSubview:_title];
    _play = [self button:@"Play" tint:0x8ce7c3 action:@selector(toggle)];
    _reset = [self button:@"Reset" tint:0x17343e action:@selector(reset)];
    _replay = [self button:@"Replay" tint:0xffd288 action:@selector(replay)];
    _replay.hidden = !vgp_recorded_count();
    _surface = [VGSurface new];
    _surface.player = self;
    _surface.layer.cornerRadius = 13;
    _surface.clipsToBounds = YES;
    _surface.userInteractionEnabled = YES;
    _surface.multipleTouchEnabled = YES;
    _surface.isAccessibilityElement = YES;
    _surface.accessibilityLabel = _profile[@"goal"];
    _surface.accessibilityTraits = UIAccessibilityTraitAllowsDirectInteraction;
    [self.view addSubview:_surface];
    _buttons = [NSMutableArray array];
    _heldKeys = [NSMutableDictionary dictionary];
    for (NSDictionary *entry in _profile[@"actions"]) {
        if ([entry[@"touch"] isEqualToString:@"none"]) continue;
        VGControl *b = [VGControl buttonWithType:UIButtonTypeCustom];
        b.tag = [entry[@"index"] integerValue];
        b.exclusiveTouch = NO;
        b.layer.cornerRadius = 13;
        BOOL command = [entry[@"touch"] isEqualToString:@"button"];
        b.backgroundColor = Paint(command ? 0xffd288 : 0x17343e);
        [b setTitleColor:Paint(command ? 0x0a1c24 : 0xeffbf2) forState:UIControlStateNormal];
        b.titleLabel.font = [UIFont systemFontOfSize:15 weight:UIFontWeightSemibold];
        b.titleLabel.adjustsFontSizeToFitWidth = YES;
        b.titleLabel.minimumScaleFactor = .68;
        [b addTarget:self action:@selector(push:) forControlEvents:UIControlEventTouchDown];
        [b addTarget:self action:@selector(releaseButton:)
            forControlEvents:UIControlEventTouchUpInside | UIControlEventTouchUpOutside];
        [b addTarget:self action:@selector(cancelButton:) forControlEvents:UIControlEventTouchCancel];
        [_buttons addObject:b];
        [self.view addSubview:b];
    }
    VGClock *proxy = [VGClock new];
    proxy.player = self;
    _clock = [CADisplayLink displayLinkWithTarget:proxy selector:@selector(frame:)];
    _clock.preferredFramesPerSecond = 60;
    _clock.paused = YES;
    [_clock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    _shownTick = -1;
    vgp_pause(_main, 1);
#ifdef VEYRA_TEST
    NSArray *args = NSProcessInfo.processInfo.arguments;
    _testing = [args containsObject:@"-VeyraVerify"] || [args containsObject:@"-VeyraPreview"];
    if (_testing && vgp_recorded_count()) {
        [self replay];
        if ([args containsObject:@"-VeyraVerify"]) [self verifyRecording];
        return;
    }
#endif
    NSURL *file = LocalFile(@"session.vgp");
    NSNumber *length = nil;
    BOOL incompatible = NO;
    if (file && [file getResourceValue:&length forKey:NSURLFileSizeKey error:nil]) {
        NSData *bytes = length.unsignedLongLongValue <= 144052 ? [NSData dataWithContentsOfURL:file] : nil;
        incompatible = !bytes || vgp_load(_main, bytes.bytes, bytes.length) != VGP_OK;
    }
    [self show:YES];
    if (incompatible) _status.text = @"This saved game belongs to a different build.";
}
- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    CGRect box = UIEdgeInsetsInsetRect(self.view.bounds, self.view.safeAreaInsets);
    box = CGRectInset(box, 10, 4);
    if (!_main) { _status.frame = box; return; }
    CGFloat x = box.origin.x, y = box.origin.y, width = box.size.width;
    CGFloat right = CGRectGetMaxX(box);
    BOOL turn = [_profile[@"portrait"] isEqualToString:@"rotate"] && width < box.size.height;
    if (turn != _rotated) {
        _rotated = turn;
        _surface.contact = nil;
        [_heldKeys removeAllObjects];
        vgp_clear(self.game);
        _surface.image = Picture(self.game, _rotated);
    }
    _play.frame = CGRectMake(right - 66, y, 66, 44);
    _reset.frame = CGRectMake(right - 130, y, 60, 44);
    _replay.frame = CGRectMake(right - 200, y, 66, 44);
    _title.frame = CGRectMake(x + 2, y, MAX(0,width - (_replay.hidden ? 138 : 208)), 44);
    _status.frame = CGRectMake(x + 2, y + 45, width - 4, 25);
    NSInteger cols = MAX(2, MIN(5, (NSInteger)floor(width / 54)));
    NSInteger rows = ((NSInteger)_buttons.count + cols - 1) / cols;
    NSDictionary *turns = @{@"left":@"Up", @"right":@"Down", @"up":@"Right", @"down":@"Left"};
    CGFloat bottom = CGRectGetMaxY(box) - 52 * rows;
    NSInteger i = 0;
    for (UIButton *button in _buttons) {
        NSInteger row = i / cols, count = MIN(cols, (NSInteger)_buttons.count - row * cols);
        CGFloat size = width / count;
        button.frame = CGRectMake(x + size * (i % cols) + 2, bottom + 52 * row + 4, size - 4, 46);
        NSDictionary *entry = _profile[@"actions"][button.tag];
        NSString *caption = turn && turns[entry[@"touch"]] ? turns[entry[@"touch"]] : entry[@"label"];
        [button setTitle:caption forState:UIControlStateNormal];
        ++i;
    }
    const vgp_layout *layout = vgp_size(self.game);
    CGFloat a = turn ? layout->height : layout->width, b = turn ? layout->width : layout->height;
    CGFloat top = y + 72;
    CGFloat scale = MAX(0, MIN(width / a, (bottom - top) / b));
    _surface.frame = CGRectMake(x + (width - a * scale) / 2, top + (bottom - top - b * scale) / 2,
                                a * scale, b * scale);
}
- (BOOL)ended {
    const vg_frame *f = vgp_read(self.game);
    return !f || f->result != VG_RUNNING || (_preview && (uint32_t)f->tick >= vgp_recorded_count());
}
- (void)show:(BOOL)force {
    const vg_frame *f = vgp_read(self.game);
    if (!f) {
        _clock.paused = YES;
        _status.text = @"Simulation stopped. Reset to try again.";
        return;
    }
    if (force || _shownTick != f->tick)
        _surface.image = Picture(self.game,_rotated);
    if (force || [self ended] || _shownTick / 12 != f->tick / 12) {
        BOOL done = [self ended];
        BOOL paused = vgp_paused(self.game);
        [_play setTitle:done ? @"Again" : paused ? @"Play" : @"Pause" forState:UIControlStateNormal];
        [_replay setTitle:_preview ? @"Back" : @"Replay" forState:UIControlStateNormal];
        NSString *state = _preview ? (done ? (vgp_verify(_preview) == VGP_OK ? @"Replay verified" : @"Replay changed") : @"Replay")
                            : f->result == VG_WON ? @"You won" : f->result == VG_LOST ? @"Try again"
                            : paused ? @"Ready" : @"Playing";
        NSMutableString *line = [state mutableCopy];
        if (paused && !done) [line appendFormat:@"   ·   %@",_profile[@"goal"]];
        else {
            int count = 0;
            for (NSDictionary *m in _profile[@"observations"]) {
                int i = [m[@"index"] intValue];
                if ([m[@"hidden"] boolValue] || i < 0 || i >= f->valueCount) continue;
                [line appendFormat:@"    ·    %@ %.*f%@",m[@"label"] ?: @"Score",
                    MIN(3,MAX(0,[m[@"digits"] intValue])), f->values[i],m[@"unit"] ?: @""];
                if (++count == 2) break;
            }
        }
        _status.text = line;
        if (done) _clock.paused = YES;
    }
    _shownTick = f->tick;
}
- (void)frame:(CADisplayLink *)link {
    if (!_main || vgp_paused(self.game)) return;
    CFTimeInterval delta = _previous ? MAX(0,link.timestamp - _previous) : 0;
    _previous = link.timestamp;
    int result = vgp_advance(self.game, (uint64_t)llround(MIN(delta,.1)*1e9), NULL);
    if (result != VGP_OK) {
        link.paused = YES;
        _status.text = @"Simulation stopped. Reset to try again.";
        return;
    }
    [self show:NO];
}
- (void)setPaused:(BOOL)paused {
    vgp_pause(self.game,paused);
    _previous=0;
    _clock.paused = paused;
    _surface.contact=nil;
    [_heldKeys removeAllObjects];
    for (UIButton *button in _buttons) button.alpha=1;
    [self show:YES];
}
- (void)toggle {
    if ([self ended]) [self reset];
    else [self setPaused:!vgp_paused(self.game)];
}
- (void)reset {
    if (_preview) vgp_replay_begin(_preview);
    else {
        vgp_reset(_main);
        if (!_testing) {
            NSURL *file = LocalFile(@"session.vgp");
            if (file) [NSFileManager.defaultManager removeItemAtURL:file error:nil];
        }
    }
    [self setPaused:NO];
}
- (void)replay {
    if (_preview) {
        vgp_close(_preview);
        _preview = NULL;
        [self setPaused:YES];
        return;
    }
    [self setPaused:YES];
    _preview = [self createGame];
    if (!_preview || vgp_replay_begin(_preview) != VGP_OK) {
        vgp_close(_preview);
        _preview = NULL;
        _status.text = @"Replay unavailable.";
        return;
    }
    [self setPaused:NO];
}
- (void)touch:(UITouch *)touch phase:(int)phase {
    if (vgp_paused(self.game)) {
        if (phase == VGP_UP) [self toggle];
        return;
    }
    if (_preview || [self ended]) return;
    CGPoint p = [touch locationInView:_surface];
    CGSize size = _surface.bounds.size;
    if (!size.width || !size.height) return;
    double u = MIN(1,MAX(0,p.x / size.width)), v = MIN(1,MAX(0,p.y / size.height));
    vgp_contact(_main,1,VGP_POINTER,phase,_rotated ? v : u, _rotated ? 1-u : v);
}
- (void)push:(UIButton *)b {
    if (_preview || vgp_paused(_main) || [self ended]) return;
    if (vgp_contact(_main,100+(int)b.tag,(int)b.tag,VGP_DOWN,0,0)==VGP_OK) b.alpha=.65;
}
- (void)releaseButton:(UIButton *)b {
    if (!_preview) vgp_contact(_main,100+(int)b.tag,(int)b.tag,VGP_UP,0,0);
    b.alpha=1;
}
- (void)cancelButton:(UIButton *)b {
    if (!_preview) vgp_contact(_main,100+(int)b.tag,(int)b.tag,VGP_CANCEL,0,0);
    b.alpha=1;
}
- (BOOL)keys:(NSSet<UIPress *> *)presses down:(BOOL)pressed {
    if (!_main || _preview) return NO;
    BOOL handled = NO;
    for (UIPress *press in presses) {
        NSString *s=press.key.charactersIgnoringModifiers.uppercaseString;
        if (!s.length) continue;
        if ([s isEqualToString:UIKeyInputEscape]) {
            if(pressed)[self toggle];
            handled = YES;
            continue;
        }
        if (vgp_paused(_main)) continue;
        unsigned code = 0;
        if ([s isEqualToString:UIKeyInputLeftArrow]) code = _rotated ? 4 : 1;
        else if ([s isEqualToString:UIKeyInputRightArrow]) code = _rotated ? 3 : 2;
        else if ([s isEqualToString:UIKeyInputUpArrow]) code = _rotated ? 1 : 3;
        else if ([s isEqualToString:UIKeyInputDownArrow]) code = _rotated ? 2 : 4;
        else if (s.length==1) code = [s characterAtIndex:0];
        unsigned mask = vgp_key(code);
        if (!mask) continue;
        handled = YES;
        if (pressed) _heldKeys[s] = @(mask);
        else [_heldKeys removeObjectForKey:s];
    }
    if (handled) {
        uint32_t mask = 0;
        for (NSNumber *v in _heldKeys.allValues) mask |= v.unsignedIntValue;
        vgp_buttons(_main, mask);
    }
    return handled;
}
- (void)pressesBegan:(NSSet<UIPress *> *)presses withEvent:(UIPressesEvent *)event {
    if (![self keys:presses down:YES]) [super pressesBegan:presses withEvent:event];
}
- (void)pressesEnded:(NSSet<UIPress *> *)presses withEvent:(UIPressesEvent *)event {
    if (![self keys:presses down:NO]) [super pressesEnded:presses withEvent:event];
}
- (void)pressesCancelled:(NSSet<UIPress *> *)presses withEvent:(UIPressesEvent *)event {
    if (![self keys:presses down:NO]) [super pressesCancelled:presses withEvent:event];
}
- (void)suspend {
    if (!_main) return;
    [self setPaused:YES];
    if (_testing) return;
    size_t size=vgp_save_size(_main);
    if (!size) {
        _status.text=@"The session is too long to save.";
        return;
    }
    NSMutableData *data = [NSMutableData dataWithLength:size];
    NSURL *file=LocalFile(@"session.vgp");
    if (!file || vgp_save(_main,data.mutableBytes,size)!=VGP_OK ||
        ![data writeToURL:file options:NSDataWritingAtomic error:nil])
        _status.text=@"The checkpoint could not be saved.";
}
#ifdef VEYRA_TEST
- (void)verifyRecording {
    if (!_preview) return;
    for (int i=0;i<36002 && ![self ended];i++)
        if (vgp_advance(_preview,100000000,NULL)!=VGP_OK) break;
    [self setPaused:YES];
    const vg_frame *frame=vgp_read(_preview);
    if (!frame) return;
    const uint32_t *pixels=vgp_pixels(_preview);
    const vgp_layout *size=vgp_size(_preview);
    uint32_t hash=2166136261u;
    for(size_t i=0;i<(size_t)size->width*size->height;i++) hash=(hash^pixels[i])*16777619u;
    NSDictionary *proof=@{@"tick":@(frame->tick),@"result":@(frame->result),
        @"frame":[NSString stringWithFormat:@"%08x",hash],@"match":(vgp_verify(_preview)==VGP_OK ? @YES : @NO)};
    NSData *json=[NSJSONSerialization dataWithJSONObject:proof options:0 error:nil];
    [json writeToURL:LocalFile(@"verify.json") atomically:YES];
}
#endif
@end

@interface VGScene : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation VGScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
    if (![scene isKindOfClass:UIWindowScene.class]) return;
    self.window=[[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController=[VGPlayer new];
    [self.window makeKeyAndVisible];
}
- (void)sceneWillResignActive:(UIScene *)scene {
    [(VGPlayer *)self.window.rootViewController suspend];
}
- (void)sceneDidDisconnect:(UIScene *)scene {
    [(VGPlayer *)self.window.rootViewController suspend];
    self.window=nil;
}
@end

@interface VGApp : UIResponder <UIApplicationDelegate>
@end
@implementation VGApp
- (UISceneConfiguration *)application:(UIApplication *)application
    configurationForConnectingSceneSession:(UISceneSession *)session
    options:(UISceneConnectionOptions *)options {
    UISceneConfiguration *configuration=[[UISceneConfiguration alloc] initWithName:@"Game"
                                                                     sessionRole:session.role];
    configuration.delegateClass=VGScene.class;
    return configuration;
}
@end
int main(int argc,char **argv){
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,NSStringFromClass(VGApp.class)); }
}
