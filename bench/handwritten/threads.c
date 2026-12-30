#include <pthread.h>
#include <stdbool.h>
#define N 131072
#define WORKERS 4
float x[N], y[N], vx[N], vy[N], hx[N], hy[N];
static struct { float mx, my, gust; } args;
static pthread_barrier_t start, finish;

static void rows(int from, int to) {
    float mx = args.mx, my = args.my, gust = args.gust;
    for (int i = from; i < to; i++) {
        float dx = x[i] - mx, dy = y[i] - my;
        float blow = gust / (dx * dx + dy * dy + 0.004f);
        vx[i] = (vx[i] + (hx[i] - x[i]) * 0.05f + (dx - dy * 0.9f) * blow) * 0.88f;
        vy[i] = (vy[i] + (hy[i] - y[i]) * 0.05f + (dy + dx * 0.9f) * blow) * 0.88f;
        x[i] += vx[i];
        y[i] += vy[i];
    }
}

static void *worker(void *id) {
    int k = (int)(long)id;
    while (true) {
        pthread_barrier_wait(&start);
        rows(N / WORKERS * k, N / WORKERS * (k + 1));
        pthread_barrier_wait(&finish);
    }
    return 0;
}

void prepare(void) {
    pthread_barrier_init(&start, 0, WORKERS);
    pthread_barrier_init(&finish, 0, WORKERS);
    for (long k = 1; k < WORKERS; k++) {
        pthread_t thread;
        pthread_create(&thread, 0, worker, (void *)k);
        pthread_detach(thread);
    }
}

void step(float mx, float my, float gust) {
    args.mx = mx, args.my = my, args.gust = gust;
    pthread_barrier_wait(&start);
    rows(0, N / WORKERS);
    pthread_barrier_wait(&finish);
}
