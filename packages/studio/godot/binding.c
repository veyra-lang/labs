/* Veyra's Godot 4.8 bridge. The editor generates gdextension_interface.h.
 * Every instance owns a private simulation. Only numeric values or packed
 * arrays cross the boundary. Returned arrays never borrow simulation memory. */
#include "gdextension_interface.h"
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <float.h>
#include <limits.h>
#include "settings.h"

_Static_assert(sizeof(void *) == 8, "Use a 64-bit Godot editor and toolchain.");
typedef struct {
    uint64_t opaque;
} Name;
typedef union {
    GDExtensionInt integer;
    GDExtensionBool flag;
    double number;
    uint64_t array[2];
} NativeValue;

typedef GDExtensionVariantType Type;
enum {
    EMPTY = GDEXTENSION_VARIANT_TYPE_NIL,
    BOOL_ARG = GDEXTENSION_VARIANT_TYPE_BOOL,
    INT_ARG = GDEXTENSION_VARIANT_TYPE_INT,
    FLOAT_ARG = GDEXTENSION_VARIANT_TYPE_FLOAT,
    SERIES = GDEXTENSION_VARIANT_TYPE_PACKED_FLOAT64_ARRAY
};

#define API(f) GDExtensionInterface##f
static API(ClassdbConstructObject3) construct;
static API(ObjectSetInstance) attach;
static API(ObjectMethodBindPtrcall) method_call;
static API(ClassdbGetMethodBind) find_method;
static API(ClassdbRegisterExtensionClass6) add_class;
static API(ClassdbRegisterExtensionClassMethod) add_method;
static API(ClassdbUnregisterExtensionClass) drop_class;
static API(StringNameNewWithUtf8Chars) name_new;
static API(StringNewWithUtf8Chars) string_new;
static API(VariantGetType) variant_type;
static API(PackedFloat64ArrayOperatorIndex) mut_data;
static API(PackedFloat64ArrayOperatorIndexConst) const_data;
static GDExtensionPtrBuiltInMethod resize_array, array_size;
static GDExtensionPtrConstructor new_array;
static GDExtensionPtrDestructor drop_array, name_drop, string_drop;
static GDExtensionVariantFromTypeConstructorFunc to_variant[SERIES + 1];
static GDExtensionTypeFromVariantConstructorFunc from_variant[SERIES + 1];
static GDExtensionClassLibraryPtr library;
static GDExtensionMethodBindPtr notify;
static Name base, class_name, empty, blank;

typedef struct {
    const char *name;
    Type result;
    int argc;
    Type args[VY_MAX_ARGS];
    const char *names[VY_MAX_ARGS];
    unsigned code;
} Method;

static double *series(void *out, int64_t n) {
    const void *sizes[] = {&n};
    int64_t error = 0;
    resize_array(out, sizes, &error, 1);
    if (error != 0 || n == 0)
        return NULL;
    return mut_data(out, 0);
}

static int64_t length(const void *in) {
    int64_t n = 0;
    array_size((void *)in, NULL, &n, 0);
    return n;
}

static int64_t integer(const void *arg) { return *(const int64_t *)arg; }
static double number(const void *arg) { return *(const double *)arg; }
static int boolean(const void *arg) { return !!*(const GDExtensionBool *)arg; }
static int fits(double x) { return !isfinite(x) || fabs(x) <= FLT_MAX; }
static int fits32(int64_t x) { return x >= INT32_MIN && x <= INT32_MAX; }

#include "methods.inc"

static void pointer_call(void *raw, GDExtensionClassInstancePtr instance, const void *const *args,
                         void *ret) {
    const Method *m = raw;
    /* Godot may discard a return value. The method must still run once. */
    NativeValue temporary = {0};
    if (!ret && m->result == SERIES)
        new_array(&temporary, NULL);
    dispatch(instance, m->code, args, ret ? ret : &temporary);
    if (!ret && m->result == SERIES)
        drop_array(&temporary);
}

static void variant_call(void *raw, GDExtensionClassInstancePtr instance, const void *const *args,
                         int64_t count, GDExtensionVariantPtr ret, GDExtensionCallError *error) {
    const Method *m = raw;
    *error = (GDExtensionCallError){.error = GDEXTENSION_CALL_OK};
    if (count != m->argc) {
        error->error = count > m->argc ? GDEXTENSION_CALL_ERROR_TOO_MANY_ARGUMENTS
                                       : GDEXTENSION_CALL_ERROR_TOO_FEW_ARGUMENTS;
        error->expected = m->argc;
        return;
    }
    if (!instance) {
        error->error = GDEXTENSION_CALL_ERROR_INSTANCE_IS_NULL;
        return;
    }
    NativeValue values[VY_MAX_ARGS] = {0}, out = {0};
    const void *params[VY_MAX_ARGS];
    int converted = 0;
    for (int i = 0; i < count; i++) {
        Type type = variant_type(args[i]);
        if (type == INT_ARG && m->args[i] == FLOAT_ARG) {
            int64_t v = 0;
            from_variant[INT_ARG](&v, (void *)args[i]);
            values[i].number = (double)v;
        } else if (type != m->args[i]) {
            error->error = GDEXTENSION_CALL_ERROR_INVALID_ARGUMENT;
            error->argument = i;
            error->expected = (int32_t)m->args[i];
            goto done;
        } else
            from_variant[type](&values[i], (void *)args[i]);
        params[i] = &values[i];
        converted++;
    }
    if (m->result == SERIES)
        new_array(&out, NULL);
    dispatch(instance, m->code, params, &out);
    if (ret && m->result != EMPTY)
        to_variant[m->result](ret, &out);
    if (m->result == SERIES)
        drop_array(&out);
done:
    for (int i = 0; i < converted; i++)
        if (m->args[i] == SERIES)
            drop_array(&values[i]);
}

static GDExtensionObjectPtr create_object(void *data, GDExtensionBool send_notification) {
    (void)data;
    Instance *state = new_instance();
    if (!state)
        return NULL;
    GDExtensionObjectPtr object = construct(&base);
    if (!object) {
        release(state);
        return NULL;
    }
    attach(object, &class_name, state);
    if (send_notification) {
        const int64_t post = 0;
        const GDExtensionBool reverse = 0;
        const void *params[] = {&post, &reverse};
        method_call(notify, object, params, NULL);
    }
    return object;
}
static void free_object(void *data, GDExtensionClassInstancePtr state) {
    (void)data;
    release(state);
}
static GDExtensionPropertyInfo property(Name *name, Type type) {
    return (GDExtensionPropertyInfo){.type = type,
                                     .name = name,
                                     .class_name = &empty,
                                     .hint = 0,
                                     .hint_string = &blank,
                                     .usage = 6};
}
static void install(Method *entry) {
    Name name, labels[VY_MAX_ARGS];
    name_new(&name, entry->name);
    GDExtensionPropertyInfo result = property(&empty, entry->result);
    GDExtensionPropertyInfo args[VY_MAX_ARGS];
    GDExtensionClassMethodArgumentMetadata info[VY_MAX_ARGS] = {0};
    for (int i = 0; i < entry->argc; i++) {
        name_new(&labels[i], entry->names[i]);
        args[i] = property(&labels[i], entry->args[i]);
    }
    GDExtensionClassMethodInfo signature = {
        .name = &name,
        .method_userdata = entry,
        .call_func = variant_call,
        .ptrcall_func = pointer_call,
        .method_flags = GDEXTENSION_METHOD_FLAGS_DEFAULT,
        .has_return_value = entry->result != EMPTY,
        .return_value_info = &result,
        .argument_count = (uint32_t)entry->argc,
        .arguments_info = args,
        .arguments_metadata = info,
    };
    add_method(library, &class_name, &signature);
    for (int i = 0; i < entry->argc; i++)
        name_drop(&labels[i]);
    name_drop(&name);
}

static void start(void *data, GDExtensionInitializationLevel level) {
    (void)data;
    if (level != GDEXTENSION_INITIALIZATION_SCENE)
        return;
    name_new(&base, "RefCounted");
    name_new(&class_name, VY_CLASS);
    name_new(&empty, "");
    string_new(&blank, "");
    Name object, method;
    name_new(&object, "Object");
    name_new(&method, "notification");
    notify = find_method(&object, &method, 4023243586LL);
    name_drop(&method);
    name_drop(&object);
    if (!notify)
        return;
    GDExtensionClassCreationInfo6 creation = {
        .is_exposed = 1,
        .create_instance_func = create_object,
        .free_instance_func = free_object,
    };
    add_class(library, &class_name, &base, &creation);
    for (size_t i = 0; i < sizeof(methods) / sizeof(methods[0]); i++)
        install(&methods[i]);
}

static void stop(void *data, GDExtensionInitializationLevel level) {
    (void)data;
    if (level != GDEXTENSION_INITIALIZATION_SCENE)
        return;
    if (notify)
        drop_class(library, &class_name);
    name_drop(&base);
    name_drop(&class_name);
    name_drop(&empty);
    string_drop(&blank);
    notify = NULL;
}

#ifdef _WIN32
#define VY_PUBLIC __declspec(dllexport)
#else
#define VY_PUBLIC __attribute__((visibility("default")))
#endif

VY_PUBLIC GDExtensionBool veyra_init(GDExtensionInterfaceGetProcAddress lookup,
                                     GDExtensionClassLibraryPtr lib,
                                     GDExtensionInitialization *config) {
#define GET(field, type, name)                                                                     \
    if (!(field = (API(type))lookup(name)))                                                        \
    return 0
    GET(construct, ClassdbConstructObject3, "classdb_construct_object3");
    GET(attach, ObjectSetInstance, "object_set_instance");
    GET(method_call, ObjectMethodBindPtrcall, "object_method_bind_ptrcall");
    GET(find_method, ClassdbGetMethodBind, "classdb_get_method_bind");
    GET(add_class, ClassdbRegisterExtensionClass6, "classdb_register_extension_class6");
    GET(add_method, ClassdbRegisterExtensionClassMethod, "classdb_register_extension_class_method");
    GET(drop_class, ClassdbUnregisterExtensionClass, "classdb_unregister_extension_class");
    GET(name_new, StringNameNewWithUtf8Chars, "string_name_new_with_utf8_chars");
    GET(string_new, StringNewWithUtf8Chars, "string_new_with_utf8_chars");
    GET(variant_type, VariantGetType, "variant_get_type");
    GET(mut_data, PackedFloat64ArrayOperatorIndex, "packed_float64_array_operator_index");
    GET(const_data, PackedFloat64ArrayOperatorIndexConst,
        "packed_float64_array_operator_index_const");
    API(GetVariantFromTypeConstructor) wrap;
    API(GetVariantToTypeConstructor) unwrap;
    API(VariantGetPtrConstructor) constructor;
    API(VariantGetPtrDestructor) destructor;
    API(VariantGetPtrBuiltinMethod) method;
    GET(wrap, GetVariantFromTypeConstructor, "get_variant_from_type_constructor");
    GET(unwrap, GetVariantToTypeConstructor, "get_variant_to_type_constructor");
    GET(constructor, VariantGetPtrConstructor, "variant_get_ptr_constructor");
    GET(destructor, VariantGetPtrDestructor, "variant_get_ptr_destructor");
    GET(method, VariantGetPtrBuiltinMethod, "variant_get_ptr_builtin_method");
#undef GET
    for (int type = BOOL_ARG; type <= SERIES; type++) {
        if (type > FLOAT_ARG && type != SERIES)
            continue;
        to_variant[type] = wrap(type);
        from_variant[type] = unwrap(type);
        if (!to_variant[type] || !from_variant[type])
            return 0;
    }
    new_array = constructor(SERIES, 0);
    drop_array = destructor(SERIES);
    name_drop = destructor(GDEXTENSION_VARIANT_TYPE_STRING_NAME);
    string_drop = destructor(GDEXTENSION_VARIANT_TYPE_STRING);
    if (!new_array || !drop_array || !name_drop || !string_drop)
        return 0;
    Name size, resize;
    name_new(&size, "size");
    name_new(&resize, "resize");
    resize_array = method(SERIES, &resize, 848867239);
    array_size = method(SERIES, &size, 3173160232LL);
    name_drop(&size);
    name_drop(&resize);
    if (!resize_array || !array_size)
        return 0;
    library = lib;
    config->minimum_initialization_level = GDEXTENSION_INITIALIZATION_SCENE;
    config->initialize = start;
    config->deinitialize = stop;
    config->userdata = NULL;
    return 1;
}
