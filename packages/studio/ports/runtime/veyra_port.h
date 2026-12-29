/* Veyra Game ABI 1.0. Compile the accompanying C11 sources once, then
 * include only this header in the host. A handle owns all mutable state.
 * Independent handles can run on separate threads. Serialize calls using
 * the same handle. No callback into the host occurs while rendering.
 */
#ifndef VEYRA_PORT_H
#define VEYRA_PORT_H
#include "board.h"

#if defined(_WIN32) && defined(VGP_SHARED)
# if defined(VGP_BUILD)
#  define VGP_API __declspec(dllexport)
# else
#  define VGP_API __declspec(dllimport)
# endif
#elif defined(__GNUC__) && defined(VGP_SHARED)
# define VGP_API __attribute__((visibility("default")))
#else
# define VGP_API
#endif
#ifdef __cplusplus
extern "C" {
#endif

#define VGP_ABI 0x00010000u
#define VGP_MAX_TICKS 36000u
#define VGP_MAX_ELAPSED_NS 100000000u
#define VGP_MAX_CONTACTS 16u
#define VGP_POINTER (-1)

typedef struct vgp_game vgp_game;
enum vgp_status {
    VGP_OK = 0, VGP_INVALID = 1, VGP_VERSION = 2, VGP_LIMIT = 3,
    VGP_ARTWORK = 4, VGP_MEMORY = 5, VGP_FAULT = 6, VGP_PAUSED = 7,
    VGP_CAPACITY = 8, VGP_BUSY = 9, VGP_RECORDING = 10, VGP_FINISHED = 11
};
enum vgp_touch_phase { VGP_DOWN = 0, VGP_MOVE = 1, VGP_UP = 2, VGP_CANCEL = 3 };
enum vgp_format { VGP_RGBA8 = 1, VGP_BGRA8 = 2, VGP_ARGB32 = 3 };

typedef struct {
    uint32_t size, abi, max_width, max_height, history_ticks;
    uint64_t max_bytes;
} vgp_options;
typedef struct {
    uint32_t width, height;
    uint64_t simulation, adapter, artwork, graphics, history, total, restore_peak;
} vgp_layout;

/* Call vgp_defaults first. The default pixel box is 960 by 640, the
 * command log fits 36,000 ticks, and max_bytes is 64 MiB. Set history_ticks
 * to zero for a display with no saved game. A nonzero max_bytes is a hard
 * limit on the handle's requested storage. The host owns its input file,
 * output copies, platform surfaces and stack. Allocator overhead is extra.
 * Measure writes the required sizes even when it returns VGP_LIMIT for a
 * byte budget. Restore needs one additional temporary simulation.
 */
VGP_API uint32_t vgp_abi(void);
VGP_API const char *vgp_message(int status);
VGP_API const char *vgp_project(void);
VGP_API const char *vgp_metadata(void);
VGP_API void vgp_defaults(vgp_options *options);
VGP_API int vgp_measure(const vgp_options *options, vgp_layout *layout);
VGP_API int vgp_open(vgp_game **out, const vgp_options *options, const void *art, size_t bytes);
VGP_API void vgp_close(vgp_game *game);
VGP_API int vgp_reset(vgp_game *game);
VGP_API const vgp_layout *vgp_size(const vgp_game *game);
VGP_API int vgp_pause(vgp_game *game, int paused);
VGP_API int vgp_paused(const vgp_game *game);
VGP_API void vgp_clear(vgp_game *game);

/* Pass a stable contact ID, the action index from profile.json, or
 * VGP_POINTER for the game surface. Surface coordinates include only the
 * content rectangle and range from zero to one. An action stays bound to
 * its contact until release. A tap remains visible for at least one tick.
 * VGP_BUSY identifies a second simultaneous surface pointer. A separate
 * mask from a keyboard or gamepad can be supplied through vgp_buttons.
 */
VGP_API int vgp_contact(vgp_game *game, int32_t id, int action, int phase, double u, double v);
VGP_API int vgp_buttons(vgp_game *game, uint32_t mask);
VGP_API uint32_t vgp_key(unsigned int key);
VGP_API int32_t vgp_command(uint32_t mask, int present, int down, double u, double v);

/* Feed a monotonic elapsed interval in nanoseconds. One callback consumes
 * at most 100 ms. Extra time is discarded when a view resumes from a long
 * stall. Paused and completed games consume zero ticks. For deterministic
 * replay use vgp_step with one packed command for each simulation tick.
 */
VGP_API int vgp_advance(vgp_game *game, uint64_t elapsed_ns, uint32_t *ticks);
VGP_API int vgp_step(vgp_game *game, int32_t command);
/* Reset this handle and feed its bundled recording to the same fixed
 * clock. At the final command the clock stops. A separate handle lets a
 * host preview a replay without changing the player's saved state. */
VGP_API int vgp_replay_begin(vgp_game *game);
VGP_API uint32_t vgp_recorded_count(void);
VGP_API int32_t vgp_recorded_command(uint32_t tick);
VGP_API int vgp_verify(vgp_game *game);

/* Borrowed pointers expire on the next mutating call or vgp_close.
 * The frame includes observations, transient events and world nodes.
 * Pixels are opaque, tightly packed 0xFFRRGGBB words in top-down order.
 * Copy validates the full output span before writing, including stride.
 */
VGP_API const vg_frame *vgp_read(vgp_game *game);
VGP_API const uint32_t *vgp_pixels(vgp_game *game);
VGP_API int vgp_copy(vgp_game *game, void *target, size_t bytes, size_t stride, int format);

/* A checkpoint contains a project fingerprint and bounded little-endian
 * commands. Reading a bad, incompatible or over-budget checkpoint never
 * changes the live game. A successful load restores the game paused.
 * If the history limit is exceeded, play continues and save explicitly
 * returns VGP_CAPACITY. Never retain a handle after vgp_close.
 */
VGP_API size_t vgp_save_size(const vgp_game *game);
VGP_API int vgp_save(const vgp_game *game, void *target, size_t bytes);
VGP_API int vgp_load(vgp_game *game, const void *source, size_t bytes);

#ifdef __cplusplus
}
#endif
#endif
