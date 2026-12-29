#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

// All WebAssembly, images, styles and controls are embedded in game.html.
@interface GameController : UIViewController <WKNavigationDelegate>
@property(nonatomic,strong) WKWebView *game;
@property(nonatomic,strong) NSURL *file;
@end

@implementation GameController
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor colorWithRed:0.047 green:0.106 blue:0.208 alpha:1];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];
    config.allowsInlineMediaPlayback = YES;
    self.game = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.game.navigationDelegate = self;
    self.game.multipleTouchEnabled = YES;
    self.game.scrollView.scrollEnabled = NO;
    self.game.scrollView.bounces = NO;
    self.game.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    self.game.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.game];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.game.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [self.game.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],
        [self.game.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [self.game.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor]
    ]];
    self.file = [NSBundle.mainBundle URLForResource:@"game" withExtension:@"html"];
    if (self.file) [self.game loadFileURL:self.file allowingReadAccessToURL:self.file];
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    NSURL *url = action.request.URL;
    BOOL local = url.isFileURL && [[url URLByStandardizingPath].path isEqual:self.file.URLByStandardizingPath.path];
    handler(local ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view {
    [view loadFileURL:self.file allowingReadAccessToURL:self.file];
}
#ifdef VEYRA_TEST
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    if (![NSProcessInfo.processInfo.arguments containsObject:@"--verify-game"]) return;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1500 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        NSString *script = @"(()=>{const canvas=document.querySelector('canvas'),e=document.querySelector('[role=alert]:not([hidden]),#error:not([hidden])');return JSON.stringify({title:document.title,width:canvas?.width,height:canvas?.height,touch:document.querySelectorAll('[data-control]').length,error:e?.textContent||'',wasm:typeof WebAssembly==='object'})})()";
        [view evaluateJavaScript:script completionHandler:^(id value, NSError *error) {
            NSURL *dir = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask][0];
            NSString *text = error ? @"{\"error\":\"WebKit runtime failed\"}" : value;
            [text writeToURL:[dir URLByAppendingPathComponent:@"status.json"] atomically:YES encoding:NSUTF8StringEncoding error:nil];
        }];
    });
}
#endif
@end

@interface GameDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation GameDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
    self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    self.window.rootViewController = [GameController new];
    [self.window makeKeyAndVisible];
    return YES;
}
- (void)applicationWillResignActive:(UIApplication *)application {
    GameController *root = (GameController *)self.window.rootViewController;
    [root.game evaluateJavaScript:@"window.dispatchEvent(new Event('blur'))" completionHandler:nil];
}
@end
int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(GameDelegate.class)); }
}
