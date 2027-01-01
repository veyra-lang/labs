// Freestanding C++17. All signed arithmetic stays within the protocol's domains.
#define ENTRY extern "C"
alignas(16) static int a[16384], e[16384], b[16384], c[16384];
alignas(16) static float x[16384], y[16384], z[16384];
alignas(16) static unsigned char t[16384];

ENTRY void *place(int i) {
    switch (i) {
        case 0: return a;
        case 1: return e;
        case 2: return x;
        case 3: return y;
        case 4: return t;
        case 5: return b;
        case 6: return c;
        case 7: return z;
        default: return nullptr;
    }
}

static inline int lower(int u, int v) { return u < v ? u : v; }
static inline int upper(int u, int v) { return u > v ? u : v; }

ENTRY int task0() {
    for (int i = 0; i < 16384; ++i)
        b[i] = lower(255, (a[i] + 16384 + (t[i] & 127)) >> 7);
    return b[0] + b[767] + b[16383];
}

ENTRY int task1() {
    for (int row = 1; row < 127; ++row) {
        for (int col = 1; col < 127; ++col) {
            int p = row * 128 + col;
            int hi = upper(a[p], upper(upper(a[p-1], a[p+1]), upper(a[p-128], a[p+128])));
            int lo = lower(a[p], lower(lower(a[p-1], a[p+1]), lower(a[p-128], a[p+128])));
            b[p] = hi - lo;
        }
    }
    return b[129] ^ b[529] ^ b[16254];
}

ENTRY int task2() {
    for (int k = 0; k < 64; ++k) b[k] = c[k] = 0;
    for (int i = 0; i < 16384; ++i) {
        int channel = t[i] >> 2;
        b[channel] += a[i];
        ++c[channel];
    }
    return b[3] ^ b[57] ^ c[31];
}

ENTRY int task3() {
    int count = 0;
    for (int i = 0; i < 16384; ++i) {
        if (a[i] >= 0 && t[i] < 128) {
            b[count] = i;
            c[count] = e[i];
            ++count;
        }
    }
    return count;
}

static inline int visit(int cell, int d, int tail) {
    if (!b[cell] && (t[cell] & 7)) {
        b[cell] = d;
        c[tail++] = cell;
    }
    return tail;
}

ENTRY int task4() {
    for (int i = 0; i < 9216; ++i) b[i] = 0;
    c[0] = 0;
    b[0] = 1;
    int head = 0, tail = 1;
    while (head < tail) {
        int at = c[head++], d = b[at] + 1, col = at % 96;
        if (col > 0) tail = visit(at-1, d, tail);
        if (col < 95) tail = visit(at+1, d, tail);
        if (at >= 96) tail = visit(at-96, d, tail);
        if (at < 9120) tail = visit(at+96, d, tail);
    }
    return tail + b[9215];
}

ENTRY int task5() {
    int length = 0;
    for (int i = 0; i < 16384; ++i) {
        int key = a[i], low = 0, high = length;
        while (low < high) {
            int mid = (low + high) >> 1;
            if (b[mid] < key) low = mid + 1;
            else high = mid;
        }
        b[low] = key;
        if (low == length) ++length;
    }
    return length;
}

ENTRY int task6() {
    for (int i = 0; i < 2048; ++i) {
        float best = 4096;
        int chosen = 0;
        for (int j = 0; j < 16; ++j) {
            float dx = x[i] - x[2048+j], dy = y[i] - y[2048+j];
            float d = dx * dx + dy * dy;
            if (d < best) {
                best = d;
                chosen = j;
            }
        }
        b[i] = chosen;
        z[i] = best;
    }
    return b[15] + b[2047];
}

ENTRY int task7() {
    int count = 0;
    for (int i = 0; i < 160; ++i) {
        for (int j = i+1; j < 160; ++j) {
            int span = t[i] + t[j];
            if (__builtin_abs(a[i]-a[j]) <= 128+span && __builtin_abs(e[i]-e[j]) <= 64+span)
                ++count;
        }
    }
    return count;
}

ENTRY int task8() {
    for (int lag = 0; lag < 8; ++lag) {
        long long sum = 0;
        for (int i = 0; i < 2048; ++i)
            sum += (long long)a[i] * (long long)e[i+lag];
        b[lag] = (int)sum;
        c[lag] = (int)((unsigned long long)sum >> 32);
    }
    return b[1] ^ c[5];
}

ENTRY float task9() {
    float level = 0;
    for (int i = 0; i < 16384; ++i) {
        float value = __builtin_fabsf(x[i] - y[i]);
        float speed = value > level ? .125f : .03125f;
        level += (value-level) * speed;
        z[i] = level;
    }
    return level;
}

ENTRY float task10() {
    for (int i = 2; i < 16382; ++i)
        z[i] = (x[i-2] + x[i-1]*4 + x[i]*6 + x[i+1]*4 + x[i+2]) * .0625f;
    return z[45] + z[16000];
}

ENTRY int task11() {
    int count = 0;
    for (int i = 0; i < 16384; ++i) {
        float u = x[i] - 16, v = y[i] - 16;
        z[i] = u * .8f + v * .6f;
        if (u * .6f - v * .8f >= 0) ++count;
    }
    return count;
}

ENTRY float task12() {
    for (int row = 0; row < 32; ++row) {
        for (int col = 0; col < 32; ++col) {
            float sum = 0;
            for (int k = 0; k < 32; ++k)
                sum += x[row*32+k] * y[k*32+col];
            z[row*32+col] = sum;
        }
    }
    return z[0] + z[1023];
}

static inline int findRoot(int node) {
    while (b[node] != node) {
        b[node] = b[b[node]];
        node = b[node];
    }
    return node;
}

ENTRY int task13() {
    for (int i = 0; i < 4096; ++i) b[i] = i;
    int groups = 4096;
    for (int i = 0; i < 16384; ++i) {
        int u = findRoot(a[i] & 4095), v = findRoot(e[i] & 4095);
        if (u != v) {
            b[upper(u, v)] = lower(u, v);
            --groups;
        }
    }
    return groups;
}

ENTRY int task14() {
    bool escaped = false, quoted = false;
    int count = 0;
    for (int i = 0; i < 16384; ++i) {
        int ch = t[i];
        if (escaped) escaped = false;
        else if (quoted && ch == 92) escaped = true;
        else if (ch == 34) quoted = !quoted;
        else if (!quoted && ch == 44) b[count++] = i;
    }
    return count;
}

ENTRY int task15() {
    int sum = 0;
    for (int i = 0; i < 16384; ++i) {
        int n = __builtin_popcount((unsigned)(a[i] ^ e[i]));
        b[i] = n;
        sum += n;
    }
    return sum;
}
