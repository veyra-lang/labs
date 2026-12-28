/* This file uses only C11 and the generated board API. */
#include "board.h"
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    vg_game *game = vg_create();
    if (!game)
        return 1;
    const uint32_t count = vg_recorded_count();
    for (uint32_t i = 0; i < count; ++i) {
        int error = vg_step(game, vg_recorded_command(i));
        if (error) {
            fprintf(stderr, "Stopped at tick %u with status %d.\n", i + 1, error);
            vg_free(game);
            return 2;
        }
    }
    const vg_frame *frame = vg_read(game);
    if (!frame) {
        vg_free(game);
        return 3;
    }
    vg_difference detail;
    if (vg_verify_detail(frame, &detail) > 0) {
        fprintf(stderr, "Recording differs at %s. Expected %.17g, received %.17g.\n",
                detail.field, detail.expected, detail.actual);
        vg_free(game);
        return 4;
    }
    printf("{\"tick\":%d,\"result\":%d,\"shapes\":%d,\"effects\":%d,\"values\":[", frame->tick,
           frame->result, frame->shapeCount, frame->eventCount);
    for (int i = 0; i < frame->valueCount; ++i) {
        if (i)
            putchar(',');
        printf("%.17g", frame->values[i]);
    }
    puts("]}");
    vg_free(game);
    return 0;
}
