/* A board owns its frame. Do not retain frame pointers across reset/free.
 * The generated game header declares vy_* if you also need the raw VM. */
#ifndef VEYRA_BOARD_H
#define VEYRA_BOARD_H

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct vg_game vg_game;

typedef struct {
    int32_t layer, row;
    uint32_t color;
    double x, y, x2, y2, width, height, radius;
    double angle, alpha, value, strokeWidth, glow, shadow;
} vg_shape;

typedef struct {
    int32_t kind, tick, serial;
    uint32_t seed;
    double x, y, dx, dy, value, age;
} vg_event;

/* Scene nodes are ordered parent first, like engine/scene. Positions are
 * already in world space. A board game has nodeCount == 0. */
typedef struct {
    float x, y, z;
    int32_t enabled, active;
} vg_node;

enum { VG_RUNNING = 0, VG_WON = 1, VG_LOST = 2 };
typedef struct {
    int32_t tick, result, width, height, hz;
    int32_t shapeCount, eventCount, valueCount;
    const vg_shape *shapes;
    const vg_event *events;
    const double *values;
    int32_t nodeCount;
    const vg_node *nodes;
} vg_frame;

/* Fixed, per-instance C storage. Excludes stack frames, artwork, graphics
 * resources, host objects and allocator overhead. */
size_t vg_simulation_bytes(void);
size_t vg_board_bytes(void);
vg_game *vg_create(void);
int vg_reset(vg_game *game);
int vg_step(vg_game *game, int32_t command);
int vg_status(const vg_game *game);
const vg_frame *vg_read(vg_game *game);
void vg_free(vg_game *game);

/* Ten action bits followed by the presence, contact and position of a
 * pointer. u and v are relative to the project rectangle, from 0 to 1. */
int32_t vg_command(uint32_t actions, int pointer, int down, double u, double v);
uint32_t vg_recorded_count(void);
int32_t vg_recorded_command(uint32_t tick);
/* -1 no recording, 0 exact match, 1 time or result, 2 count, 3+i value i. */
int vg_verify(const vg_frame *frame);
/* Same status as vg_verify. On mismatch, report only the first differing
 * field. Its ID is owned by the program and flags are 0 or 1. No match
 * detail is available for a null frame, no recording or a successful run. */
typedef struct {
    const char *field;
    double expected, actual;
} vg_difference;
int vg_verify_detail(const vg_frame *frame, vg_difference *detail);
const char *vg_metadata(void);

#ifdef __cplusplus
}
#endif
#endif
