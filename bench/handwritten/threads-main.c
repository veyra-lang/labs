// Runs the hand-written threaded version 10,000 times.
#include <stdio.h>
#include "threads.c"

int main(void) {
    for (int i = 0; i < N; i++) {
        x[i] = (float)(i * 7919 % 131071) / 131071.0f;
        y[i] = (float)(i * 15485 % 131071) / 131071.0f;
        hx[i] = (float)(i % 512) / 512.0f;
        hy[i] = (float)(i / 512) / 256.0f;
    }
    prepare();
    for (int n = 0; n < 10000; n++)
        step(0.5f, 0.5f, 0.0004f);
    printf("%d\n", (int)(x[777] * 1000000.0f));
    return 0;
}
