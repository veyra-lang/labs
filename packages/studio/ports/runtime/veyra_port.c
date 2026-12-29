/* The platform host owns the clock, presentation and persistent files.
 * This module owns one simulation, a renderer and a bounded input log.
 * Mutable storage is per handle. No fixed-step or paint path allocates.
 */
#include "veyra_port.h"
#include "port_config.h"
#include "display.h"
#if IS_STAGE
#include "scene-render.h"
#else
#include "board-render.h"
#endif

enum { POINTER_QUEUE = 32, STATE_HEADER = 52 };
typedef struct {
    int32_t id;
    int action, active;
} Contact;
struct vgp_game {
    vg_game *simulation;
    DrawContext target;
    vgp_layout layout;
    uint8_t *art;
    int32_t *log;
    uint32_t length, capacity, hz, cursor;
    int replay;
    uint64_t limit, carry;
    int paused, overflow, dirty;
    unsigned keys, presses;
    Contact contacts[VGP_MAX_CONTACTS];
    int32_t pointer[POINTER_QUEUE];
    unsigned first, pending;
    int32_t held;
};
static const uint8_t fingerprint[32] = VGP_HASH_BYTES;
static const uint32_t valid_actions = (1u << VGP_ACTION_COUNT) - 1u;
_Static_assert(VGP_ACTION_COUNT <= 10, "A command holds up to ten actions");

uint32_t vgp_abi(void) { return VGP_ABI; }
const char *vgp_project(void) { return VGP_PROJECT_HEX; }
const char *vgp_metadata(void) { return vg_metadata(); }
const char *vgp_message(int status) {
    switch (status) {
    case VGP_OK: return "OK";
    case VGP_INVALID: return "Invalid argument";
    case VGP_VERSION: return "Unsupported Game ABI";
    case VGP_LIMIT: return "Game exceeds the configured budget";
    case VGP_ARTWORK: return "Artwork does not match this game";
    case VGP_MEMORY: return "Storage could not be allocated";
    case VGP_FAULT: return "Simulation stopped";
    case VGP_PAUSED: return "Game is paused";
    case VGP_CAPACITY: return "Insufficient buffer or history capacity";
    case VGP_BUSY: return "Contact already in use";
    case VGP_RECORDING: return "Invalid or incompatible recording";
    case VGP_FINISHED: return "Game is finished";
    default: return "Unknown game status";
    }
}

void vgp_defaults(vgp_options *o) {
    if (o)
        *o = (vgp_options){sizeof *o, VGP_ABI, 960, 640, VGP_MAX_TICKS, 64u * 1024u * 1024u};
}

int vgp_measure(const vgp_options *o, vgp_layout *layout) {
    if (!o || !layout)
        return VGP_INVALID;
    *layout = (vgp_layout){0};
    if (o->size != sizeof *o || o->abi != VGP_ABI)
        return VGP_VERSION;
    if (!o->max_width || !o->max_height || o->max_width > 4096 ||
        o->max_height > 4096 || o->history_ticks > VGP_MAX_TICKS)
        return VGP_LIMIT;
    const double s = fmin((double)o->max_width / WORLD_W, (double)o->max_height / WORLD_H);
    layout->width = (uint32_t)fmax(1, floor(WORLD_W * s + .5));
    layout->height = (uint32_t)fmax(1, floor(WORLD_H * s + .5));
    uint64_t count = (uint64_t)layout->width * layout->height;
    if (count > 8388608)
        return VGP_LIMIT;
    layout->simulation = vg_simulation_bytes();
    layout->adapter = sizeof(vgp_game) + vg_board_bytes();
    layout->artwork = VGP_ART_BYTES;
    layout->graphics = count * sizeof(Pixel);
#if IS_STAGE
    layout->graphics += (count + SHADOW * SHADOW) * sizeof(float);
#endif
    layout->history = (uint64_t)o->history_ticks * sizeof(int32_t);
    layout->total = layout->simulation + layout->adapter + layout->artwork +
                    layout->graphics + layout->history;
    layout->restore_peak = layout->total + layout->simulation + vg_board_bytes();
    return layout->total > SIZE_MAX || (o->max_bytes && layout->total > o->max_bytes)
               ? VGP_LIMIT : VGP_OK;
}

/* A fast corruption check for a local file. The signed or distributed
 * package is responsible for trust. Its manifest also carries SHA-256. */
static uint32_t append_bytes(uint32_t hash, const uint8_t *bytes, size_t count) {
    for (size_t i = 0; i < count; ++i)
        hash = (hash ^ bytes[i]) * UINT32_C(16777619);
    return hash;
}

void vgp_close(vgp_game *p) {
    if (!p)
        return;
    if (p->simulation)
        vg_free(p->simulation);
    free(p->target.surface);
    free(p->art);
    free(p->log);
    free(p);
}

int vgp_open(vgp_game **out, const vgp_options *o, const void *art, size_t bytes) {
    if (!out)
        return VGP_INVALID;
    *out = NULL;
    vgp_layout layout;
    int result = vgp_measure(o, &layout);
    if (result)
        return result;
    if (!art || bytes != VGP_ART_BYTES)
        return VGP_ARTWORK;
    vgp_game *p = calloc(1, sizeof *p);
    if (!p)
        return VGP_MEMORY;
    p->art = malloc(bytes);
    if (!p->art) {
        vgp_close(p);
        return VGP_MEMORY;
    }
    memcpy(p->art, art, bytes);
    if (append_bytes(UINT32_C(2166136261), p->art, bytes) != VGP_ART_CHECK) {
        vgp_close(p);
        return VGP_ARTWORK;
    }
    p->layout = layout;
    p->limit = o->max_bytes;
    p->capacity = o->history_ticks;
    if (p->capacity)
        p->log = malloc((size_t)layout.history);
    DrawContext *c = &p->target;
    c->width = (int)layout.width;
    c->height = c->total = (int)layout.height;
    c->scale = (float)fmin((double)o->max_width / WORLD_W, (double)o->max_height / WORLD_H);
    c->art = p->art;
    c->surface = c->picture = malloc((size_t)layout.graphics);
    p->simulation = vg_create();
    if (!c->surface || !p->simulation || (p->capacity && !p->log)) {
        vgp_close(p);
        return VGP_MEMORY;
    }
#if IS_STAGE
    size_t pixels = (size_t)c->width * c->height;
    c->depth = (float *)((unsigned char *)c->picture + pixels * sizeof(Pixel));
    c->lightMap = c->depth + pixels;
#endif
    const vg_frame *frame = vg_read(p->simulation);
    if (!frame || frame->hz <= 0 || frame->hz > 1000) {
        vgp_close(p);
        return VGP_FAULT;
    }
    p->hz = (uint32_t)frame->hz;
    p->dirty = 1;
    *out = p;
    return VGP_OK;
}

const vgp_layout *vgp_size(const vgp_game *p) { return p ? &p->layout : NULL; }
const vg_frame *vgp_read(vgp_game *p) { return p ? vg_read(p->simulation) : NULL; }
int vgp_paused(const vgp_game *p) { return p && p->paused; }
void vgp_clear(vgp_game *p) {
    if (!p)
        return;
    memset(p->contacts, 0, sizeof p->contacts);
    p->carry = p->first = p->pending = p->keys = p->presses = 0;
    p->held = 0;
}
int vgp_pause(vgp_game *p, int paused) {
    if (!p)
        return VGP_INVALID;
    vgp_clear(p);
    p->paused = !!paused;
    return VGP_OK;
}
int vgp_reset(vgp_game *p) {
    if (!p)
        return VGP_INVALID;
    p->dirty = 1;
    if (vg_reset(p->simulation))
        return VGP_FAULT;
    p->length = p->overflow = 0;
    p->replay = 0;
    p->cursor = 0;
    p->dirty = 1;
    return vgp_pause(p, 0);
}

uint32_t vgp_key(unsigned int key) { return key < 128 ? key_actions[key] : 0; }
int32_t vgp_command(uint32_t mask, int present, int down, double u, double v) {
    return vg_command(mask & valid_actions, present, down, u, v);
}
int vgp_buttons(vgp_game *p, uint32_t mask) {
    if (!p || (mask & ~valid_actions))
        return VGP_INVALID;
    if (p->paused)
        return VGP_PAUSED;
    p->presses |= mask & ~p->keys;
    p->keys = mask;
    return VGP_OK;
}
static void enqueue(vgp_game *p, int32_t word) {
    p->pointer[(p->first + p->pending) % POINTER_QUEUE] = word;
    ++p->pending;
}
int vgp_contact(vgp_game *p, int32_t id, int action, int phase, double u, double v) {
    if (!p || id < 0 || phase < VGP_DOWN || phase > VGP_CANCEL)
        return VGP_INVALID;
    if (p->paused)
        return VGP_PAUSED;
    Contact *slot = NULL, *empty = NULL;
    int pointer = 0;
    for (unsigned i = 0; i < VGP_MAX_CONTACTS; i++) {
        Contact *c = p->contacts + i;
        if (!c->active) {
            if (!empty)
                empty = c;
            continue;
        }
        if (c->id == id)
            slot = c;
        if (c->action == VGP_POINTER)
            pointer = 1;
    }
    if (phase == VGP_DOWN) {
        if (slot || (action == VGP_POINTER && pointer))
            return VGP_BUSY;
        if (action < VGP_POINTER || action >= VGP_ACTION_COUNT)
            return VGP_INVALID;
        if (!empty || (action == VGP_POINTER && p->pending > POINTER_QUEUE - 2))
            return VGP_CAPACITY;
        slot = empty;
    } else {
        if (!slot)
            return VGP_INVALID;
        action = slot->action;
    }
    if (action == VGP_POINTER && phase != VGP_CANCEL) {
        if (!isfinite(u) || !isfinite(v) || u < 0 || v < 0 || u > 1 || v > 1)
            return VGP_INVALID;
        const int32_t word = vg_command(0, 1, phase != VGP_UP, u, v);
        if (phase == VGP_DOWN || phase == VGP_UP)
            enqueue(p, word);
        p->held = phase == VGP_UP ? 0 : word;
    }
    if (phase == VGP_DOWN) {
        *slot = (Contact){id, action, 1};
        if (action >= 0)
            p->presses |= 1u << action;
    } else if (phase != VGP_MOVE) {
        slot->active = 0;
        if (phase == VGP_CANCEL) {
            if (action == VGP_POINTER) {
                p->pending = p->first = 0;
                p->held = 0;
            } else
                p->presses &= ~(1u << action);
        }
    }
    return VGP_OK;
}
static int32_t poll(vgp_game *p) {
    unsigned mask = p->keys | p->presses;
    for (unsigned i = 0; i < VGP_MAX_CONTACTS; i++) {
        Contact *c = p->contacts + i;
        if (c->active && c->action >= 0)
            mask |= 1u << c->action;
    }
    p->presses = 0;
    int32_t word = p->held;
    if (p->pending) {
        word = p->pointer[p->first];
        p->first = (p->first + 1) % POINTER_QUEUE;
        --p->pending;
    }
    return (int32_t)(mask | (uint32_t)word);
}

int vgp_step(vgp_game *p, int32_t command) {
    if (!p)
        return VGP_INVALID;
    if (p->paused)
        return VGP_PAUSED;
    int status = vg_status(p->simulation);
    if (status != VG_RUNNING)
        return status < 0 ? VGP_FAULT : VGP_FINISHED;
    if (vg_step(p->simulation, command))
        return VGP_FAULT;
    if (p->length < p->capacity)
        p->log[p->length++] = command;
    else
        p->overflow = 1;
    p->dirty = 1;
    return VGP_OK;
}
int vgp_advance(vgp_game *p, uint64_t elapsed_ns, uint32_t *ticks) {
    if (ticks)
        *ticks = 0;
    if (!p)
        return VGP_INVALID;
    if (p->paused)
        return VGP_OK;
    int status = vg_status(p->simulation);
    if (status != VG_RUNNING)
        return status < 0 ? VGP_FAULT : VGP_OK;
    if (elapsed_ns > VGP_MAX_ELAPSED_NS)
        elapsed_ns = VGP_MAX_ELAPSED_NS;
    p->carry += elapsed_ns * p->hz;
    while (p->carry >= UINT64_C(1000000000) && vg_status(p->simulation) == VG_RUNNING) {
        if (p->replay && p->cursor >= vg_recorded_count()) {
            p->carry = 0;
            break;
        }
        const int32_t command = p->replay ? vg_recorded_command(p->cursor) : poll(p);
        int error = vgp_step(p, command);
        if (error)
            return error;
        if (p->replay) ++p->cursor;
        p->carry -= UINT64_C(1000000000);
        if (ticks)
            ++*ticks;
    }
    return VGP_OK;
}
int vgp_replay_begin(vgp_game *p) {
    if (!p) return VGP_INVALID;
    if (!vg_recorded_count()) return VGP_RECORDING;
    int result = vgp_reset(p);
    if (!result) p->replay = 1;
    return result;
}
uint32_t vgp_recorded_count(void) { return vg_recorded_count(); }
int32_t vgp_recorded_command(uint32_t tick) { return vg_recorded_command(tick); }
int vgp_verify(vgp_game *p) {
    const vg_frame *f = vgp_read(p);
    return !f ? VGP_FAULT : vg_verify(f) == 0 ? VGP_OK : VGP_RECORDING;
}
const uint32_t *vgp_pixels(vgp_game *p) {
    if (!p || vg_status(p->simulation) < 0)
        return NULL;
    if (p->dirty) {
        const vg_frame *f = vg_read(p->simulation);
        if (!f)
            return NULL;
        paint(&p->target, f);
        size_t count = (size_t)p->layout.width * p->layout.height;
        for (size_t i = 0; i < count; i++)
            p->target.picture[i] |= UINT32_C(0xff000000);
        p->dirty = 0;
    }
    return p->target.picture;
}
int vgp_copy(vgp_game *p, void *target, size_t bytes, size_t stride, int format) {
    if (!p || !target || format < VGP_RGBA8 || format > VGP_ARGB32)
        return VGP_INVALID;
    const size_t width = p->layout.width, height = p->layout.height;
    if (stride < width * 4 || bytes < width * 4 ||
        (height > 1 && stride > (bytes - width * 4) / (height - 1)))
        return VGP_CAPACITY;
    const Pixel *pixels = vgp_pixels(p);
    if (!pixels)
        return VGP_FAULT;
    for (size_t y = 0; y < height; y++) {
        uint8_t *row = (uint8_t *)target + y * stride;
        if (format == VGP_ARGB32)
            memcpy(row, pixels + y * width, width * sizeof(Pixel));
        else
            for (size_t x = 0; x < width; x++) {
                Pixel v = pixels[y * width + x];
                row[x * 4] = (uint8_t)(format == VGP_RGBA8 ? v >> 16 : v);
                row[x * 4 + 1] = (uint8_t)(v >> 8);
                row[x * 4 + 2] = (uint8_t)(format == VGP_RGBA8 ? v : v >> 16);
                row[x * 4 + 3] = 255;
            }
    }
    return VGP_OK;
}

static void store32(uint8_t *p, uint32_t n) {
    for (int i = 0; i < 4; i++)
        p[i] = (uint8_t)(n >> (8 * i));
}
static uint32_t get32(const uint8_t *p) {
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}
static uint32_t checksum(const uint8_t *s, size_t bytes) {
    uint32_t tag = append_bytes(UINT32_C(2166136261), s, 48);
    return append_bytes(tag, s + STATE_HEADER, bytes - STATE_HEADER);
}
size_t vgp_save_size(const vgp_game *p) {
    return !p || !p->capacity || p->overflow || vg_status(p->simulation) < 0
               ? 0 : STATE_HEADER + (size_t)p->length * 4;
}
int vgp_save(const vgp_game *p, void *target, size_t bytes) {
    if (!p || !target)
        return VGP_INVALID;
    size_t size = vgp_save_size(p);
    if (!size || bytes < size)
        return VGP_CAPACITY;
    uint8_t *s = target;
    memcpy(s, "VGP1", 4);
    store32(s + 4, VGP_ABI);
    memcpy(s + 8, fingerprint, 32);
    store32(s + 40, p->length);
    store32(s + 44, (uint32_t)vg_status(p->simulation));
    for (uint32_t i = 0; i < p->length; i++)
        store32(s + STATE_HEADER + 4 * i, (uint32_t)p->log[i]);
    store32(s + 48, checksum(s, size));
    return VGP_OK;
}
int vgp_load(vgp_game *p, const void *source, size_t bytes) {
    if (!p || !source)
        return VGP_INVALID;
    const uint8_t *s = source;
    if (bytes < STATE_HEADER || memcmp(s, "VGP1", 4) || get32(s + 4) != VGP_ABI ||
        memcmp(s + 8, fingerprint, 32))
        return VGP_RECORDING;
    uint32_t count = get32(s + 40), expected = get32(s + 44);
    if (count > VGP_MAX_TICKS || bytes != STATE_HEADER + count * 4 ||
        get32(s + 48) != checksum(s, bytes))
        return VGP_RECORDING;
    if (!p->capacity || count > p->capacity)
        return VGP_CAPACITY;
    if (p->limit && p->layout.restore_peak > p->limit)
        return VGP_LIMIT;
    vg_game *trial = vg_create();
    if (!trial)
        return VGP_MEMORY;
    for (uint32_t i = 0; i < count; i++) {
        if (vg_status(trial) != VG_RUNNING ||
            vg_step(trial, (int32_t)get32(s + STATE_HEADER + 4 * i))) {
            vg_free(trial);
            return VGP_RECORDING;
        }
    }
    const vg_frame *restored = vg_read(trial);
    if (!restored || (uint32_t)restored->tick != count || (uint32_t)restored->result != expected) {
        vg_free(trial);
        return VGP_RECORDING;
    }
    for (uint32_t i = 0; i < count; i++)
        p->log[i] = (int32_t)get32(s + STATE_HEADER + 4 * i);
    p->length = count;
    p->replay = 0;
    p->cursor = 0;
    p->overflow = 0;
    p->dirty = 1;
    vg_free(p->simulation);
    p->simulation = trial;
    return vgp_pause(p, 1);
}
