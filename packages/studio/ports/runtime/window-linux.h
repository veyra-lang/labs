/* SDL2 is loaded only for the interactive window. Headless frames and
 * verification work on a console without display drivers or SDL installed. */
#include <dlfcn.h>
#include <time.h>
typedef struct {
    int x, y, w, h;
} Rect;
typedef union {
    uint32_t type;
    uint64_t align;
    unsigned char bytes[64];
    struct {
        uint32_t type, time, window;
        unsigned char event;
    } window;
    struct {
        uint32_t type, time, window;
        unsigned char state, repeat, pad[2];
        int scancode;
    } key;
    struct {
        uint32_t type, time, window, which;
        unsigned char button, state, clicks, pad;
        int x, y;
    } pointer;
} Event;
static int keyboard(int scan) {
    if (scan >= 4 && scan <= 29)
        return 'A' + scan - 4;
    if (scan >= 30 && scan <= 39)
        return '0' + (scan - 29) % 10;
    switch (scan) {
    case 80:
        return 1;
    case 79:
        return 2;
    case 82:
        return 3;
    case 81:
        return 4;
    case 225:
        return 5;
    case 229:
        return 6;
    case 224:
        return 7;
    case 228:
        return 8;
    case 40:
        return 13;
    case 41:
        return 27;
    case 42:
        return 10;
    case 43:
        return 9;
    case 44:
        return 32;
    default:
        return 0;
    }
}
static double seconds(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec * 1e-9;
}
static int play(vg_game *game) {
    void *lib = dlopen("libSDL2-2.0.so.0", RTLD_NOW | RTLD_LOCAL);
    if (!lib)
        lib = dlopen("libSDL2.so", RTLD_NOW | RTLD_LOCAL);
    if (!lib) {
        fputs("Install the SDL2 runtime for the graphical window.\n", stderr);
        return 6;
    }
#define LOAD(type, name, signature)                                                                \
    type(*name) signature = (type(*) signature)dlsym(lib, "SDL_" #name);                           \
    if (!name)                                                                                     \
    return 6
    LOAD(int, Init, (unsigned));
    LOAD(void, Quit, (void));
    LOAD(void *, CreateWindow, (const char *, int, int, int, int, unsigned));
    LOAD(void *, CreateRenderer, (void *, int, unsigned));
    LOAD(void *, CreateTexture, (void *, unsigned, int, int, int));
    LOAD(void, DestroyTexture, (void *));
    LOAD(void, DestroyRenderer, (void *));
    LOAD(void, DestroyWindow, (void *));
    LOAD(int, UpdateTexture, (void *, const Rect *, const void *, int));
    LOAD(int, RenderClear, (void *));
    LOAD(int, RenderCopy, (void *, void *, const Rect *, const Rect *));
    LOAD(void, RenderPresent, (void *));
    LOAD(int, PollEvent, (Event *));
    LOAD(void, GetWindowSize, (void *, int *, int *));
    LOAD(unsigned, GetMouseState, (int *, int *));
    LOAD(void, Delay, (unsigned));
    LOAD(const char *, GetError, (void));
#undef LOAD
    if (Init(0x20)) {
        fprintf(stderr, "%s\n", GetError());
        return 6;
    }
    float s = fminf(1, fminf(1100.f / W, 760.f / screenHeight));
    void *window = CreateWindow(GAME_TITLE, 0x2fff0000, 0x2fff0000, (int)(W * s),
                                (int)(screenHeight * s), 0x24);
    void *renderer = window ? CreateRenderer(window, -1, 0) : NULL;
    /* SDL_PIXELFORMAT_RGB888 is 0x00RRGGBB in a 32-bit word. */
    void *texture = renderer ? CreateTexture(renderer, 0x16161804u, 1, W, screenHeight) : NULL;
    int result = texture ? 0 : 6;
    double at = seconds();
    while (!in.quit && !result) {
        int w, h, x, y;
        GetWindowSize(window, &w, &h);
        viewport(w, h);
        Event event;
        while (PollEvent(&event)) {
            switch (event.type) {
            case 0x100:
                in.quit = 1;
                break;
            case 0x200:
                if (event.window.event == 13) {
                    in.active = 0;
                    clear_input();
                }
                if (event.window.event == 12)
                    in.active = 1;
                if (event.window.event == 14)
                    in.quit = 1;
                break;
            case 0x300:
            case 0x301:
                key(game, keyboard(event.key.scancode), event.type == 0x300);
                break;
            case 0x401:
            case 0x402:
                if (event.pointer.button == 1)
                    pointer(event.pointer.x, event.pointer.y, event.type == 0x401);
                break;
            }
        }
        unsigned mouse = GetMouseState(&x, &y);
        pointer(x, y, (mouse & 1) != 0);
        double now = seconds();
        if (!frame(game, now - at)) {
            result = 3;
            break;
        }
        at = now;
        Rect dest = {in.x, in.y, in.w, in.h};
        if (UpdateTexture(texture, NULL, surface, W * 4) || RenderClear(renderer) ||
            RenderCopy(renderer, texture, NULL, &dest)) {
            result = 6;
            break;
        }
        RenderPresent(renderer);
        double rest = (in.active ? 16.667 : 80) - (seconds() - now) * 1000;
        if (rest > 1)
            Delay((unsigned)rest);
    }
    if (result == 6)
        fprintf(stderr, "%s\n", GetError());
    if (texture)
        DestroyTexture(texture);
    if (renderer)
        DestroyRenderer(renderer);
    if (window)
        DestroyWindow(window);
    Quit();
    dlclose(lib);
    return result;
}
