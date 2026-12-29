/* This bridge has no dependency on Android framework classes. It is also
 * compiled against a desktop JVM to verify every JNI descriptor and array
 * length before a device build. The Android UI stays on the main thread.
 */
#include <jni.h>
#include <limits.h>
#include "veyra_port.h"

static vgp_game *instance(jlong handle) { return (vgp_game *)(intptr_t)handle; }
static void error(JNIEnv *env, int status) {
    if ((*env)->ExceptionCheck(env)) return;
    jclass type = (*env)->FindClass(env, "java/lang/IllegalStateException");
    if (type) (*env)->ThrowNew(env, type, vgp_message(status));
}
static jlong create_game(JNIEnv *env, jclass type, jbyteArray art, jint w, jint h, jlong limit,
                         jintArray info) {
    (void)type;
    if (!art || !info || (*env)->GetArrayLength(env, info) != 5 || limit <= 0 || w < 1 || h < 1) {
        error(env, VGP_INVALID);
        return 0;
    }
    vgp_options options;
    vgp_defaults(&options);
    options.max_width = (uint32_t)w;
    options.max_height = (uint32_t)h;
    options.max_bytes = (uint64_t)limit;
    vgp_layout layout;
    int status = vgp_measure(&options, &layout);
    if (status != VGP_OK) { error(env, status); return 0; }
    const jsize count = (*env)->GetArrayLength(env, art);
    if ((uint64_t)count != layout.artwork) { error(env, VGP_ARTWORK); return 0; }
    jbyte *data = (*env)->GetByteArrayElements(env, art, NULL);
    if (!data) return 0;
    vgp_game *p = NULL;
    status = vgp_open(&p, &options, data, (size_t)count);
    (*env)->ReleaseByteArrayElements(env, art, data, JNI_ABORT);
    if (status) { error(env, status); return 0; }
    const vg_frame *frame = vgp_read(p);
    if (!frame) {
        vgp_close(p);
        error(env, VGP_FAULT);
        return 0;
    }
    const jint dimensions[] = {(jint)layout.width, (jint)layout.height, frame->hz,
                               (jint)vgp_recorded_count(), frame->valueCount};
    (*env)->SetIntArrayRegion(env, info, 0, 5, dimensions);
    if ((*env)->ExceptionCheck(env)) { vgp_close(p); return 0; }
    return (jlong)(intptr_t)p;
}
static jint control(JNIEnv *env, jclass type, jlong h, jint command, jlong value) {
    (void)env;
    (void)type;
    vgp_game *p = instance(h);
    if (!p) return VGP_INVALID;
    switch (command) {
    case 0: return value < 0 ? VGP_INVALID : vgp_advance(p, (uint64_t)value, NULL);
    case 1: return vgp_pause(p, value != 0);
    case 2: return vgp_reset(p);
    case 3: return value < 0 || value > 1023 ? VGP_INVALID : vgp_buttons(p, (uint32_t)value);
    case 4: return vgp_replay_begin(p);
    case 5: return vgp_verify(p);
    case 6: vgp_clear(p); return VGP_OK;
    case 7: return vgp_step(p, (int32_t)value);
    default: return VGP_INVALID;
    }
}
static jint touch(JNIEnv *env, jclass type, jlong h, jint id, jint action,
                  jint phase, jdouble u, jdouble v) {
    (void)env;
    (void)type;
    return vgp_contact(instance(h), id, action, phase, u, v);
}
static jint render(JNIEnv *env, jclass type, jlong h, jintArray state,
                   jdoubleArray metrics, jintArray pixels) {
    (void)type;
    vgp_game *p = instance(h);
    const vg_frame *frame = vgp_read(p);
    const vgp_layout *layout = vgp_size(p);
    if (!frame || !layout) return VGP_FAULT;
    jsize count = (jsize)(layout->width * layout->height);
    if (!state || (*env)->GetArrayLength(env, state) != 5 ||
        !metrics || (*env)->GetArrayLength(env, metrics) != frame->valueCount ||
        (pixels && (*env)->GetArrayLength(env, pixels) != count))
        return VGP_CAPACITY;
    const jint detail[] = {frame->tick, frame->result, frame->shapeCount,
                           frame->nodeCount, frame->eventCount};
    (*env)->SetIntArrayRegion(env, state, 0, 5, detail);
    if ((*env)->ExceptionCheck(env)) return VGP_FAULT;
    if (frame->valueCount)
        (*env)->SetDoubleArrayRegion(env, metrics, 0, frame->valueCount, frame->values);
    if ((*env)->ExceptionCheck(env)) return VGP_FAULT;
    if (pixels) {
        const uint32_t *picture = vgp_pixels(p);
        if (!picture) return VGP_FAULT;
        (*env)->SetIntArrayRegion(env, pixels, 0, count, (const jint *)picture);
    }
    return (*env)->ExceptionCheck(env) ? VGP_FAULT : VGP_OK;
}
static jbyteArray save_state(JNIEnv *env, jclass type, jlong h) {
    (void)type;
    vgp_game *p = instance(h);
    size_t n = vgp_save_size(p);
    if (!n || n > INT_MAX) return NULL;
    jbyteArray result = (*env)->NewByteArray(env, (jsize)n);
    if (!result) return NULL;
    jbyte *data = (*env)->GetByteArrayElements(env, result, NULL);
    if (!data) return NULL;
    int status = vgp_save(p, data, n);
    (*env)->ReleaseByteArrayElements(env, result, data, status ? JNI_ABORT : 0);
    if (status) { error(env, status); return NULL; }
    return result;
}
static jint restore_state(JNIEnv *env, jclass type, jlong h, jbyteArray data) {
    (void)type;
    if (!data) return VGP_INVALID;
    const jsize size = (*env)->GetArrayLength(env, data);
    if (size < 52 || size > 52 + 4 * (int)VGP_MAX_TICKS) return VGP_RECORDING;
    jbyte *ptr = (*env)->GetByteArrayElements(env, data, NULL);
    if (!ptr) return VGP_MEMORY;
    int status = vgp_load(instance(h), ptr, (size_t)size);
    (*env)->ReleaseByteArrayElements(env, data, ptr, JNI_ABORT);
    return status;
}
static void free_game(JNIEnv *env, jclass type, jlong h) {
    (void)env;
    (void)type;
    vgp_close(instance(h));
}
JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM *vm, void *reserved) {
    (void)reserved;
    JNIEnv *env = NULL;
    if ((*vm)->GetEnv(vm, (void **)&env, JNI_VERSION_1_6) != JNI_OK || vgp_abi() != VGP_ABI)
        return JNI_ERR;
    jclass type = (*env)->FindClass(env, "veyra/player/NativeGame");
    if (!type) return JNI_ERR;
    const JNINativeMethod methods[] = {
        {"nCreate", "([BIIJ[I)J", (void *)create_game},
        {"nControl", "(JIJ)I", (void *)control},
        {"nContact", "(JIIIDD)I", (void *)touch},
        {"nFrame", "(J[I[D[I)I", (void *)render},
        {"nSave", "(J)[B", (void *)save_state},
        {"nRestore", "(J[B)I", (void *)restore_state},
        {"nFree", "(J)V", (void *)free_game},
    };
    if ((*env)->RegisterNatives(env, type, methods, sizeof methods / sizeof methods[0]) != JNI_OK)
        return JNI_ERR;
    return JNI_VERSION_1_6;
}
