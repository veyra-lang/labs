/* Standalone host test. Checks remain enabled even in a Release build. */
#include "veyra_port.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define CHECK(condition) do { \
    if (!(condition)) { fprintf(stderr, "Line %d failed: %s\n", __LINE__, #condition); return 1; } \
} while (0)

static uint32_t image(vgp_game *game) {
    const uint32_t *pixels = vgp_pixels(game);
    const vgp_layout *layout = vgp_size(game);
    if (!pixels || !layout) return 0;
    uint32_t hash = UINT32_C(2166136261);
    for (size_t i = 0; i < (size_t)layout->width * layout->height; i++) {
        if ((pixels[i] >> 24) != 255) return 0;
        hash = (hash ^ pixels[i]) * UINT32_C(16777619);
    }
    return hash;
}
int main(void) {
    vgp_options o;
    vgp_layout shape;
    vgp_defaults(&o);
    CHECK(vgp_abi() == VGP_ABI && strlen(vgp_project()) == 64);
    CHECK(vgp_measure(&o, &shape) == VGP_OK);
    CHECK(shape.total > shape.graphics && shape.restore_peak > shape.total);
    CHECK(shape.width && shape.height && shape.width <= 960 && shape.height <= 640);
    size_t bytes = (size_t)shape.artwork;
    uint8_t *art = malloc(bytes);
    FILE *file = fopen("art.bin", "rb");
    CHECK(file && art && fread(art, 1, bytes, file) == bytes && fgetc(file) == EOF);
    fclose(file);
    vgp_game *a = NULL, *b = NULL;
    ++o.abi;
    CHECK(vgp_open(&a, &o, art, bytes) == VGP_VERSION && !a);
    --o.abi;
    o.max_bytes = shape.total - 1;
    CHECK(vgp_open(&a, &o, art, bytes) == VGP_LIMIT && !a);
    o.max_bytes++;
    CHECK(vgp_open(&a, &o, art, bytes - 1) == VGP_ARTWORK && !a);
    art[bytes - 1] ^= 1;
    CHECK(vgp_open(&a, &o, art, bytes) == VGP_ARTWORK && !a);
    art[bytes - 1] ^= 1;
    CHECK(vgp_open(&a, &o, art, bytes) == VGP_OK);
    o.max_bytes = shape.restore_peak;
    CHECK(vgp_open(&b, &o, art, bytes) == VGP_OK);
    memset(art, 0, bytes);
    free(art);
    uint32_t start = image(a);
    CHECK(start && image(b) == start && vgp_read(a)->tick == 0);

    size_t line = (size_t)shape.width * 4, stride = line + 8;
    size_t capacity = stride * shape.height;
    uint8_t *output = malloc(capacity);
    CHECK(output);
    memset(output, 0x5a, capacity);
    CHECK(vgp_copy(a, output, capacity, line - 1, VGP_RGBA8) == VGP_CAPACITY);
    CHECK(vgp_copy(a, output, capacity - 9, stride, VGP_RGBA8) == VGP_CAPACITY);
    CHECK(output[0] == 0x5a);
    CHECK(vgp_copy(a, output, capacity, stride, VGP_RGBA8) == VGP_OK);
    const uint32_t original = vgp_pixels(a)[0];
    CHECK(output[0] == ((original >> 16) & 255) && output[2] == (original & 255));
    CHECK(output[line] == 0x5a && output[capacity - 1] == 0x5a);
    CHECK(vgp_copy(a, output, capacity, stride, VGP_BGRA8) == VGP_OK);
    CHECK(output[2] == ((original >> 16) & 255) && output[0] == (original & 255));
    CHECK(vgp_copy(a, output, capacity, stride, VGP_ARGB32) == VGP_OK);
    CHECK(memcmp(output, vgp_pixels(a), line) == 0);
    free(output);

    CHECK(vgp_buttons(a, UINT32_MAX) == VGP_INVALID);
    CHECK(vgp_contact(a, 0, VGP_POINTER, VGP_DOWN, NAN, 0) == VGP_INVALID);
    CHECK(vgp_contact(a, 0, VGP_POINTER, VGP_DOWN, .25, .75) == VGP_OK);
    CHECK(vgp_contact(a, 1, VGP_POINTER, VGP_DOWN, .50, .50) == VGP_BUSY);
    CHECK(vgp_contact(a, 0, VGP_POINTER, VGP_UP, .25, .75) == VGP_OK);
    CHECK(vgp_pause(a, 1) == VGP_OK && vgp_paused(a));
    CHECK(vgp_contact(a, 0, VGP_POINTER, VGP_DOWN, .25, .75) == VGP_PAUSED);
    CHECK(vgp_step(a, 0) == VGP_PAUSED);
    uint32_t ticks = 1;
    CHECK(vgp_advance(a, UINT64_MAX, &ticks) == VGP_OK && ticks == 0);
    CHECK(vgp_pause(a, 0) == VGP_OK);
    int hz = vgp_read(a)->hz;
    uint64_t period = (UINT64_C(1000000000) + hz - 1) / hz;
    if (period <= VGP_MAX_ELAPSED_NS && vgp_read(a)->result == VG_RUNNING) {
        CHECK(vgp_advance(a, period - 1, &ticks) == VGP_OK && ticks == 0);
        CHECK(vgp_advance(a, 1, &ticks) == VGP_OK && ticks == 1);
    }
    CHECK(vgp_reset(a) == VGP_OK && image(a) == start);
    uint32_t count = vgp_recorded_count();
    for (uint32_t t = 0; t < count; ++t)
        CHECK(vgp_step(a, vgp_recorded_command(t)) == VGP_OK);
    if (count) CHECK(vgp_verify(a) == VGP_OK);
    CHECK(vgp_read(b)->tick == 0 && image(b) == start);
    uint32_t finish = image(a);
    size_t length = vgp_save_size(a);
    CHECK(length > 0);
    uint8_t *state = malloc(length);
    CHECK(state);
    CHECK(vgp_save(a, state, length - 1) == VGP_CAPACITY);
    CHECK(vgp_save(a, state, length) == VGP_OK);
    CHECK(vgp_load(a, state, length) == VGP_LIMIT);
    CHECK(image(a) == finish);
    state[length - 1] ^= 1;
    CHECK(vgp_load(b, state, length) == VGP_RECORDING);
    state[length - 1] ^= 1;
    CHECK(vgp_load(b, state, length - 1) == VGP_RECORDING);
    CHECK(vgp_read(b)->tick == 0 && image(b) == start);
    CHECK(vgp_load(b, state, length) == VGP_OK && vgp_paused(b));
    CHECK((uint32_t)vgp_read(b)->tick == count && image(b) == finish);
    if (count) CHECK(vgp_verify(b) == VGP_OK);
    free(state);
    const vg_frame *frame = vgp_read(a);
    CHECK(frame);
    printf("{\"abi\":%u,\"tick\":%d,\"result\":%d,\"start\":\"%08x\",\"finish\":\"%08x\","
           "\"checkpointBytes\":%zu,\"memoryBytes\":%llu,\"restorePeakBytes\":%llu}\n",
           vgp_abi(), frame->tick, frame->result, start, finish, length,
           (unsigned long long)shape.total, (unsigned long long)shape.restore_peak);
    CHECK(vgp_reset(b) == VGP_OK && !vgp_paused(b));
    CHECK(image(b) == start && image(a) == finish);
    vgp_close(a);
    vgp_close(b);
    vgp_close(NULL);
    return 0;
}
