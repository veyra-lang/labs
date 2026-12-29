#if defined(VG_LINUX)
#define _POSIX_C_SOURCE 200809L
#endif
#define VG_DESKTOP 1
enum { HEADER = 42, FOOTER = 30 };
#include "display.h"

extern const unsigned char vg_art_bytes[];
static int W, H, screenHeight;
static float scale;
static Pixel *surface, *picture;
static DrawContext output;
#include "png.h"
#if IS_STAGE
#include "scene-render.h"
static float lightMap[SHADOW * SHADOW];
static float *depth;
#else
#include "board-render.h"
#endif

static int surface_init(void) {
    double s = fmin(1280.0 / WORLD_W, 900.0 / WORLD_H);
    s = fmin(IS_STAGE ? .75 : 1.5, s);
    W = (int)fmax(1, floor(WORLD_W * s + .5));
    H = (int)fmax(1, floor(WORLD_H * s + .5));
    scale = (float)s;
    screenHeight = H + HEADER + FOOTER;
    surface = calloc((size_t)W * screenHeight, sizeof(Pixel));
    if (!surface)
        return 0;
    picture = surface + W * HEADER;
    return 1;
}

typedef struct {
    int quit, paused, inside, down, edge, active;
    int x, y, w, h;
    double u, v, carry;
    unsigned keys[128], presses;
} Input;
static Input in;
static void viewport(int width, int height) {
    double size = fmin((double)width / W, (double)height / screenHeight);
    in.w = (int)fmax(1, W * size);
    in.h = (int)fmax(1, screenHeight * size);
    in.x = (width - in.w) / 2;
    in.y = (height - in.h) / 2;
}
static void pointer(int x, int y, int down) {
    double u = (x - in.x) / (double)in.w;
    double v = ((y - in.y) * (double)screenHeight / in.h - HEADER) / H;
    in.inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
    in.u = u;
    in.v = v;
    if (in.inside && down && !in.down)
        in.edge = 1;
    in.down = down;
}
static void clear_input(void) {
    memset(in.keys, 0, sizeof in.keys);
    in.inside = in.down = in.edge = in.presses = 0;
    in.carry = 0;
}
static void key(vg_game *game, unsigned k, int pressed) {
    if (k >= 128 || !k)
        return;
    if (pressed && !in.keys[k]) {
        if (k == 27) {
            in.paused = !in.paused;
            clear_input();
        } else if (k == 'R' && !key_actions[k]) {
            if (vg_reset(game))
                in.quit = 1;
            in.paused = 0;
            clear_input();
        } else
            in.presses |= key_actions[k];
    }
    in.keys[k] = (unsigned)pressed;
}
static int frame(vg_game *game, double dt) {
    const vg_frame *f = vg_read(game);
    if (!f)
        return 0;
    if (!in.paused && in.active) {
        in.carry += fmin(.1, fmax(0, dt)) * f->hz;
        while (in.carry >= 1 && vg_status(game) == VG_RUNNING) {
            unsigned bits = in.presses;
            for (int i = 1; i < 128; i++)
                if (in.keys[i])
                    bits |= key_actions[i];
            int32_t command = vg_command(bits, in.inside, in.down || in.edge, in.u, in.v);
            in.presses = 0;
            in.edge = 0;
            if (vg_step(game, command))
                return 0;
            in.carry--;
        }
        f = vg_read(game);
        if (!f)
            return 0;
    }
    paint(&output, f);
    hud(&output, f, in.paused);
    return 1;
}
#if defined(VG_WINDOWS)
#include "window-win.h"
#elif defined(VG_LINUX)
#include "window-linux.h"
#else
static int play(vg_game *game) {
    (void)game;
    fputs("Use --verify, --smoke or --frame TICK FILE.png here. For a window build a desktop "
          "target.\n",
          stderr);
    return 2;
}
#endif

static int inspect_game(vg_game *game, int argc, char **argv) {
    int check = argc == 2 && !strcmp(argv[1], "--verify");
    int smoke = argc == 2 && !strcmp(argv[1], "--smoke");
    int capture = argc == 4 && !strcmp(argv[1], "--frame");
    uint32_t count = vg_recorded_count();
    if (check && !count) {
        fputs("Supply a replay to verify a recorded state.\n", stderr);
        return 2;
    }
    if (!check && !smoke && !capture) {
        fputs("Use Game, Game --verify, Game --smoke or Game --frame TICK OUT.png.\n", stderr);
        return 2;
    }
    unsigned tick = check ? count : 0;
    if (capture) {
        char *end = NULL;
        errno = 0;
        unsigned long parsed = strtoul(argv[2], &end, 10);
        if (errno || !argv[2][0] || *end || parsed > 36000 || (count && parsed > count))
            return 2;
        tick = (unsigned)parsed;
    }
    for (unsigned i = 0; i < tick; i++)
        if (vg_step(game, vg_recorded_command(i)))
            return 3;
    const vg_frame *f = vg_read(game);
    if (!f)
        return 3;
    if (check) {
        vg_difference diff;
        if (vg_verify_detail(f, &diff) != 0) {
            fprintf(stderr, "Mismatch at %s. Expected %.17g, received %.17g.\n",
                    diff.field ? diff.field : "frame", diff.expected, diff.actual);
            return 4;
        }
    }
    paint(&output, f);
    hud(&output, f, 0);
    uint32_t signature = 2166136261u;
    for (int i = 0; i < W * screenHeight; i++)
        signature = (signature ^ surface[i]) * 16777619u;
    if (capture && !snapshot(argv[3])) {
        fputs("Choose a new writable PNG path.\n", stderr);
        return 5;
    }
    printf("{\"tick\":%d,\"result\":%d,\"nodes\":%d,\"shapes\":%d,\"events\":%d,\"pixels\":%d,"
           "\"frame\":\"%08x\",\"values\":[",
           f->tick, f->result, f->nodeCount, f->shapeCount, f->eventCount, W * screenHeight,
           signature);
    for (int i = 0; i < f->valueCount; i++)
        printf(i ? ",%.17g" : "%.17g", f->values[i]);
    puts("]}");
    return 0;
}
int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "--help")) {
        printf("%s\n%s\n%s\nUse --verify, --smoke or --frame TICK FILE.png.\n", GAME_TITLE,
               GAME_GOAL, GAME_CONTROLS);
        return 0;
    }
    if (!surface_init())
        return 3;
#if IS_STAGE
    depth = malloc((size_t)W * H * sizeof(float));
    if (!depth) {
        free(surface);
        return 3;
    }
#endif
    output = (DrawContext){W, H, screenHeight, HEADER, scale, surface, picture,
#if IS_STAGE
                           depth, lightMap,
#else
                           NULL, NULL,
#endif
                           vg_art_bytes};
    vg_game *game = vg_create();
    in.active = 1;
    int result = game ? (argc == 1 ? play(game) : inspect_game(game, argc, argv)) : 3;
    if (game)
        vg_free(game);
    free(surface);
#if IS_STAGE
    free(depth);
#endif
    return result;
}
