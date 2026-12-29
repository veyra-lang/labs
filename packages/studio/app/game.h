// Only called from a user-initiated native build in the bundled editor.
#import <Foundation/Foundation.h>
#import <WebKit/WebKit.h>

typedef void (^VSBuildResult)(NSString *problem);
void VSBuildGame(WKWebView *editor, NSURL *destination, VSBuildResult done);
void VSBuildUniversalGame(WKWebView *editor, NSURL *destination, VSBuildResult done);
