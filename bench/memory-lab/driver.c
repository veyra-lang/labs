// One process per lane, policy and repetition. After each row the process
// blocks for another command while the parent reads the OS memory counters.
#include "native.h"
#include <inttypes.h>
#include <stdio.h>
#ifdef __APPLE__
#include <malloc/malloc.h>
#elif defined(__GLIBC__)
#include <malloc.h>
#endif

static long long usable(void *block) {
    if (!block) return 0;
#ifdef __APPLE__
    return (long long)malloc_size(block);
#elif defined(__GLIBC__)
    return (long long)malloc_usable_size(block);
#else
    return -1;
#endif
}

int main(void) {
    int op, a, b, c;
    while (scanf("%d %d %d %d", &op, &a, &b, &c) == 4) {
        int ok = pool_op(op, a, b, c);
        if (ok < 0) return 2;
        printf("%d %d %d %d %d %d %d %d -1 %d %lld -1 -1\n",
               ok, pool_live(), pool_capacity(), pool_fingerprint(),
               pool_alloc(), pool_resize(), pool_free(), pool_requested(),
               pool_metadata(), usable(pool_block()));
        if (fflush(stdout)) return 3;
    }
    return ferror(stdin) ? 4 : 0;
}
