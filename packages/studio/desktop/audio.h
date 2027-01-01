#import <Foundation/Foundation.h>
#include "board.h"

// Only a window opened by the player may start an audio device.
@interface VGSound : NSObject
- (instancetype)initOffline:(BOOL)offline;
- (void)present:(const vg_frame *)frame;
- (void)clear;
@end

int VGOfflineAudio(NSString *file);
