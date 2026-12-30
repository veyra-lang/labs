// The programs of suite.vey in C++. Arrays are not bounds checked.
#define TASK extern "C"
using byte = unsigned char;
static int a[16384], b[16384], c[16384], d[16384];
static float x[16384], y[16384], z[16384], w[16384];
static byte t[16384], u[32768];
template <class N> static inline N lower(N p, N q) { return q < p ? q : p; }
template <class N> static inline N upper(N p, N q) { return p < q ? q : p; }

TASK void *place(int i) { return i == 0 ? (void *)a : i == 1 ? (void *)x : i == 2 ? (void *)y : (void *)t; }

TASK int task0() {
    int tail = 0;
    for (int i = 0; i < 16384; i++) b[i] = 0;
    for (int i = 0; i < 24; i++) {
        int at = a[i] & 16383;
        b[at] = 24;
        c[tail++] = at;
    }
    int head = 0;
    while (head < tail) {
        int at = c[head++ & 16383];
        int light = b[at] - 1;
        if (light > 0) {
            int column = at & 127;
            auto visit = [&](int next) {
                if ((a[next] & 7) != 0 && b[next] < light) {
                    b[next] = light;
                    c[tail++ & 16383] = next;
                }
            };
            if (column > 0) visit(at - 1);
            if (column < 127) visit(at + 1);
            if (at >= 128) visit(at - 128);
            if (at < 16256) visit(at + 128);
        }
    }
    int sum = 0;
    for (int i = 0; i < 16384; i++) sum += b[i];
    return sum;
}

TASK float task1() {
    for (int row = 0; row < 128; row++)
        for (int column = 2; column < 126; column++) {
            int i = row * 128 + column;
            z[i] = x[i - 2] * 0.0625f + x[i - 1] * 0.25f + x[i] * 0.375f + x[i + 1] * 0.25f + x[i + 2] * 0.0625f;
        }
    for (int row = 2; row < 126; row++)
        for (int column = 2; column < 126; column++) {
            int i = row * 128 + column;
            w[i] = z[i - 256] * 0.0625f + z[i - 128] * 0.25f + z[i] * 0.375f + z[i + 128] * 0.25f + z[i + 256] * 0.0625f;
        }
    return w[4200] + w[9000];
}

TASK int task2() {
    for (int i = 0; i < 1024; i++) b[i] = -1;
    for (int i = 0; i < 2048; i++) {
        int cell = ((int)y[i] & 31) * 32 + ((int)x[i] & 31);
        c[i] = b[cell];
        b[cell] = i;
    }
    int hits = 0;
    for (int i = 0; i < 2048; i++) {
        int column = (int)x[i] & 31, row = (int)y[i] & 31;
        for (int r = upper(row - 1, 0); r < lower(row + 2, 32); r++)
            for (int q = upper(column - 1, 0); q < lower(column + 2, 32); q++)
                for (int j = b[r * 32 + q]; j > i; j = c[j]) {
                    float dx = x[i] - x[j], dy = y[i] - y[j];
                    if (dx * dx + dy * dy < 0.16f) hits++;
                }
    }
    return hits;
}

TASK float task3() {
    float total = 0;
    for (int ray = 0; ray < 64; ray++) {
        float ox = x[ray], oy = y[ray];
        float ix = 1.0f / (x[ray + 64] - 15.9f), iy = 1.0f / (y[ray + 64] - 15.9f);
        float best = 1000;
        for (int i = 0; i < 256; i++) {
            float left = (x[i + 512] - ox) * ix, right = (x[i + 512] + 0.8f - ox) * ix;
            float top = (y[i + 512] - oy) * iy, bottom = (y[i + 512] + 0.8f - oy) * iy;
            float enter = upper(lower(left, right), lower(top, bottom));
            float leave = lower(upper(left, right), upper(top, bottom));
            if (enter <= leave && leave >= 0 && enter < best) best = enter;
        }
        total += best;
    }
    return total;
}

TASK float task4() {
    for (int i = 0; i < 1024; i++) {
        z[i] = (float)i * 0.1f + x[i] * 0.01f;
        w[i] = y[i] * 0.02f;
    }
    for (int k = 0; k < 8; k++)
        for (int i = 0; i < 1023; i++) {
            float dx = z[i + 1] - z[i], dy = w[i + 1] - w[i];
            float length = __builtin_sqrtf(dx * dx + dy * dy) + 0.0001f;
            float pull = (length - 0.1f) / length * 0.5f;
            z[i] += dx * pull;
            w[i] += dy * pull;
            z[i + 1] -= dx * pull;
            w[i + 1] -= dy * pull;
        }
    return z[512] + w[700];
}

TASK int task5() {
    for (int i = 0; i < 16384; i++) b[i] = (a[i] >> 3) & 1;
    int alive = 0;
    for (int row = 1; row < 127; row++)
        for (int column = 1; column < 127; column++) {
            int i = row * 128 + column;
            int n = b[i - 129] + b[i - 128] + b[i - 127] + b[i - 1] + b[i + 1] + b[i + 127] + b[i + 128] + b[i + 129];
            c[i] = n == 3 || (n == 2 && b[i] == 1);
            alive += c[i];
        }
    return alive;
}

static float corner(int px, int py) {
    unsigned h = (unsigned)px * 374761393u + (unsigned)py * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return (float)((h ^ (h >> 16)) & 65535) * 0.0000152587890625f;
}

TASK float task6() {
    float sum = 0;
    for (int row = 0; row < 64; row++)
        for (int column = 0; column < 64; column++) {
            float size = 0.125f, weight = 0.5f, value = 0;
            for (int k = 0; k < 2; k++) {
                float px = (float)column * size, py = (float)row * size;
                int gx = (int)px, gy = (int)py;
                float fx = px - (float)gx, fy = py - (float)gy;
                float sx = fx * fx * (3.0f - 2.0f * fx), sy = fy * fy * (3.0f - 2.0f * fy);
                float top = corner(gx, gy) * (1.0f - sx) + corner(gx + 1, gy) * sx;
                float low = corner(gx, gy + 1) * (1.0f - sx) + corner(gx + 1, gy + 1) * sx;
                value += (top * (1.0f - sy) + low * sy) * weight;
                size *= 2.0f;
                weight *= 0.5f;
            }
            z[row * 64 + column] = value;
            sum += value;
        }
    return sum;
}

TASK float task7() {
    for (int row = 1; row < 127; row++)
        for (int column = 1; column < 127; column++) {
            int i = row * 128 + column;
            float dx = x[i - 1] - x[i + 1], dy = x[i - 128] - x[i + 128];
            float scale = 1.0f / __builtin_sqrtf(dx * dx + dy * dy + 4.0f);
            z[i] = dx * scale;
            w[i] = dy * scale;
        }
    return z[5000] + w[7000];
}

TASK int task8() {
    for (int i = 0; i < 4096; i++) b[i] = 1 << 28;
    b[0] = c[0] = d[0] = 0;
    int size = 1;
    while (size > 0) {
        int cost = c[0], at = d[0];
        size--;
        int lastCost = c[size], lastAt = d[size], hole = 0;
        while (hole * 2 + 1 < size) {
            int child = hole * 2 + 1;
            if (child + 1 < size && c[child + 1] < c[child]) child++;
            if (c[child] >= lastCost) break;
            c[hole] = c[child];
            d[hole] = d[child];
            hole = child;
        }
        c[hole] = lastCost;
        d[hole] = lastAt;
        if (cost > b[at]) continue;
        for (int side = 0; side < 4; side++) {
            int column = (at & 63) + (side == 0) - (side == 1);
            int row = (at >> 6) + (side == 2) - (side == 3);
            if (column < 0 || column > 63 || row < 0 || row > 63) continue;
            int next = row * 64 + column;
            int reach = cost + 1 + (a[next] & 15);
            if (reach < b[next]) {
                b[next] = reach;
                int k = size++;
                while (k > 0 && c[(k - 1) >> 1] > reach) {
                    c[k] = c[(k - 1) >> 1];
                    d[k] = d[(k - 1) >> 1];
                    k = (k - 1) >> 1;
                }
                c[k] = reach;
                d[k] = next;
            }
        }
    }
    return b[4095];
}

TASK float task9() {
    const float c0 = 0.96f, s0 = 0.28f, c1 = 0.6f, s1 = 0.8f;
    for (int i = 0; i < 4096; i++) {
        float px = x[i], py = y[i], k = x[i + 4096] * 0.03125f;
        float ax = px * c0 - py * s0 + 1.5f, ay = px * s0 + py * c0 - 0.5f;
        float bx = px * c1 - py * s1 - 2.0f, by = px * s1 + py * c1 + 1.0f;
        z[i] = ax + (bx - ax) * k;
        w[i] = ay + (by - ay) * k;
    }
    return z[77] + w[3000];
}

TASK int task10() {
    int out = 0, i = 0;
    while (i < 16384) {
        byte v = t[i];
        int n = 1;
        while (n < 255 && i + n < 16384 && t[i + n] == v) n++;
        u[out] = (byte)n;
        u[out + 1] = v;
        out += 2;
        i += n;
    }
    int at = 0;
    unsigned sum = 0;
    for (int k = 0; k < out >> 1; k++) {
        int n = u[k * 2];
        unsigned v = u[k * 2 + 1];
        for (int j = 0; j < n; j++) sum = sum * 31 + v;
        at += n;
    }
    return (int)sum ^ at ^ out;
}

TASK int task11() {
    for (int i = 0; i < 256; i++) {
        unsigned v = (unsigned)i;
        for (int k = 0; k < 8; k++) v = (v >> 1) ^ (0xEDB88320u & -(v & 1));
        d[i] = (int)v;
    }
    unsigned crc = ~0u;
    for (int i = 0; i < 16384; i++) crc = (unsigned)d[(crc ^ t[i]) & 255] ^ (crc >> 8);
    return (int)~crc;
}
