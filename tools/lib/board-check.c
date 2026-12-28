/* Record the public drawing ABI at regular intervals, with all channels at
 * their original precision. The test will replay identical inputs in Wasm. */
#include "board.h"
#include <stdio.h>
#include <stdlib.h>

static FILE *out;

static void save(double value) {
    if (fwrite(&value, sizeof(value), 1, out) != 1)
        exit(3);
}

static void snapshot(vg_game *game) {
    const vg_frame *f = vg_read(game);
    if (!f)
        exit(4);
    save(f->tick);
    save(f->result);
    save(f->width);
    save(f->height);
    save(f->hz);
    save(f->shapeCount);
    save(f->eventCount);
    save(f->valueCount);
    for (int i = 0; i < f->valueCount; i++)
        save(f->values[i]);
    for (int i = 0; i < f->shapeCount; i++) {
        const vg_shape *s = &f->shapes[i];
        save(s->layer);
        save(s->row);
        save(s->color);
        save(s->x);
        save(s->y);
        save(s->x2);
        save(s->y2);
        save(s->width);
        save(s->height);
        save(s->radius);
        save(s->angle);
        save(s->alpha);
        save(s->value);
        save(s->strokeWidth);
        save(s->glow);
        save(s->shadow);
    }
    if (f->nodeCount) {
        save(f->nodeCount);
        for (int i = 0; i < f->nodeCount; i++) {
            const vg_node *node = f->nodes + i;
            save(node->x);
            save(node->y);
            save(node->z);
            save(node->enabled);
            save(node->active);
        }
    }
    for (int i = 0; i < f->eventCount; i++) {
        const vg_event *e = &f->events[i];
        save(e->kind);
        save(e->tick);
        save(e->serial);
        save(e->seed);
        save(e->x);
        save(e->y);
        save(e->dx);
        save(e->dy);
        save(e->value);
        save(e->age);
    }
}

int main(void) {
    vg_game *game = vg_create();
    if (!game)
        return 1;
    out = fopen("frames.bin", "wb");
    if (!out)
        return 2;
    uint32_t length = vg_recorded_count();
    const vg_frame *first = vg_read(game);
    if (!first)
        return 4;
    int interval = first->nodeCount ? 1 : 7;
    for (uint32_t i = 0; i < length; i++) {
        if (i % interval == 0)
            snapshot(game);
        uint32_t input = (uint32_t)vg_recorded_command(i);
        int32_t word = vg_command(input & 1023u, input & 1024u, input & 2048u,
                                  ((input >> 12) & 1023u) / 1023.0, (input >> 22) / 1023.0);
        if ((uint32_t)word != input)
            return 5;
        int status = vg_step(game, word);
        if (status)
            return 10 + status;
    }
    snapshot(game);
    if (vg_reset(game))
        return 8;
    snapshot(game);
    vg_free(game);
    return fclose(out) == 0 ? 0 : 7;
}
