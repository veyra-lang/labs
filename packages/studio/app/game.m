#import "game.h"

// The app chooses all file names, compiler switches, tools and locations.
// Only the generated translation units and the baked mesh vary by project.
static NSURL *at(NSURL *folder, NSString *name) {
    return [folder URLByAppendingPathComponent:name];
}

static NSString *run(NSURL *folder, NSString *tool, NSArray<NSString *> *args) {
    NSTask *task = NSTask.new;
    task.executableURL = [NSURL fileURLWithPath:tool];
    task.currentDirectoryURL = folder;
    task.environment = @{
        @"PATH" : @"/usr/bin:/bin:/usr/sbin:/sbin",
        @"TMPDIR" : NSTemporaryDirectory(),
        @"HOME" : NSHomeDirectory()
    };
    task.arguments = args;
    task.standardInput = NSFileHandle.fileHandleWithNullDevice;
    task.standardOutput = NSFileHandle.fileHandleWithNullDevice;
    NSPipe *log = NSPipe.pipe;
    task.standardError = log;
    NSError *issue = nil;
    if (![task launchAndReturnError:&issue])
        return issue.localizedDescription;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 120 * NSEC_PER_SEC),
                   dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
                     if (task.running)
                         [task terminate];
                   });
    NSMutableData *report = NSMutableData.data;
    for (;;) {
        @autoreleasepool {
            NSData *bytes = log.fileHandleForReading.availableData;
            if (!bytes.length)
                break;
            if (report.length < 2048)
                [report
                    appendData:[bytes subdataWithRange:NSMakeRange(0, MIN(bytes.length,
                                                                          2048 - report.length))]];
        }
    }
    [task waitUntilExit];
    if (task.terminationStatus == 0)
        return nil;
    NSString *text = [[NSString alloc] initWithData:report encoding:NSUTF8StringEncoding];
    return text.length ? text : @"The Mac build stopped. Check the command line developer tools.";
}

static NSString *compile(NSURL *dir, NSURL *target, BOOL scene, BOOL universal) {
    NSFileManager *files = NSFileManager.defaultManager;
    NSError *error = nil;
    NSURL *resources = NSBundle.mainBundle.resourceURL;
    NSURL *support = at(resources, @"Host");
    NSArray *needed = @[ @"board.h", @"drawing.h", @"drawing.m", @"audio.h", @"audio.m", @"player.m" ];
    if (scene)
        needed = [needed arrayByAddingObjectsFromArray:@[ @"metal.h", @"metal.m" ]];
    for (NSString *name in needed)
        if (![files copyItemAtURL:at(support, name) toURL:at(dir, name) error:&error])
            return error.localizedDescription;

    NSURL *bundle = at(dir, @"Game.app"), *contents = at(bundle, @"Contents");
    NSURL *mac = at(contents, @"MacOS"), *data = at(contents, @"Resources");
    for (NSURL *folder in @[ mac, data ])
        if (![files createDirectoryAtURL:folder
                withIntermediateDirectories:YES
                                 attributes:nil
                                      error:&error])
            return error.localizedDescription;
    NSArray *flags = @[ @"-std=c11", @"-O3", @"-ffp-contract=off", @"-fno-math-errno" ];
    if (universal)
        flags = [flags arrayByAddingObjectsFromArray:@[
            @"-arch", @"arm64", @"-arch", @"x86_64", @"-mmacosx-version-min=13.0"
        ]];
    NSArray *args = [flags arrayByAddingObjectsFromArray:@[ @"-c", @"game.c", @"board.c" ]];
    NSString *problem = run(dir, @"/usr/bin/cc", args);
    if (problem)
        return problem;
    NSMutableArray *link = [flags mutableCopy];
    [link addObjectsFromArray:@[
        @"-fobjc-arc", @"player.m", @"audio.m", @"drawing.m", @"game.o", @"board.o", @"-framework", @"AppKit",
        @"-framework", @"CoreGraphics", @"-framework", @"ImageIO", @"-framework", @"QuartzCore",
        @"-framework", @"CoreText", @"-framework", @"AudioToolbox"
    ]];
    if (scene)
        [link addObjectsFromArray:@[ @"-DVG_METAL", @"metal.m", @"-framework", @"Metal", @"-lz" ]];
    [link addObjectsFromArray:@[ @"-o", @"Game.app/Contents/MacOS/Game" ]];
    problem = run(dir, @"/usr/bin/cc", link);
    if (problem)
        return problem;

    if (universal) {
        problem = run(dir, @"/usr/bin/lipo",
                      @[ @"Game.app/Contents/MacOS/Game", @"-verify_arch", @"arm64", @"x86_64" ]);
        if (problem)
            return [@"The build needs both Apple silicon and Intel code. "
                stringByAppendingString:problem];
    }
    NSString *name = target.URLByDeletingPathExtension.lastPathComponent;
    NSMutableDictionary *manifest = [@{
        @"CFBundleName" : name,
        @"CFBundleDisplayName" : name,
        @"CFBundleExecutable" : @"Game",
        @"CFBundleIdentifier" :
            [@"io.github.veyra-lang.game." stringByAppendingString:NSUUID.UUID.UUIDString],
        @"CFBundleShortVersionString" :
            NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"],
        @"CFBundleVersion" : @"1",
        @"CFBundlePackageType" : @"APPL",
        @"CFBundleIconFile" : @"game.icns",
        @"NSHighResolutionCapable" : @YES
    } mutableCopy];
    if (universal)
        manifest[@"LSMinimumSystemVersion"] = @"13.0";
    if (![manifest writeToURL:at(contents, @"Info.plist") error:&error])
        return error.localizedDescription;
    for (NSString *asset in @[ @"game.icns", @"LICENSE.txt" ]) {
        if (![files copyItemAtURL:at(resources, asset) toURL:at(data, asset) error:&error])
            return error.localizedDescription;
    }
    if (scene) {
        if (![files copyItemAtURL:at(support, @"stage.metal")
                            toURL:at(data, @"stage.metal")
                            error:&error])
            return error.localizedDescription;
        if (![files moveItemAtURL:at(dir, @"scene.zlib")
                            toURL:at(data, @"scene.zlib")
                            error:&error])
            return error.localizedDescription;
    }
    problem = run(dir, @"/usr/bin/codesign",
                  @[ @"--force", @"--sign", @"-", @"--timestamp=none", @"Game.app" ]);
    if (problem)
        return problem;
    problem = run(dir, @"/usr/bin/codesign",
                  @[ @"--verify", @"--strict", @"--all-architectures", @"Game.app" ]);
    if (problem)
        return problem;
    if (![files moveItemAtURL:bundle toURL:target error:&error])
        return error.localizedDescription;
    return nil;
}

@interface MacBuild : NSObject
@property(nonatomic, strong) WKWebView *view;
@property(nonatomic, strong) NSURL *target;
@property(nonatomic) BOOL universal;
@property(nonatomic, strong) NSURL *folder;
@property(nonatomic, copy) VSBuildResult done;
@property(nonatomic, copy) NSArray<NSString *> *files;
@property(nonatomic, copy) NSDictionary *sizes;
@property(nonatomic, strong) NSFileHandle *handle;
@end
@implementation MacBuild
- (void)close {
    if (self.handle)
        [self.handle closeAndReturnError:NULL];
    self.handle = nil;
    [self.view evaluateJavaScript:@"window.veyraMacExport?.close()" completionHandler:nil];
}
- (void)finish:(NSString *)message {
    [self close];
    if (self.folder)
        [NSFileManager.defaultManager removeItemAtURL:self.folder error:NULL];
    self.done(message);
}
- (void)write:(NSUInteger)i offset:(NSUInteger)offset {
    if (i == self.files.count) {
        [self close];
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
          NSString *problem = compile(self.folder, self.target, self.files.count == 4, self.universal);
          dispatch_async(dispatch_get_main_queue(), ^{
            [self finish:problem];
          });
        });
        return;
    }
    NSString *name = self.files[i];
    NSUInteger size = [self.sizes[name] unsignedIntegerValue];
    if (!offset) {
        NSURL *path = at(self.folder, name);
        NSError *error = nil;
        if (![NSData.data writeToURL:path options:NSDataWritingWithoutOverwriting error:&error]) {
            [self finish:error.localizedDescription];
            return;
        }
        self.handle = [NSFileHandle fileHandleForWritingToURL:path error:&error];
        if (!self.handle) {
            [self finish:error.localizedDescription];
            return;
        }
    }
    [self.view
        callAsyncJavaScript:@"return window.veyraMacExport.read(name,offset)"
                  arguments:@{@"name" : name, @"offset" : @(offset)}
                    inFrame:nil
             inContentWorld:WKContentWorld.pageWorld
          completionHandler:^(id part, NSError *error) {
            if (error || ![part isKindOfClass:NSString.class] || [part length] > 512 * 1024) {
                [self finish:@"Could not read the generated data."];
                return;
            }
            NSData *data = [[NSData alloc] initWithBase64EncodedString:part options:0];
            if (data.length != MIN(size - offset, 384 * 1024)) {
                [self finish:@"The generated file changed during export."];
                return;
            }
            NSError *writeError = nil;
            if (![self.handle writeData:data error:&writeError]) {
                [self finish:writeError.localizedDescription];
                return;
            }
            NSUInteger end = offset + data.length;
            if (end == size) {
                if (![self.handle closeAndReturnError:&writeError]) {
                    [self finish:writeError.localizedDescription];
                    return;
                }
                self.handle = nil;
                [self write:i + 1 offset:0];
            } else
                [self write:i offset:end];
          }];
}
- (void)begin {
    [self.view callAsyncJavaScript:@"return window.veyraMacExport.prepare()"
                         arguments:@{}
                           inFrame:nil
                    inContentWorld:WKContentWorld.pageWorld
                 completionHandler:^(id reply, NSError *error) {
                   if (error || ![reply isKindOfClass:NSDictionary.class]) {
                       [self finish:@"Wait for the project to open, then try again."];
                       return;
                   }
                   if ([reply[@"problem"] isKindOfClass:NSString.class]) {
                       [self finish:reply[@"problem"]];
                       return;
                   }
                   NSDictionary *sizes = reply[@"sizes"];
                   self.files = @[ @"game.c", @"game.h", @"board.c" ];
                   if (![sizes isKindOfClass:NSDictionary.class]) {
                       [self finish:@"Expected a native project."];
                       return;
                   }
                   if (sizes[@"scene.zlib"])
                       self.files = [self.files arrayByAddingObject:@"scene.zlib"];
                   for (NSString *key in self.files) {
                       id n = sizes[key];
                       if (![n isKindOfClass:NSNumber.class] || [n integerValue] < 1 ||
                           [n integerValue] > 100 * 1024 * 1024) {
                           [self finish:@"Invalid compiler output size."];
                           return;
                       }
                   }
                   self.sizes = sizes;
                   [self write:0 offset:0];
                 }];
}
@end

static void buildGame(WKWebView *editor, NSURL *destination, BOOL universal, VSBuildResult done) {
    if (!destination.isFileURL || ![destination.pathExtension isEqual:@"app"] ||
        [NSFileManager.defaultManager fileExistsAtPath:destination.path]) {
        done(@"Choose a new name ending in .app. An existing game will not be overwritten.");
        return;
    }
    NSURL *parent = destination.URLByDeletingLastPathComponent;
    NSURL *directory = at(parent, [@".veyra-" stringByAppendingString:NSUUID.UUID.UUIDString]);
    NSError *problem = nil;
    if (![NSFileManager.defaultManager createDirectoryAtURL:directory
                                withIntermediateDirectories:NO
                                                 attributes:@{
                                                     NSFilePosixPermissions : @0700
                                                 }
                                                      error:&problem]) {
        done(problem.localizedDescription);
        return;
    }
    MacBuild *build = MacBuild.new;
    build.target = destination;
    build.universal = universal;
    build.folder = directory;
    build.view = editor;
    build.done = done;
    [build begin];
}

void VSBuildGame(WKWebView *editor, NSURL *destination, VSBuildResult done) {
    buildGame(editor, destination, NO, done);
}

void VSBuildUniversalGame(WKWebView *editor, NSURL *destination, VSBuildResult done) {
    buildGame(editor, destination, YES, done);
}
