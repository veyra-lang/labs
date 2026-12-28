// Veyra Studio · macOS. The editor uses bundled pages. Only the application
// can serve these four URLs. Imported projects are data, never navigations.
#import <AppKit/AppKit.h>
#import "game.h"
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *label(NSString *en, NSString *ru) {
    return [NSLocale.preferredLanguages.firstObject hasPrefix:@"ru"] ? ru : en;
}
static NSString *pageName(NSURL *url) {
    if (![url.scheme isEqual:@"vstudio"] || ![url.host isEqual:@"editor"] || url.port || url.user ||
        url.password || url.query)
        return nil;
    for (NSString *page in @[ @"start.html", @"play.html", @"index.html", @"rollback.html" ])
        if ([url.path isEqual:[@"/" stringByAppendingString:page]])
            return page;
    return nil;
}
static BOOL editorPage(NSURL *url) {
    NSString *name = pageName(url);
    return [name isEqual:@"index.html"] || [name isEqual:@"play.html"];
}
static NSURL *address(NSString *file) {
    return [NSURL URLWithString:[@"vstudio://editor/" stringByAppendingString:file]];
}

@interface Pages : NSObject <WKURLSchemeHandler>
@end
@implementation Pages
- (void)webView:(WKWebView *)web startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *url = task.request.URL;
    NSString *name = pageName(url);
    NSData *data = nil;
    if (name && [task.request.HTTPMethod isEqual:@"GET"]) {
        NSURL *file = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:name];
        data = [NSData dataWithContentsOfURL:file options:NSDataReadingMappedIfSafe error:NULL];
    }
    if (!data) {
        [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain
                                                   code:NSURLErrorResourceUnavailable
                                               userInfo:nil]];
        return;
    }
    NSURLResponse *response = [[NSURLResponse alloc] initWithURL:url
                                                        MIMEType:@"text/html"
                                           expectedContentLength:(NSInteger)data.length
                                                textEncodingName:@"utf-8"];
    [task didReceiveResponse:response];
    [task didReceiveData:data];
    [task didFinish];
}
- (void)webView:(WKWebView *)web stopURLSchemeTask:(id<WKURLSchemeTask>)task {
    // All responses finish synchronously on the main queue.
}
@end

@interface Studio : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
                              WKUIDelegate, WKDownloadDelegate, NSMenuItemValidation>
@property(nonatomic, strong) NSWindow *window;
@property(nonatomic, strong) WKWebView *web;
@property(nonatomic, strong) NSURL *temporary;
@property(nonatomic, strong) WKDownload *download;
@property(nonatomic, strong) NSData *pending;
@property(nonatomic, copy) NSString *destination;
@property(nonatomic) BOOL checking;
@property(nonatomic) BOOL building;
@property(nonatomic, copy) NSString *pendingPage;
@property(nonatomic) BOOL closing;
#ifdef VS_QA
@property(nonatomic) NSInteger stage;
@property(nonatomic) NSInteger attempts;
@property(nonatomic, strong) NSURL *tests;
@property(nonatomic, copy) NSString *savedProject;
@property(nonatomic, strong) NSUUID *storeID;
#endif
@end
@implementation Studio

- (void)error:(NSString *)message {
#ifdef VS_QA
    fprintf(stderr, "Studio test: %s\n", message.UTF8String);
    exit(4);
#else
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"Veyra Studio";
    alert.informativeText = message;
    [alert beginSheetModalForWindow:self.window completionHandler:nil];
#endif
}

- (void)load:(NSString *)name {
    NSURL *url = address(name);
    if (!pageName(url))
        return;
    [self.web loadRequest:[NSURLRequest requestWithURL:url]];
}

- (void)webView:(WKWebView *)web
    decidePolicyForNavigationAction:(WKNavigationAction *)action
                    decisionHandler:(void (^)(WKNavigationActionPolicy))answer {
    NSURL *url = action.request.URL;
    if (pageName(url) && action.targetFrame.mainFrame) {
        answer(WKNavigationActionPolicyAllow);
        return;
    }
    if ([url.scheme isEqual:@"blob"] && action.shouldPerformDownload &&
        action.sourceFrame.mainFrame && pageName(web.URL)) {
        answer(WKNavigationActionPolicyDownload);
        return;
    }
    // A guide selected by the user opens in the default browser. Never load
    // external HTML or a project-controlled URL into the editor window.
    if (action.navigationType == WKNavigationTypeLinkActivated && [url.scheme isEqual:@"https"] &&
        [url.host isEqual:@"veyra-lang.github.io"] && !url.port && !url.user && !url.password &&
        [url.path hasPrefix:@"/veyra/"]) {
#ifndef VS_QA
        [NSWorkspace.sharedWorkspace openURL:url];
#endif
    }
    answer(WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)web didFailNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled)
        [self error:error.localizedDescription];
}
- (void)webView:(WKWebView *)web
    didFailProvisionalNavigation:(WKNavigation *)nav
                       withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled &&
        !(error.code == 102 && [error.domain isEqual:@"WebKitErrorDomain"]))
        [self error:error.localizedDescription];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)web {
    [self load:@"start.html"];
    [self error:label(@"The editor closed unexpectedly. Reopen a local draft in My projects.",
                      @"Редактор неожиданно закрылся. Открой черновик в разделе «Мои проекты».")];
}
- (void)webView:(WKWebView *)web
    runOpenPanelWithParameters:(WKOpenPanelParameters *)opts
              initiatedByFrame:(WKFrameInfo *)frame
             completionHandler:(void (^)(NSArray<NSURL *> *))answer {
    if (!frame.mainFrame || !pageName(web.URL)) {
        answer(nil);
        return;
    }
    NSOpenPanel *panel = NSOpenPanel.openPanel;
    panel.canChooseDirectories = NO;
    panel.allowsMultipleSelection = opts.allowsMultipleSelection;
    panel.allowedContentTypes = @[
        UTTypeJSON, UTTypePNG, [UTType typeWithFilenameExtension:@"glb"],
        [UTType typeWithFilenameExtension:@"gltf"]
    ];
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    answer(result == NSModalResponseOK ? panel.URLs : nil);
                  }];
}
- (void)webView:(WKWebView *)web
    runJavaScriptAlertPanelWithMessage:(NSString *)message
                      initiatedByFrame:(WKFrameInfo *)frame
                     completionHandler:(void (^)(void))answer {
    NSAlert *alert = NSAlert.new;
    alert.messageText = @"Veyra Studio";
    alert.informativeText = message;
    [alert beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    answer();
                  }];
}
- (void)webView:(WKWebView *)web
    runJavaScriptConfirmPanelWithMessage:(NSString *)message
                        initiatedByFrame:(WKFrameInfo *)frame
                       completionHandler:(void (^)(BOOL))answer {
    NSAlert *alert = NSAlert.new;
    alert.messageText = @"Veyra Studio";
    alert.informativeText = message;
    [alert addButtonWithTitle:label(@"Continue", @"Продолжить")];
    [alert addButtonWithTitle:label(@"Cancel", @"Отмена")];
    [alert beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    answer(result == NSAlertFirstButtonReturn);
                  }];
}
- (void)webView:(WKWebView *)web
    runJavaScriptTextInputPanelWithPrompt:(NSString *)prompt
                              defaultText:(NSString *)value
                         initiatedByFrame:(WKFrameInfo *)frame
                        completionHandler:(void (^)(NSString *))answer {
    NSAlert *alert = NSAlert.new;
    alert.messageText = prompt;
    NSTextField *field = [[NSTextField alloc] initWithFrame:NSMakeRect(0, 0, 320, 26)];
    field.stringValue = value ?: @"";
    alert.accessoryView = field;
    alert.window.initialFirstResponder = field;
    [alert addButtonWithTitle:@"OK"];
    [alert addButtonWithTitle:label(@"Cancel", @"Отмена")];
    [alert beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    answer(result == NSAlertFirstButtonReturn ? field.stringValue : nil);
                  }];
}

// Capture a local Blob before presenting the save panel. An editor can revoke
// the Blob URL after a few seconds. No project controls a filesystem path.
- (void)webView:(WKWebView *)web
     navigationAction:(WKNavigationAction *)action
    didBecomeDownload:(WKDownload *)download {
    download.delegate = self;
}
- (void)download:(WKDownload *)download
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response
                    newRequest:(NSURLRequest *)request
               decisionHandler:(void (^)(WKDownloadRedirectPolicy))answer {
    answer(WKDownloadRedirectPolicyCancel);
}
- (void)download:(WKDownload *)download
    decideDestinationUsingResponse:(NSURLResponse *)response
                 suggestedFilename:(NSString *)name
                 completionHandler:(void (^)(NSURL *))answer {
    if (self.temporary || ![response.URL.scheme isEqual:@"blob"] || !pageName(self.web.URL) ||
        response.expectedContentLength > 128LL * 1024 * 1024) {
        answer(nil);
        if (self.temporary)
            [self error:label(@"Finish saving the previous file first.",
                              @"Сначала сохрани предыдущий файл.")];
        return;
    }
    NSURL *dir = [NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES];
    NSURL *folder = [dir URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
    if (![NSFileManager.defaultManager createDirectoryAtURL:folder
                                withIntermediateDirectories:NO
                                                 attributes:@{NSFilePosixPermissions : @0700}
                                                      error:NULL]) {
        answer(nil);
        [self error:label(@"Unable to create the temporary export.",
                          @"Не удалось создать временный файл.")];
        return;
    }
    self.temporary = [folder URLByAppendingPathComponent:@"export"];
    self.download = download;
    NSString *proposed = name.lastPathComponent;
    NSCharacterSet *invalid = [NSCharacterSet characterSetWithCharactersInString:@"\\:/\n\r\t"];
    if (!proposed.length || proposed.length > 160 || [proposed hasPrefix:@"."] ||
        [proposed rangeOfCharacterFromSet:invalid].location != NSNotFound)
        proposed = @"project.json";
    self.destination = proposed;
    answer(self.temporary);
}
- (void)clearExport {
    if (self.temporary) {
        [NSFileManager.defaultManager removeItemAtURL:self.temporary error:NULL];
        [NSFileManager.defaultManager removeItemAtURL:self.temporary.URLByDeletingLastPathComponent
                                                error:NULL];
    }
    self.temporary = nil;
    self.destination = nil;
    self.download = nil;
}
- (void)download:(WKDownload *)download
    didFailWithError:(NSError *)error
          resumeData:(NSData *)resume {
    if (download != self.download)
        return;
    [self clearExport];
    [self error:error.localizedDescription];
}
- (void)writeFile:(NSURL *)url {
    NSError *issue = nil;
    NSData *bytes = [NSData dataWithContentsOfURL:self.temporary
                                          options:NSDataReadingMappedIfSafe
                                            error:&issue];
    if (!issue && !bytes.length)
        [self error:label(@"The export was empty.", @"Пустой файл.")];
    if (bytes.length && url.isFileURL) {
        // The only non-test destination comes from an interactive Save panel.
        if ([bytes writeToURL:url options:NSDataWritingAtomic error:&issue]) {
#ifndef VS_QA
            [NSDocumentController.sharedDocumentController noteNewRecentDocumentURL:url];
#endif
        }
    }
    [self clearExport];
    if (issue)
        [self error:issue.localizedDescription];
}
- (void)downloadDidFinish:(WKDownload *)download {
    if (download != self.download)
        return;
#ifdef VS_QA
    [self writeFile:[self.tests URLByAppendingPathComponent:self.destination]];
#else
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.nameFieldStringValue = self.destination;
    panel.canCreateDirectories = YES;
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    if (result == NSModalResponseOK)
                        [self writeFile:panel.URL];
                    else
                        [self clearExport];
                  }];
#endif
}

// The native file menu imports JSON through the same file-input handler
// as the browser. Bytes are passed as an argument, never as JavaScript.
- (void)openSelected:(NSURL *)file {
    NSNumber *size = nil, *regular = nil;
    [file getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
    [file getResourceValue:&regular forKey:NSURLIsRegularFileKey error:NULL];
    NSData *data = nil;
    if (file.isFileURL && regular.boolValue && size.unsignedLongLongValue <= 8388608) {
        data = [NSData dataWithContentsOfURL:file options:NSDataReadingMappedIfSafe error:NULL];
    }
    if (!data.length || data.length > 8388608) {
        [self error:label(@"Choose a Studio file up to 8 MiB.",
                          @"Выбери файл Studio до 8 МиБ.")];
        return;
    }
    id root = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
    if ([root isKindOfClass:NSDictionary.class] && [root[@"format"] isEqual:@"veyra.workspace.1"])
        root = root[@"data"];
    id type = [root isKindOfClass:NSDictionary.class] ? root[@"format"] : nil;
    BOOL board = [type isEqual:@"veyra.game.1"] || [type isEqual:@"veyra.game-replay.1"];
    BOOL scene = [type isEqual:@"veyra.scene.1"] || [type isEqual:@"veyra.replay.1"] ||
                 [type isEqual:@"veyra.scene-project.1"];
    if (!board && !scene) {
        [self error:label(@"Choose the game or scene JSON exported from Studio.",
                          @"Выбери JSON игры или сцены из Studio.")];
        return;
    }
    NSString *page = board ? @"play.html" : @"index.html";
    BOOL compact = ([type isEqual:@"veyra.replay.1"] && !root[@"scene"]) ||
                   ([type isEqual:@"veyra.game-replay.1"] && !root[@"project"]);
    if (compact && ![pageName(self.web.URL) isEqual:page]) {
        [self error:label(@"This recording contains inputs only. Open its game first, then open "
                          @"the recording.",
                          @"В записи есть только команды. Сначала открой соответствующую игру, "
                          @"затем эту запись.")];
        return;
    }
    // The current editor can validate its own file without first throwing
    // away a document. Crossing to another page needs a departure decision.
    if ([pageName(self.web.URL) isEqual:page]) {
        self.pending = data;
        self.pendingPage = page;
        [self importPending];
        return;
    }
    [self checkBeforeLeaving:^(BOOL ok) {
      if (!ok)
          return;
      self.pending = data;
      self.pendingPage = page;
      [self load:[page stringByAppendingString:@"#empty"]];
    }];
}
- (void)importPending {
    if (!self.pending || ![self.pendingPage isEqual:pageName(self.web.URL)])
        return;
    NSData *data = self.pending;
    self.pending = nil;
    self.pendingPage = nil;
    NSString *js =
        @"for(let i=0;i<200;i++){"
         "const target=document.getElementById('openFile');"
         "if(target?.onchange){"
         "const data=Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),dt=new DataTransfer();"
         "dt.items.add(new File([data],'open.json',{type:'application/json'}));"
         "target.files=dt.files;"
         "await target.onchange({target});return true;}"
         "await new Promise(r=>setTimeout(r,25));}return false;";
    [self.web
        callAsyncJavaScript:js
                  arguments:@{@"raw" : [data base64EncodedStringWithOptions:0]}
                    inFrame:nil
             inContentWorld:WKContentWorld.pageWorld
          completionHandler:^(id reply, NSError *error) {
            if (error || ![reply boolValue])
                [self
                    error:label(
                              @"Could not open this file. Start a project and choose Open a file.",
                              @"Не удалось открыть файл. Создай проект и выбери «Открыть файл».")];
          }];
}
- (void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)nav {
    [self importPending];
}
- (void)checkBeforeLeaving:(void (^)(BOOL approved))done {
    if (self.checking || self.temporary || self.pending) {
        done(NO);
        return;
    }
    if (!editorPage(self.web.URL)) {
        dispatch_async(dispatch_get_main_queue(), ^{ done(YES); });
        return;
    }
    self.checking = YES;
    NSString *status =
        @"const editor=document.getElementById('app')||document.getElementById('workspace');"
         "if(typeof editor?.prepareDeparture==='function')return await editor.prepareDeparture();"
         "return ['saved','template'].includes(editor?.dataset.storage);";
    [self.web callAsyncJavaScript:status
                        arguments:@{}
                          inFrame:nil
                   inContentWorld:WKContentWorld.pageWorld
                completionHandler:^(id reply, NSError *error) {
                  self.checking = NO;
                  done(!error && [reply boolValue] && !self.temporary);
                }];
}
- (void)openDocument:(id)sender {
    if (self.pending || self.checking || self.temporary || self.building)
        return;
    NSOpenPanel *panel = NSOpenPanel.openPanel;
    panel.allowedContentTypes = @[ UTTypeJSON ];
    panel.canChooseDirectories = NO;
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    if (result == NSModalResponseOK)
                        [self openSelected:panel.URL];
                  }];
}
- (void)buildGame:(id)sender {
    if (self.pending || self.building || self.temporary || !editorPage(self.web.URL))
        return;
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.title = label(@"Build Mac game", @"Собрать игру для Mac");
    panel.message = label(@"Give your game a new name. Building uses Apple’s command line tools. "
                          @"Only build projects you trust. The app will not open automatically.",
                          @"Дай игре новое имя. Для сборки нужны инструменты разработчика Apple. "
                          @"Собирай только проверенные проекты. Игра не запустится автоматически.");
    panel.nameFieldStringValue = @"Game.app";
    panel.prompt = label(@"Build", @"Собрать");
    panel.allowedContentTypes = @[ UTTypeApplicationBundle ];
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse result) {
                    if (result != NSModalResponseOK)
                        return;
                    self.building = YES;
                    NSURL *url = panel.URL;
                    NSPanel *progress =
                        [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 368, 98)
                                                   styleMask:NSWindowStyleMaskTitled
                                                     backing:NSBackingStoreBuffered
                                                       defer:NO];
                    NSTextField *status =
                        [NSTextField labelWithString:label(@"Compiling the game on this Mac…",
                                                           @"Сборка игры на этом Mac…")];
                    status.frame = NSMakeRect(20, 54, 326, 22);
                    NSProgressIndicator *bar =
                        [[NSProgressIndicator alloc] initWithFrame:NSMakeRect(20, 22, 326, 20)];
                    bar.indeterminate = YES;
                    [bar startAnimation:nil];
                    [progress.contentView addSubview:status];
                    [progress.contentView addSubview:bar];
                    [self.window beginSheet:progress completionHandler:nil];
                    VSBuildGame(self.web, url, ^(NSString *problem) {
                      [self.window endSheet:progress];
                      self.building = NO;
                      if (problem)
                          [self error:problem];
                      else
                          [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[ url ]];
                    });
                  }];
}
- (void)go:(NSMenuItem *)item {
    [self checkBeforeLeaving:^(BOOL ok) {
      if (ok)
          [self load:item.representedObject];
    }];
}
- (void)performButton:(NSMenuItem *)item {
    if (!editorPage(self.web.URL))
        return;
    [self.web callAsyncJavaScript:@"for(const id of keys){const "
                                  @"button=document.getElementById(id);if(button&&!button.disabled)"
                                  @"{button.click();return true}}return false"
                        arguments:@{@"keys" : item.representedObject}
                          inFrame:nil
                   inContentWorld:WKContentWorld.pageWorld
                completionHandler:^(id value, NSError *error) {
                  if (error || ![value boolValue])
                      NSBeep();
                }];
}
- (BOOL)validateMenuItem:(NSMenuItem *)item {
    if (self.building || self.checking || self.pending || self.temporary)
        return NO;
    if (item.action == @selector(performButton:) || item.action == @selector(buildGame:)) {
        return !self.web.loading && !self.temporary && editorPage(self.web.URL);
    }
    return !self.checking && !self.pending && !self.temporary;
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if (self.closing)
        return NSTerminateNow;
    if (self.checking || self.pending || self.temporary || self.building) {
        NSBeep();
        return NSTerminateCancel;
    }
    [self checkBeforeLeaving:^(BOOL ok) {
      self.closing = ok;
      [sender replyToApplicationShouldTerminate:ok];
    }];
    return NSTerminateLater;
}
- (BOOL)windowShouldClose:(NSWindow *)window {
    if (self.closing)
        return YES;
    [NSApp terminate:nil];
    return NO;
}
- (void)applicationWillTerminate:(NSNotification *)note {
    [self clearExport];
}

- (NSMenu *)submenu:(NSString *)title {
    NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
    NSMenuItem *entry = [[NSMenuItem alloc] initWithTitle:title action:nil keyEquivalent:@""];
    [NSApp.mainMenu addItem:entry];
    entry.submenu = menu;
    return menu;
}
- (void)button:(NSMenu *)menu name:(NSString *)title key:(NSString *)key value:(id)value {
    SEL action = [value isKindOfClass:NSArray.class] ? @selector(performButton:) : @selector(go:);
    NSMenuItem *item = [menu addItemWithTitle:title action:action keyEquivalent:key];
    item.representedObject = value;
    item.target = self;
}
- (void)makeMenu {
    NSApp.mainMenu = NSMenu.new;
    NSMenu *app = [self submenu:@"Veyra Studio"];
    [app addItemWithTitle:label(@"About Veyra Studio", @"О программе Veyra Studio")
                   action:@selector(orderFrontStandardAboutPanel:)
            keyEquivalent:@""];
    [app addItem:NSMenuItem.separatorItem];
    [app addItemWithTitle:label(@"Hide Veyra Studio", @"Скрыть Veyra Studio")
                   action:@selector(hide:)
            keyEquivalent:@"h"];
    [app addItemWithTitle:label(@"Quit Veyra Studio", @"Завершить Veyra Studio")
                   action:@selector(terminate:)
            keyEquivalent:@"q"];
    NSMenu *file = [self submenu:label(@"File", @"Файл")];
    [self button:file name:label(@"Projects", @"Проекты") key:@"1" value:@"start.html"];
    [self button:file
            name:label(@"New 2D board", @"Новая игра 2D")
             key:@"2"
           value:@"play.html#empty"];
    [self button:file name:label(@"New stage", @"Новая сцена") key:@"3" value:@"index.html#empty"];
    [self button:file name:label(@"Network game", @"Сетевая игра") key:@"4" value:@"rollback.html"];
    [file addItem:NSMenuItem.separatorItem];
    [file addItemWithTitle:label(@"Open…", @"Открыть…")
                    action:@selector(openDocument:)
             keyEquivalent:@"o"]
        .target = self;
    [self button:file name:label(@"Save a copy…", @"Сохранить копию…") key:@"s" value:@[ @"save" ]];
    [file addItemWithTitle:label(@"Build Mac game…", @"Собрать игру для Mac…")
                    action:@selector(buildGame:)
             keyEquivalent:@"b"]
        .target = self;
    [self button:file
            name:label(@"Export…", @"Экспорт…")
             key:@"e"
           value:@[ @"export", @"publish" ]];
    [file addItem:NSMenuItem.separatorItem];
    [file addItemWithTitle:label(@"Close", @"Закрыть")
                    action:@selector(performClose:)
             keyEquivalent:@"w"];
    NSMenu *edit = [self submenu:label(@"Edit", @"Правка")];
    [edit addItemWithTitle:label(@"Undo", @"Отменить")
                    action:NSSelectorFromString(@"undo:")
             keyEquivalent:@"z"];
    [edit addItemWithTitle:label(@"Redo", @"Повторить")
                    action:NSSelectorFromString(@"redo:")
             keyEquivalent:@"Z"];
    [edit addItem:NSMenuItem.separatorItem];
    [edit addItemWithTitle:label(@"Cut", @"Вырезать") action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:label(@"Copy", @"Скопировать")
                    action:@selector(copy:)
             keyEquivalent:@"c"];
    [edit addItemWithTitle:label(@"Paste", @"Вставить")
                    action:@selector(paste:)
             keyEquivalent:@"v"];
    [edit addItemWithTitle:label(@"Select All", @"Выделить всё")
                    action:@selector(selectAll:)
             keyEquivalent:@"a"];
    NSMenu *game = [self submenu:label(@"Game", @"Игра")];
    [self button:game
            name:label(@"Play or pause", @"Играть или приостановить")
             key:@"p"
           value:@[ @"play" ]];
    [self button:game name:label(@"One step", @"Один шаг") key:@"." value:@[ @"one", @"step" ]];
    [self button:game
            name:label(@"Stop and edit", @"К редактированию")
             key:@"r"
           value:@[ @"stop" ]];
    [self button:game
            name:label(@"Undo scene change", @"Отменить правку сцены")
             key:@""
           value:@[ @"undo" ]];
    [self button:game
            name:label(@"Redo scene change", @"Вернуть правку сцены")
             key:@""
           value:@[ @"redo" ]];
    NSMenu *window = [self submenu:label(@"Window", @"Окно")];
    NSApp.windowsMenu = window;
    [window addItemWithTitle:label(@"Minimise", @"Свернуть")
                      action:@selector(performMiniaturize:)
               keyEquivalent:@"m"];
    [window addItemWithTitle:label(@"Zoom", @"Масштаб")
                      action:@selector(performZoom:)
               keyEquivalent:@""];
    [window addItemWithTitle:label(@"Toggle Full Screen", @"На весь экран")
                      action:@selector(toggleFullScreen:)
               keyEquivalent:@"f"]
        .keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [self makeMenu];
    WKWebViewConfiguration *config = WKWebViewConfiguration.new;
    [config setURLSchemeHandler:Pages.new forURLScheme:@"vstudio"];
    config.preferences.javaScriptCanOpenWindowsAutomatically = NO;
    config.applicationNameForUserAgent = @"VeyraStudio";
#ifdef VS_QA
    self.tests = [NSURL fileURLWithPath:NSProcessInfo.processInfo.arguments.lastObject
                            isDirectory:YES];
    if (@available(macOS 14.0, *)) {
        self.storeID = [[NSUUID alloc] initWithUUIDString:NSProcessInfo.processInfo.arguments[2]];
        if (!self.storeID)
            [self error:@"Expected isolated test store."];
        if ([NSProcessInfo.processInfo.arguments containsObject:@"cleanup"]) {
            [WKWebsiteDataStore removeDataStoreForIdentifier:self.storeID
                                           completionHandler:^(NSError *error) {
                                             if (error)
                                                 [self error:error.description];
                                             exit(0);
                                           }];
            return;
        }
        config.websiteDataStore = [WKWebsiteDataStore dataStoreForIdentifier:self.storeID];
    } else
        [self error:@"Use macOS 14 or newer for isolated integration tests."];
    self.stage = [NSProcessInfo.processInfo.arguments containsObject:@"second"] ? 6 : 0;
#endif
    NSRect visible = NSScreen.mainScreen.visibleFrame;
    CGFloat width = MIN(1480, visible.size.width * .93);
    CGFloat height = MIN(960, visible.size.height * .9);
    NSRect frame = NSMakeRect(0, 0, width, height);
    self.window = [[NSWindow alloc]
        initWithContentRect:frame
                  styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                            NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
                    backing:NSBackingStoreBuffered
                      defer:NO];
    self.window.releasedWhenClosed = NO;
    self.window.title = @"Veyra Studio";
    self.window.minSize = NSMakeSize(660, 500);
    self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window.delegate = self;
    self.window.tabbingMode = NSWindowTabbingModeDisallowed;
    self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
    self.web = [[WKWebView alloc] initWithFrame:frame configuration:config];
    self.web.UIDelegate = self;
    self.web.navigationDelegate = self;
    self.web.allowsBackForwardNavigationGestures = NO;
    self.web.underPageBackgroundColor = [NSColor colorWithSRGBRed:.1 green:.115 blue:.13 alpha:1];
    self.window.contentView = self.web;
    [self.window center];
#ifdef VS_QA
    self.window.ignoresMouseEvents = YES;
    self.window.alphaValue = .01;
    [self.window orderBack:nil];
    [self load:@"start.html#orchard/en/tick/123"];
    [self performSelector:@selector(runChecks) withObject:nil afterDelay:.12];
#else
    [self.window setFrameAutosaveName:@"VeyraStudioWindow"];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    [self load:@"start.html"];
#endif
}
#ifdef VS_QA
#include "studio-app-check.h"
#endif
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:
#ifdef VS_QA
                   NSApplicationActivationPolicyAccessory
#else
                   NSApplicationActivationPolicyRegular
#endif
        ];
        Studio *delegate = Studio.new;
        NSApp.delegate = delegate;
        [NSApp run];
        return 0;
    }
}
