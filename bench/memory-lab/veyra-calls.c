// Only the generated translation unit uses these counters. Processor,
 // parser and standard-I/O work by the measurement harness stays outside.
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include "native.h"

int32_t vy_news, vy_resizes, vy_frees, vy_bytes, vy_fail;
size_t vy_control;
static void *count_calloc(size_t n, size_t width) {
    void *p = calloc(n,width);
    if (p) {
        vy_control = n*width - (FIXED ? LIMIT_WORDS*4 : 0);
        if (FIXED) { vy_news++; vy_bytes += LIMIT_WORDS*4; }
    }
    return p;
}
static void *count_realloc(void *old, size_t n) {
    if (vy_fail) { vy_fail=0; return NULL; }
    const int was_live = old != NULL;
    void *p = realloc(old,n);
    if (p) {
        if (was_live) vy_resizes++; else vy_news++;
        vy_bytes += (int32_t)n;
    }
    return p;
}
static void count_free(void *p) {
    if (p) vy_frees++;
    free(p);
}
#define calloc count_calloc
#define realloc count_realloc
#define free count_free
#include "generated.c"
