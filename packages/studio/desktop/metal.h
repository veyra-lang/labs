#import "board.h"
#import <AppKit/AppKit.h>

// Keep the application state in C11. The Metal surface only presents frames.
NSView *VGStageSurface(void);
BOOL VGStagePresent(NSView *surface, const vg_frame *frame, NSString *message);
NSUInteger VGSubmittedFrames(void);
BOOL VGStageMeasure(const vg_frame *frame);
BOOL VGStageImage(CGContextRef context, const vg_frame *frame, BOOL reduced);
