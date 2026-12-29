// Compiled into a separate test bundle. Testing never reads the user's
// profile. The second process reopens the first process's named scratch store.
- (void)runChecks {
    if (++self.attempts > 90) {
        NSLog(@"Stopped at %ld, page %@", (long)self.stage, self.web.URL);
        [self error:@"Editor did not become ready."];
    }
    if (self.web.loading) {
        [self later];
        return;
    }
    NSString *status =
        @"const el=id=>document.getElementById(id);"
         "const s=el('projectName')?.textContent||el('name')?.textContent||'';"
         "return "
         "{path:location.pathname,origin:location.origin,s,storage:document."
         "querySelector('[data-storage]')?.dataset.storage||'',"
         "draft:el('editor')?.value.includes('after "
         "restart')||false,ready:!!el('openFile')?.onchange,"
         "guard:!!el('unsaved')?.open,dirty:!!el('editor')?.value.includes('native draft'),"
         "failedCheck:el('diagnostic')?.textContent.includes('original tests')||false,"
         "mode:document.getElementById('workspace')?.dataset.mode||'',link:el('"
         "saved')?.querySelector('a')?.href||'',"
         "url:location.hash,confirmed:parseInt(el('confirmed')?.textContent)||0,"
         "race:document.body?.dataset.mode||'',visibility:document.visibilityState,wasm:typeof "
         "WebAssembly,canvas:document.querySelectorAll('canvas').length,error:el('"
         "status')?.textContent||el('message')?.textContent||''}";
    [self.web callAsyncJavaScript:status
        arguments:@{}
        inFrame:nil
        inContentWorld:WKContentWorld.pageWorld
        completionHandler:^(id reply, NSError *error) {
          if (error)
              [self error:error.description];
          NSDictionary *value = reply;
          if (![value isKindOfClass:NSDictionary.class] ||
              ![value[@"origin"] isEqual:@"vstudio://editor"] ||
              ![value[@"wasm"] isEqual:@"object"])
              [self error:@"Bad origin or missing WebAssembly"];
          if (self.attempts == 2 || self.attempts % 30 == 0)
              NSLog(@"%ld: %@", (long)self.stage, value);
          [self inspect:value];
        }];
}
- (void)later {
    [self performSelector:@selector(runChecks) withObject:nil afterDelay:.12];
}
- (void)next:(NSInteger)i {
    NSLog(@"Step %ld passed", (long)self.stage);
    self.attempts = 0;
    self.stage = i;
    [self later];
}
- (void)js:(NSString *)code then:(NSInteger)i {
    [self.web evaluateJavaScript:code
               completionHandler:^(id value, NSError *error) {
                 if (error)
                     [self error:error.description];
                 if ([value isEqual:@NO])
                     [self error:@"Editor check returned false"];
                 [self next:i];
               }];
}
- (BOOL)gotFile:(NSString *)name {
    return [NSFileManager.defaultManager
               fileExistsAtPath:[self.tests.path stringByAppendingPathComponent:name]] &&
           !self.temporary;
}
- (void)compileGame:(NSString *)name step:(NSString *)step then:(NSInteger)next {
    NSURL *file = [self.tests URLByAppendingPathComponent:name];
    NSString *code = [NSString stringWithFormat:@"document.getElementById('%@').click()", step];
    [self.web evaluateJavaScript:code
               completionHandler:^(id reply, NSError *error) {
                 if (error)
                     [self error:error.description];
                 NSButton *option = universalMacOption();
                 if (option.state != NSControlStateValueOff || !option.toolTip.length)
                     [self error:@"A new Mac export should default to this Mac."];
                 if ([NSProcessInfo.processInfo.arguments containsObject:@"--universal"]) {
                     [option performClick:nil];
                     if (option.state != NSControlStateValueOn)
                         [self error:@"The universal Mac option did not switch on."];
                 }
                 buildSelectedGame(self.web, file, option, ^(NSString *problem) {
                   if (problem)
                       [self error:problem];
                   buildSelectedGame(self.web, file, option, ^(NSString *err) {
                     if (!err)
                         [self error:@"A second build replaced the first."];
                     NSLog(@"Exported %@", name);
                     [self next:next];
                   });
                 });
               }];
}
// Ask WebKit for this isolated web view's own pixels only. Captures contain
// built-in examples. The test target has no access to production drafts.
- (void)capture:(NSString *)name then:(void (^)(void))action {
    dispatch_after(
        dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
          WKSnapshotConfiguration *config = WKSnapshotConfiguration.new;
          config.afterScreenUpdates = YES;
          config.snapshotWidth = @1180;
          [self.web takeSnapshotWithConfiguration:config
                                completionHandler:^(NSImage *image, NSError *err) {
                                  if (!image || err)
                                      [self error:err.localizedDescription ?: @"No editor pixels."];
                                  NSBitmapImageRep *pixels =
                                      [NSBitmapImageRep imageRepWithData:image.TIFFRepresentation];
                                  NSData *png =
                                      [pixels representationUsingType:NSBitmapImageFileTypePNG
                                                           properties:@{}];
                                  NSURL *url =
                                      [self.tests URLByAppendingPathComponent:
                                                      [name stringByAppendingPathExtension:@"png"]];
                                  if (pixels.pixelsWide < 800 || ![png
                                                                     writeToURL:url
                                                                        options:NSDataWritingAtomic
                                                                          error:&err])
                                      [self error:err.localizedDescription ?: @"Small snapshot."];
                                  action();
                                }];
        });
}
- (void)inspect:(NSDictionary *)v {
    NSString *name = v[@"s"];
    BOOL board = [v[@"path"] isEqual:@"/play.html"] && [v[@"ready"] boolValue];
    BOOL scene = [v[@"path"] isEqual:@"/index.html"] && [v[@"ready"] boolValue];
    BOOL saved = [v[@"storage"] isEqual:@"saved"];
    switch (self.stage) {
    case 0:
        if ([name isEqual:@"Orchard run"] && [v[@"canvas"] intValue]) {
            [self capture:@"projects"
                     then:^{
                       [self js:@"document.getElementById('edit').click()" then:1];
                     }];
            return;
        }
        break;
    case 1:
        if (scene && name.length) {
            [self capture:@"stage"
                     then:^{
                       [self js:@"document.getElementById('one').click();document.getElementById('"
                                @"stop')."
                                @"click();document.getElementById('save').click()"
                           then:2];
                     }];
            return;
        }
        break;
    case 2:
        if ([self gotFile:@"scene.json"]) {
            [self load:@"play.html#sparks/en"];
            [self next:3];
            return;
        }
        break;
    case 3:
        if (board && [name containsString:@"Five sparks"]) {
            [self capture:@"board"
                     then:^{
                       [self js:@"document.getElementById('step').click();document.getElementById('"
                                @"stop')."
                                @"click();document.getElementById('save').click()"
                           then:4];
                     }];
            return;
        }
        break;
    case 4:
        if ([self gotFile:@"game.json"]) {
            [self js:@"(()=>{const e=document.getElementById('editor');e.value+='\\n// after "
                     @"restart\\n';e.dispatchEvent(new Event('input',{bubbles:true}));return "
                     @"true})()"
                then:5];
            return;
        }
        break;
    case 5:
        if (saved && [v[@"draft"] boolValue] && [v[@"url"] hasPrefix:@"#draft/"]) {
            NSLog(@"Saved code draft to isolated store");
            [self load:@"start.html#orchard/en"];
            [self next:6];
            return;
        }
        break;
    case 6:
        if ([name isEqual:@"Orchard run"]) {
            [self js:@"document.getElementById('recent').click()" then:7];
            return;
        }
        break;
    case 7:
        if ([v[@"link"] containsString:@"play.html#draft/"]) {
            [self js:@"document.getElementById('saved').querySelector('a').click()" then:8];
            return;
        }
        break;
    case 8:
        if (board && [v[@"draft"] boolValue]) {
            if ([NSProcessInfo.processInfo.arguments containsObject:@"first"]) {
                NSLog(@"Local draft recovered in the same process.");
                [NSApp terminate:nil];
                return;
            }
            [self openSelected:[self.tests URLByAppendingPathComponent:@"scene.json"]];
            [self next:9];
            return;
        }
        break;
    case 9:
        if (scene && [name containsString:@"Orchard"] && saved) {
            [self compileGame:@"Fruit.app" step:@"one" then:11];
            return;
        }
        break;
    case 10:
        if (board && [name containsString:@"Five sparks"] && saved) {
            [self compileGame:@"Lights.app" step:@"step" then:12];
            return;
        }
        break;
    case 11:
        [self openSelected:[self.tests URLByAppendingPathComponent:@"game.json"]];
        [self next:10];
        return;
    case 12:
        NSLog(@"Confirmed two native opens and two downloads.");
        [self js:@"(()=>{const e=k=>document.getElementById(k);e('stop').click();"
                  "const code=e('editor');code.value=code.value.replace('lit += 1','lit += 2');"
                  "code.dispatchEvent(new Event('input',{bubbles:true}));e('validate').click();"
                  "return true})()"
            then:18];
        return;
    case 18:
        if (board && [v[@"failedCheck"] boolValue] && saved) {
            [self js:@"(()=>{const e=k=>document.getElementById(k);"
                      "const code=e('editor');code.dispatchEvent(new KeyboardEvent('keydown',"
                      "{key:'Enter',metaKey:true,bubbles:true,cancelable:true}));"
                      "if(!e('ruleGuard').open)return false;e('keepDraft').click();"
                      "IDBObjectStore.prototype.put=function(){throw new "
                      "DOMException('Full','QuotaExceededError')};"
                      "code.value+='\\n// native draft\\n';"
                      "code.dispatchEvent(new Event('input',{bubbles:true}));return true})()"
                then:19];
            return;
        }
        break;
    case 19:
        if (board && [v[@"storage"] isEqual:@"failed"] && [v[@"dirty"] boolValue]) {
            // A file in the same editor must not replace the live page.
            [self openSelected:[self.tests URLByAppendingPathComponent:@"game.json"]];
            [self next:20];
            return;
        }
        break;
    case 20:
        if (board && [v[@"guard"] boolValue] && [v[@"dirty"] boolValue]) {
            [self capture:@"backup"
                     then:^{ [self js:@"document.getElementById('backupWork').click()" then:21]; }];
            return;
        }
        break;
    case 21:
        if ([self gotFile:@"working-copy.json"] && [v[@"guard"] boolValue]) {
            [self js:@"document.getElementById('keepEditing').click()" then:22];
            return;
        }
        break;
    case 22:
        if (board && ![v[@"guard"] boolValue] && [v[@"dirty"] boolValue]) {
            // Command-O into a different editor takes the native guard.
            [self openSelected:[self.tests URLByAppendingPathComponent:@"scene.json"]];
            [self next:23];
            return;
        }
        break;
    case 23:
        if (board && [v[@"guard"] boolValue] && [v[@"dirty"] boolValue]) {
            [self js:@"document.getElementById('keepEditing').click()" then:24];
            return;
        }
        break;
    case 24:
        if (board && !self.checking && ![v[@"guard"] boolValue] && [v[@"dirty"] boolValue]) {
            NSMenuItem *item = NSMenuItem.new;
            item.representedObject = @"start.html#orchard";
            [self go:item];
            [self next:25];
            return;
        }
        break;
    case 25:
        if (board && [v[@"guard"] boolValue] && [v[@"dirty"] boolValue]) {
            NSLog(@"Protected same-editor file, another editor and native project menu.");
            [self js:@"document.getElementById('leaveProject').click()" then:13];
            return;
        }
        break;
    case 13:
        if ([v[@"path"] isEqual:@"/start.html"] && [v[@"canvas"] intValue]) {
            [self js:@"document.getElementById('rollback').click()" then:14];
            return;
        }
        break;
    case 14:
        if ([v[@"path"] isEqual:@"/rollback.html"] && [v[@"canvas"] intValue]) {
            NSMenuItem *item = NSMenuItem.new;
            item.action = @selector(buildGame:);
            if ([self validateMenuItem:item] || editorPage(self.web.URL) ||
                ![v[@"url"] isEqual:@""])
                [self error:@"Incorrect menu command or address for a network game."];
            [self js:@"document.getElementById('start').click()" then:15];
            return;
        }
        break;
    case 15:
        [self js:@"(()=>{const el=k=>document.getElementById(k);"
                  "if(el('steer').hidden || el('switch').disabled)return false;"
                  "el('switch').click();el('dash').click();return true})()"
            then:16];
        return;
    case 16: {
        // A hidden WKWebView suspends requestAnimationFrame. Check a
        // complete replay through the same buttons a player would use.
        [self
            capture:@"lantern"
               then:^{
                 [self js:@"(()=>{const el=k=>document.getElementById(k);"
                           "el('lesson').click();if(!el('lessonView').open)return false;"
                           "el('predicted').click();const score=()=>el('lessonScore').textContent;"
                           "const prediction=score();el('corrected').click();"
                           "if(score()===prediction||!el('lessonText').textContent.includes('16.'))"
                           "return false;"
                           "el('counter').click();return score()===prediction;})()"
                     then:17];
               }];
        return;
    }
    case 17:
        NSLog(@"Opened a local race. Verified a late interception and an evasive dash.");
        [NSApp terminate:nil];
        return;
    }
    [self later];
}
