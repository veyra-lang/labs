#ifndef PARTICLE_POOL_ABI
#define PARTICLE_POOL_ABI
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
enum { LIMIT_WORDS = 1048600, EMPTY_HASH = 16568 };
enum { BOOT, CREATE, EMIT, TICK, CLEAR, RESET, COLLECT, DROP, FAIL_GROWTH };
int32_t pool_op(int32_t op, int32_t a, int32_t b, int32_t c);
int32_t pool_live(void);
int32_t pool_capacity(void);
int32_t pool_fingerprint(void);
int32_t pool_alloc(void);
int32_t pool_resize(void);
int32_t pool_free(void);
int32_t pool_requested(void);
int32_t pool_metadata(void);
void *pool_block(void);
#ifdef __cplusplus
}
#endif
#endif
