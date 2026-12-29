#include "player.h"
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

static void require(int ok) {
    if (!ok) {
        fputs("Unexpected buffer layout or packet result.\n", stderr);
        exit(EXIT_FAILURE);
    }
}

// The state owns these columns. No external storage is bound to them.
static void *column(vy_state *s, const char *name, size_t expected) {
    size_t size = 0;
    void *p = vy_buffer(s, name, &size);
    require(p && size == expected);
    return p;
}

static void check(vy_state *s, int32_t x, int32_t z, uint8_t flags) {
    int32_t *xs = column(s, "x", 4096 * sizeof(int32_t));
    int32_t *zs = column(s, "z", 4096 * sizeof(int32_t));
    uint8_t *actions = column(s, "flags", 4096);
    xs[0] = x;
    zs[0] = z;
    actions[0] = flags;
    int32_t used = -1;
    require(vy_call_encode(s, 1, &used) == 0 && used == 5);
    const uint8_t *result = column(s, "payload", 4096 * 5);
    const uint8_t expected[] = {
        (uint8_t)x, (uint8_t)((uint32_t)x >> 8),
        (uint8_t)z, (uint8_t)((uint32_t)z >> 8), flags
    };
    require(!memcmp(result, expected, 5));
}

int main(void) {
    vy_state *a = vy_new(), *b = vy_new();
    require(a && b && a != b);
    check(a, -20, 513, 165);
    check(b, -32768, 32767, 255);
    require(((const uint8_t *)column(a, "payload", 4096 * 5))[4] == 165);
    int32_t used = 0;
    require(vy_call_encode(a, 4097, &used) == 0 && used == -1);
    vy_reset(a);
    require(((const int32_t *)column(a, "x", 4096 * sizeof(int32_t)))[0] == 0);
    check(a, 0, -1, 0);
    require(((const uint8_t *)column(b, "payload", 4096 * 5))[4] == 255);
    vy_free(a);
    vy_free(b);
    puts("Native packet length, byte order, reset, invalid count and independent states passed.");
    return 0;
}
