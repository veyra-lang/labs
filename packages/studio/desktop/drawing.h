#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import "board.h"

NSDictionary *VGMetadata(void);
NSString *VGLabel(NSString *value);
NSString *VGTitle(const vg_frame *frame);
void VGSetReducedMotion(BOOL reduce);
size_t VGRenderCacheBytes(void);
void VGRender(CGContextRef ctx, const vg_frame *frame);
BOOL VGSnapshot(const vg_frame *frame, NSString *output);
