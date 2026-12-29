#include "native.h"
#include "game.h"
#include <stdlib.h>
#include <string.h>

static vy_state *state;
#ifdef AUDIT
extern int32_t vy_news, vy_resizes, vy_frees, vy_bytes, vy_fail;
extern size_t vy_control;
#else
static int32_t vy_news, vy_resizes, vy_frees, vy_bytes, vy_fail;
static size_t vy_control;
#endif
static void checked(int code) { if (code) abort(); }
int32_t pool_live(void) {
    int32_t n=0;
    if (state) checked(vy_call_countLive(state,&n));
    return n;
}
int32_t pool_capacity(void) {
    int32_t n=0;
    if (state) {
        checked(vy_call_capacity(state,&n));
        size_t bytes=0;
        vy_buffer(state,"_seq_pool_data",&bytes);
        if ((size_t)n*4 != bytes) abort();
    }
    return n;
}
int32_t pool_fingerprint(void) {
    int32_t sum=EMPTY_HASH;
    if (state) checked(vy_call_fingerprint(state,&sum));
    return sum;
}
int32_t pool_op(int32_t op,int32_t a,int32_t b,int32_t c) {
    vy_news=vy_resizes=vy_frees=vy_bytes=0;
    int32_t ok=1;
    switch (op) {
        case BOOT: case COLLECT: break;
        case CREATE:
            if (state || !(state=vy_new())) return -1;
            break;
        case FAIL_GROWTH:
            if (FIXED) return -1;
            vy_fail=1;
            checked(vy_call_emit(state,a,b,c,&ok));
            if (vy_fail || ok) return -1;
            break;
        case EMIT: checked(vy_call_emit(state,a,b,c,&ok)); break;
        case TICK: checked(vy_call_advance(state,a,b,c)); break;
        case CLEAR: checked(vy_call_clearPool(state)); break;
        case RESET: vy_reset(state); break;
        case DROP:
            vy_free(state);
            // The context is a separate allocation only for the growable list.
            if (!FIXED && vy_frees) vy_frees--;
            state=NULL;
            break;
        default: return -1;
    }
    return ok;
}
int32_t pool_alloc(void) { return vy_news; }
int32_t pool_resize(void) { return vy_resizes; }
int32_t pool_free(void) { return vy_frees; }
int32_t pool_requested(void) { return vy_bytes; }
int32_t pool_metadata(void) { return state?(int32_t)vy_control:0; }
void *pool_block(void) {
    if (!state || FIXED) return state;
    size_t bytes=0;
    return vy_buffer(state,"_seq_pool_data",&bytes);
}
