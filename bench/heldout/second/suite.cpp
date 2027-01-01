// The programs of suite.vey in C++. Arrays are not bounds checked.
#define TASK extern "C"
using byte = unsigned char;
static int a[16384], b[16384], c[16384], d[16384];
static float x[16384], y[16384], z[16384], w[16384];
static byte t[16384];
template <class N> static inline N lower(N p, N q) { return q < p ? q : p; }
template <class N> static inline N upper(N p, N q) { return p < q ? q : p; }
static inline float root(float v) { return __builtin_sqrtf(v); }

TASK void *place(int i) { return i == 0 ? (void *)a : i == 1 ? (void *)x : i == 2 ? (void *)y : (void *)t; }

static void sift(int start, int size) {
    int value = b[start], at = start;
    while (at * 2 + 1 < size) {
        int child = at * 2 + 1;
        if (child + 1 < size && b[child + 1] > b[child]) child++;
        if (b[child] <= value) break;
        b[at] = b[child];
        at = child;
    }
    b[at] = value;
}

TASK int task0() {
    for (int i = 0; i < 4096; i++) b[i] = a[i];
    for (int i = 2047; i >= 0; i--) sift(i, 4096);
    for (int last = 4095; last > 0; last--) {
        int top = b[0];
        b[0] = b[last];
        b[last] = top;
        sift(0, last);
    }
    return b[0] ^ (b[1000] * 3) ^ b[4095];
}

TASK float task1() {
    for (int i = 0; i < 256; i++) {
        float px = x[i], py = y[i], ax = 0, ay = 0;
        int seen = 0;
        for (int j = 0; j < 256; j++) {
            float dx = x[j] - px, dy = y[j] - py;
            if (dx * dx + dy * dy < 64.0f) {
                ax += dx;
                ay += dy;
                seen++;
            }
        }
        z[i] = ax / (float)seen;
        w[i] = ay / (float)seen;
    }
    return z[7] + w[200];
}

TASK float task2() {
    float p = 0, q = 0, r = 0, s = 0;
    for (int i = 0; i < 16384; i++) {
        float sample = x[i];
        float first = sample * 0.0675f + p;
        p = sample * 0.1349f + first * 1.143f + q;
        q = sample * 0.0675f - first * 0.4128f;
        float second = first * 0.0675f + r;
        r = first * 0.1349f + second * 1.143f + s;
        s = first * 0.0675f - second * 0.4128f;
        w[i] = second;
    }
    return w[5000] + w[16383];
}

TASK int task3() {
    int sum = 0;
    for (int row = 0; row < 96; row++)
        for (int column = 0; column < 96; column++) {
            float u = (float)(column - 48) * 0.03125f, v = (float)(row - 48) * 0.03125f;
            int n = 0;
            while (n < 48 && u * u + v * v < 4.0f) {
                float next = u * u - v * v - 0.745f;
                v = 2.0f * u * v + 0.113f;
                u = next;
                n++;
            }
            sum += n;
        }
    return sum;
}

TASK float task4() {
    float m[10];
    for (int k = 0; k < 10; k++) m[k] = x[8200 + k] * 0.1f;
    for (int i = 0; i < 4096; i++) {
        float px = x[i], py = y[i], pz = x[i + 4096];
        float scale = 1.0f / (px * m[8] + py * m[9] + pz + 1.0f);
        z[i] = (px * m[0] + py * m[1] + pz * m[2] + m[3]) * scale;
        w[i] = (px * m[4] + py * m[5] + pz * m[6] + m[7]) * scale;
    }
    return z[77] + w[4000];
}

static int find(int at) {
    while (c[at] != at) {
        c[at] = c[c[at]];
        at = c[at];
    }
    return at;
}

static void join(int i, int j) {
    int p = find(i), q = find(j);
    if (p != q) c[upper(p, q)] = lower(p, q);
}

TASK int task5() {
    for (int i = 0; i < 16384; i++) c[i] = i;
    for (int i = 0; i < 16384; i++)
        if (a[i] & 1) {
            if ((i & 127) > 0 && (a[i - 1] & 1)) join(i, i - 1);
            if (i >= 128 && (a[i - 128] & 1)) join(i, i - 128);
        }
    int islands = 0;
    for (int i = 0; i < 16384; i++)
        if ((a[i] & 1) && c[i] == i) islands++;
    return islands;
}

TASK int task6() {
    for (int j = 0; j < 257; j++) d[j] = j;
    for (int i = 1; i < 257; i++) {
        int corner = d[0];
        d[0] = i;
        byte letter = t[i - 1];
        for (int j = 1; j < 257; j++) {
            int above = d[j], change = letter == t[511 + j] ? 0 : 1;
            d[j] = lower(lower(above + 1, d[j - 1] + 1), corner + change);
            corner = above;
        }
    }
    return d[256];
}

static int probe(int key) {
    int slot = (int)(((unsigned)key * 0x9e3779b1u) >> 18) & 16383;
    while (b[slot] != -1 && b[slot] != key) slot = (slot + 1) & 16383;
    return slot;
}

TASK int task7() {
    for (int i = 0; i < 16384; i++) b[i] = -1;
    for (int i = 0; i < 8192; i++) {
        int key = a[i], slot = probe(key);
        b[slot] = key;
        d[slot] = i;
    }
    int sum = 0;
    for (int i = 4096; i < 12288; i++) {
        int key = a[i], slot = probe(key);
        if (b[slot] == key) sum += d[slot];
    }
    return sum;
}

TASK int task8() {
    for (int i = 0; i < 16384; i++) {
        z[i] = 1000.0f;
        d[i] = 0;
    }
    for (int i = 0; i < 64; i++) {
        float ax = x[i] * 4.0f, ay = y[i] * 4.0f;
        float bx = ax + x[i + 64] - 16.0f, by = ay + y[i + 64] - 16.0f;
        float cx = ax + x[i + 128] - 16.0f, cy = ay + y[i + 128] - 16.0f;
        float area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (area * area > 1.0f) {
            float turn = 1.0f / area;
            int left = upper((int)lower(lower(ax, bx), cx), 0), right = lower((int)upper(upper(ax, bx), cx) + 1, 128);
            int top = upper((int)lower(lower(ay, by), cy), 0), bottom = lower((int)upper(upper(ay, by), cy) + 1, 128);
            for (int row = top; row < bottom; row++)
                for (int column = left; column < right; column++) {
                    float px = (float)column + 0.5f, py = (float)row + 0.5f;
                    float u = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * turn;
                    float v = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * turn;
                    float s = 1.0f - u - v;
                    if (u >= 0 && v >= 0 && s >= 0) {
                        float depth = u * x[i + 192] + v * x[i + 256] + s * x[i + 320];
                        int at = row * 128 + column;
                        if (depth < z[at]) {
                            z[at] = depth;
                            d[at] = i + 1;
                        }
                    }
                }
        }
    }
    int sum = 0;
    for (int i = 0; i < 16384; i++) sum += d[i];
    return sum;
}

static inline void tie(int i, int j) {
    float dx = z[j] - z[i], dy = w[j] - w[i];
    float far = root(dx * dx + dy * dy) + 0.0001f;
    float pull = (far - 1.0f) / far * 0.5f;
    z[i] += dx * pull;
    w[i] += dy * pull;
    z[j] -= dx * pull;
    w[j] -= dy * pull;
}

TASK float task9() {
    for (int i = 0; i < 2048; i++) {
        z[i] = (float)(i & 63) + x[i] * 0.02f;
        w[i] = (float)(i >> 6) + y[i] * 0.02f;
    }
    for (int pass = 0; pass < 4; pass++) {
        for (int row = 0; row < 32; row++)
            for (int column = 0; column < 63; column++) tie(row * 64 + column, row * 64 + column + 1);
        for (int row = 0; row < 31; row++)
            for (int column = 0; column < 64; column++) tie(row * 64 + column, row * 64 + column + 64);
    }
    return z[1000] + w[2000];
}

TASK int task10() {
    for (int i = 0; i < 1024; i++) d[i] = 0;
    unsigned hash = 5381;
    int length = 0, words = 0;
    for (int i = 0; i < 16384; i++) {
        byte letter = t[i];
        if (letter < 4) {
            if (length > 0) {
                d[hash & 1023]++;
                words++;
            }
            hash = 5381;
            length = 0;
        } else {
            hash = (hash * 33) ^ letter;
            length++;
        }
    }
    int most = 0;
    for (int i = 0; i < 1024; i++) most = upper(most, d[i]);
    return words * 1000 + most;
}

TASK float task11() {
    float total = 0;
    for (int row = 0; row < 32; row++)
        for (int column = 0; column < 64; column++) {
            float u = (float)(column - 32) * 0.03125f, v = (float)(16 - row) * 0.03125f;
            float k = 1.0f / root(u * u + v * v + 1.0f), far = 0;
            for (int s = 0; s < 32; s++) {
                float px = u * k * far, py = v * k * far + 1.0f, pz = k * far, near = py;
                for (int ball = 0; ball < 6; ball++) {
                    float dx = px - x[ball] * 0.25f + 4.0f, dy = py - 1.0f, dz = pz - y[ball] * 0.25f - 3.0f;
                    float gap = root(dx * dx + dy * dy + dz * dz) - 0.8f;
                    if (gap < near) near = gap;
                }
                if (near < 0.001f || far > 20.0f) break;
                far += near;
            }
            total += far;
        }
    return total;
}
