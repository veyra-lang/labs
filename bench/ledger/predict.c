// File and stream adapter only. The Veyra module owns model state and all
// inference. Each stdin line has an integer length followed by token IDs.
#include "desk.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int load(desk_state *vm, FILE *file, const char *name) {
    size_t size = 0;
    void *p = desk_buffer(vm, name, &size);
    return p && size && fread(p, 1, size, file) == size;
}

static int predict(desk_state *vm) {
    size_t bytes = 0;
    int32_t *ids = desk_buffer(vm, "tokens", &bytes);
    size_t limit = bytes / sizeof(*ids);
    int32_t *plan = desk_buffer(vm, "plan", &bytes);
    float *scores = desk_buffer(vm, "likelihood", &bytes);
    if (!ids || !plan || !scores || !limit || limit > 10000)
        return 2;
    int32_t *prior = calloc(limit, sizeof(*prior));
    if (!prior) return 2;
    int n = 0, last = 0;
    while (scanf("%d", &n) == 1) {
        if (n <= 0 || (size_t)n + 5 > limit) { free(prior); return 3; }
        for (int i = 0; i < n; ++i) {
            int id;
            if (scanf("%d", &id) != 1 || id < 0 || id >= 151936) { free(prior); return 3; }
            ids[i] = id;
        }
        // Pages from the previous answer exist in the cache. Only the
        // identical part of the prompt can be reused. Always recompute
        // the prompt's last token to produce fresh logits.
        int prefix = 0;
        while (prefix < last && prefix < n - 1 && prior[prefix] == ids[prefix])
            ++prefix;
        int failed = desk_call_rewind(vm, prefix);
        for (int i = prefix; !failed && i < n; ++i)
            failed = desk_call_advance(vm, ids[i], i + 1 == n);
        for (int i = 0; !failed && i < 6; ++i) {
            int32_t next;
            failed = desk_call_decide(vm, i, &next);
            if (!i && !plan[0]) {
                memset(plan + 1, 0, 5 * sizeof(*plan));
                memset(scores + 1, 0, 5 * sizeof(*scores));
                break;
            }
            if (!failed && i < 5) failed = desk_call_advance(vm, next, 1);
        }
        if (failed) {
            fprintf(stderr, "Veyra runtime stopped, code %d.\n", failed);
            free(prior);
            return 4;
        }
        memcpy(prior, ids, n * sizeof(*ids));
        last = n;
        for (int i = 0; i < 6; ++i) printf("%d ", (int)plan[i]);
        for (int i = 0; i < 6; ++i) printf("%.8g ", scores[i]);
        printf("%d\n", prefix);
        fflush(stdout);
    }
    free(prior);
    return feof(stdin) ? 0 : 3;
}

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    FILE *f = fopen(argv[1], "rb");
    if (!f) return 1;
    desk_state *vm = desk_new();
    int ok = vm && load(vm, f, "weights") && load(vm, f, "scale") &&
        load(vm, f, "gain") && fgetc(f) == EOF && !ferror(f);
    fclose(f);
    if (!ok) {
        fprintf(stderr, "Expected an exact decoder checkpoint.\n");
        desk_free(vm);
        return 1;
    }
    // Acknowledge the model load separately from timed calls.
    puts("ready");
    fflush(stdout);
    int status = predict(vm);
    desk_free(vm);
    return status;
}
