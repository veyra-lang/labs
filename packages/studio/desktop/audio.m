// The audio thread owns every active voice. A fixed queue transfers
// scheduled cues from the game thread. No allocation, locks, UI calls
// or game-state reads take place in the device callback.
#import "audio.h"
#import "drawing.h"
#import <AudioToolbox/AudioToolbox.h>
#include <stdatomic.h>

enum { VGRate = 24000, VGVoices = 16, VGPending = 256, VGBlock = 128 };

typedef struct {
    const int16_t *mono;
    uint32_t length;
} Clip;
typedef struct {
    Clip clip;
    double gain;
} Binding;
typedef struct {
    Clip clip;
    uint64_t frame;
    int left, right;
} Cue;
typedef struct {
    Cue queue[VGPending], playing[VGVoices];
    unsigned count;
    uint64_t frame;
    atomic_uint head, tail;
    atomic_uint_fast64_t clock;
    atomic_bool closing, error;
} Mix;

static uint64_t sampleAt(int32_t tick, int32_t hz) {
    return ((uint64_t)tick * VGRate + hz / 2) / hz;
}

static void resetMix(Mix *m) {
    m->count = 0;
    m->frame = 0;
    atomic_init(&m->head, 0);
    atomic_init(&m->tail, 0);
    atomic_init(&m->clock, 0);
    atomic_init(&m->closing, false);
    atomic_init(&m->error, false);
}

static int submit(Mix *m, Cue cue) {
    unsigned tail = atomic_load_explicit(&m->tail, memory_order_relaxed);
    unsigned head = atomic_load_explicit(&m->head, memory_order_acquire);
    if (tail - head >= VGPending)
        return 0;
    m->queue[tail % VGPending] = cue;
    atomic_store_explicit(&m->tail, tail + 1, memory_order_release);
    return 1;
}

// Q15 gains, truncation per voice and saturation after accumulation
// match renderPCM in the JavaScript host. Expired voices retain no slot.
static void renderSound(Mix *m, int16_t *stereo, unsigned frames) {
    unsigned head = atomic_load_explicit(&m->head, memory_order_relaxed);
    const unsigned tail = atomic_load_explicit(&m->tail, memory_order_acquire);
    for (unsigned j = 0; j < frames; j++, m->frame++) {
        while (head != tail && m->queue[head % VGPending].frame <= m->frame) {
            Cue cue = m->queue[head++ % VGPending];
            if (m->count == VGVoices) {
                m->count--;
                memmove(m->playing, m->playing + 1, m->count * sizeof(Cue));
            }
            cue.frame = m->frame;
            m->playing[m->count++] = cue;
        }
        int left = 0, right = 0;
        unsigned active = 0;
        for (unsigned i = 0; i < m->count; i++) {
            Cue cue = m->playing[i];
            unsigned at = (unsigned)(m->frame - cue.frame);
            int sample = cue.clip.mono[at];
            left += sample * cue.left / 32768;
            right += sample * cue.right / 32768;
            if (at + 1 < cue.clip.length)
                m->playing[active++] = cue;
        }
        m->count = active;
        stereo[j * 2] = (int16_t)MIN(32767, MAX(-32768, left));
        stereo[j * 2 + 1] = (int16_t)MIN(32767, MAX(-32768, right));
    }
    atomic_store_explicit(&m->head, head, memory_order_release);
    atomic_store_explicit(&m->clock, m->frame, memory_order_release);
}

static void fillSound(void *context, AudioQueueRef device, AudioQueueBufferRef buffer) {
    Mix *m = context;
    if (atomic_load(&m->closing))
        return;
    renderSound(m, buffer->mAudioData, VGBlock);
    buffer->mAudioDataByteSize = VGBlock * 4;
    if (!atomic_load(&m->closing) && AudioQueueEnqueueBuffer(device, buffer, 0, NULL))
        atomic_store(&m->error, true);
}

@interface VGSound ()
- (void)render:(int16_t *)samples frames:(unsigned)frames;
- (unsigned)events;
@end

@implementation VGSound {
    AudioQueueRef _device;
    Mix _mix;
    Clip _clips[16];
    Binding _bindings[64];
    double _stereo, _distance;
    int _player, _last;
    int64_t _offset;
    unsigned _events;
    BOOL _offline, _failed;
}

- (instancetype)initOffline:(BOOL)offline {
    if (!(self = [super init]))
        return nil;
    resetMix(&_mix);
    NSDictionary *settings = VGMetadata()[@"audio"];
    NSArray *bindings = settings[@"bindings"], *clips = settings[@"clips"];
    double volume = [settings[@"volume"] doubleValue];
    _stereo = [settings[@"stereo"] doubleValue];
    _distance = [settings[@"distance"] doubleValue];
    _player = [settings[@"player"] intValue];
    _offline = offline;
    if ([settings[@"rate"] intValue] != VGRate || !clips.count || clips.count > 16 ||
        bindings.count > 64 || !(volume >= 0 && volume <= 1) ||
        !(_distance > 0) || !(_stereo >= 0 && _stereo <= 1))
        return nil;
    for (NSUInteger i = 0; i < clips.count; i++) {
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:clips[i] options:0];
        if (!bytes.length || (bytes.length & 1) || bytes.length > 2 * VGRate)
            return nil;
        int16_t *data = malloc(bytes.length);
        if (!data)
            return nil;
        memcpy(data, bytes.bytes, bytes.length);
        _clips[i] = (Clip){data, (uint32_t)bytes.length / 2};
    }
    for (NSUInteger k = 0; k < bindings.count; k++) {
        NSDictionary *link = bindings[k];
        if ((id)link == NSNull.null)
            continue;
        NSUInteger index = [link[@"clip"] unsignedIntegerValue];
        double gain = [link[@"volume"] doubleValue];
        if (index >= clips.count || !(gain >= 0 && gain <= 1))
            return nil;
        _bindings[k] = (Binding){_clips[index], volume * gain};
    }
    return self;
}

- (void)clear {
    if (_device) {
        atomic_store(&_mix.closing, true);
        AudioQueueStop(_device, true);
        AudioQueueDispose(_device, true);
        _device = NULL;
    }
    resetMix(&_mix);
    _last = 0;
    _offset = 0;
}

- (void)dealloc {
    [self clear];
    for (int i = 0; i < 16; ++i)
        free((void *)_clips[i].mono);
}

- (BOOL)openDevice {
    AudioStreamBasicDescription fmt = {
        .mSampleRate = VGRate, .mFormatID = kAudioFormatLinearPCM,
        .mFormatFlags = kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
        .mBytesPerPacket = 4, .mFramesPerPacket = 1, .mBytesPerFrame = 4,
        .mChannelsPerFrame = 2, .mBitsPerChannel = 16
    };
    if (AudioQueueNewOutput(&fmt, fillSound, &_mix, NULL, NULL, 0, &_device))
        return NO;
    for (int i = 0; i < 3; i++) {
        AudioQueueBufferRef buffer;
        if (AudioQueueAllocateBuffer(_device, VGBlock * 4, &buffer))
            return NO;
        fillSound(&_mix, _device, buffer);
        if (atomic_load(&_mix.error))
            return NO;
    }
    return !AudioQueueStart(_device, NULL);
}

- (void)present:(const vg_frame *)frame {
    if (_failed || !frame || frame->tick <= _last || frame->hz <= 0)
        return;
    _last = frame->tick;
    for (int i = 0; i < frame->eventCount; i++) {
        vg_event event = frame->events[i];
        if (event.tick != frame->tick || (unsigned)event.kind >= 64)
            continue;
        Binding sound = _bindings[event.kind];
        if (!sound.gain)
            continue;
        double dx = 0, dy = 0, dz = 0;
        if (frame->nodeCount) {
            if (event.value >= 0 && event.value < frame->nodeCount && event.value != _player) {
                const vg_node source = frame->nodes[(int)event.value];
                dx = source.x - frame->values[5];
                dy = source.y - frame->values[6];
                dz = source.z - frame->values[7];
            }
        } else {
            dx = event.x - frame->width * .5;
            dy = event.y - frame->height * .5;
        }
        double d = sqrt(dx * dx + dy * dy + dz * dz);
        double pan = _stereo * fmax(-1, fmin(1, dx / _distance));
        double gain = sound.gain * 32768 / (1 + d / _distance);
        int left = (int)floor(gain * sqrt((1 - pan) * .5) + .5);
        int right = (int)floor(gain * sqrt((1 + pan) * .5) + .5);
        if (!(left || right))
            continue;
        int64_t at = (int64_t)sampleAt(event.tick, frame->hz);
        if (!_offline) {
            BOOL first = !_device;
            if ((first && ![self openDevice]) || atomic_load(&_mix.error)) {
                [self clear];
                _failed = YES;
                return;
            }
            // Keep batched ticks spaced apart. Realign to the next block
            // after a stall without replaying a backlog of past events.
            int64_t next = (int64_t)atomic_load(&_mix.clock);
            if (first || at + _offset < next || at + _offset > next + VGRate / 8)
                _offset = next + VGBlock - at;
            at += _offset;
        }
        _events += submit(&_mix, (Cue){sound.clip, (uint64_t)at, left, right});
    }
}
- (unsigned)events { return _events; }
- (void)render:(int16_t *)samples frames:(unsigned)frames {
    if (_offline)
        renderSound(&_mix, samples, frames);
}
@end

// A headless replay renders the same mixer into memory. Neither capture
// nor verification opens an audio device. Fail before writing a mismatch.
int VGOfflineAudio(NSString *file) {
    VGSound *sound = [[VGSound alloc] initOffline:YES];
    uint32_t ticks = vg_recorded_count();
    if (!file.length || !sound || !ticks) {
        fputs("Build a recording with event sounds before using --audio.\n", stderr);
        return 2;
    }
    vg_game *game = vg_create();
    const vg_frame *frame = game ? vg_read(game) : NULL;
    if (!frame || frame->hz <= 0 || ticks > 300u * frame->hz) {
        if (game)
            vg_free(game);
        fputs("Expected a recording of up to five minutes.\n", stderr);
        return 3;
    }
    uint32_t rate = VGRate, length = (uint32_t)sampleAt(ticks, frame->hz) + rate;
    uint32_t size = length * 4, riff = size + 36, bytesPerSecond = rate * 4;
    NSMutableData *wave = [NSMutableData dataWithLength:44 + size];
    uint8_t *header = wave.mutableBytes;
    memcpy(header, "RIFF", 4);
    memcpy(header + 4, &riff, 4);
    memcpy(header + 8, "WAVEfmt ", 8);
    memcpy(header + 16, "\x10\0\0\0\x01\0\x02\0", 8);
    memcpy(header + 24, &rate, 4);
    memcpy(header + 28, &bytesPerSecond, 4);
    memcpy(header + 32, "\x04\0\x10\0data", 8);
    memcpy(header + 40, &size, 4);
    int16_t *out = (int16_t *)(header + 44);
    uint32_t cursor = 0;
    for (uint32_t i = 0; i < ticks; i++) {
        if (vg_status(game) != VG_RUNNING || vg_step(game, vg_recorded_command(i)) ||
            !(frame = vg_read(game))) {
            vg_free(game);
            return 3;
        }
        uint32_t end = (uint32_t)sampleAt(frame->tick, frame->hz);
        [sound render:out + cursor * 2 frames:end - cursor];
        cursor = end;
        [sound present:frame];
    }
    [sound render:out + cursor * 2 frames:length - cursor];
    int status = vg_verify(frame);
    vg_free(game);
    if (status)
        return 4;
    if (![wave writeToFile:file options:NSDataWritingWithoutOverwriting error:NULL])
        return 5;
    printf("{\"tick\":%u,\"frames\":%u,\"rate\":%u,\"events\":%u}\n",
           ticks, length, rate, sound.events);
    return 0;
}
