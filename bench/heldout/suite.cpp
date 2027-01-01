// The same twelve programs as suite.vey. Input words are nonnegative and
// below 2^24, so all signed intermediate values fit in 32 bits.
#define TASK extern "C"
static int a[16384], b[16384], c[16384];
static float x[16384], y[16384], z[16384];
static unsigned char t[16384];

TASK void *place(int i) {
    switch (i) {
        case 0: return a;
        case 1: return x;
        case 2: return y;
        case 3: return t;
        case 4: return b;
        case 5: return c;
        default: return z;
    }
}

static int lower(int p, int q) { return p < q ? p : q; }

TASK int task0() {
    for (int i = 0; i < 16; ++i) c[i] = 0;
    for (int i = 0; i < 16384; ++i) ++c[t[i] & 15];
    int start = 0;
    for (int k = 0; k < 16; ++k) {
        int count = c[k];
        c[k] = start;
        start += count;
    }
    for (int i = 0; i < 16384; ++i) {
        int k = t[i] & 15;
        b[c[k]++] = a[i];
    }
    return b[0] ^ b[1234] ^ b[16383];
}

TASK int task1() {
    for (int i = 0; i < 128; ++i) b[i] = a[i] & 255;
    for (int row = 1; row < 128; ++row) {
        for (int col = 0; col < 128; ++col) {
            int i = row * 128 + col;
            int up = i - 128;
            int left = b[up - (col > 0)];
            int right = b[up + (col < 127)];
            b[i] = (a[i] & 255) + lower(b[up], lower(left, right));
        }
    }
    int best = b[16256];
    for (int i = 16257; i < 16384; ++i) best = lower(best, b[i]);
    return best;
}

TASK int task2() {
    int contacts = 0;
    for (int i = 0; i < 192; ++i) {
        int px = a[i] & 1023, py = (a[i] >> 10) & 1023;
        int radius = 16 + t[i];
        for (int j = i+1; j < 192; ++j) {
            int dx = (a[j] & 1023) - px;
            int dy = ((a[j] >> 10) & 1023) - py;
            int limit = radius + t[j];
            if (dx*dx + dy*dy <= limit*limit) ++contacts;
        }
    }
    return contacts;
}

TASK float task3() {
    float estimate = 0;
    for (int i = 0; i < 16384; ++i) {
        float delta = x[i] - y[i];
        estimate += (delta - estimate) * .0625f;
        z[i] = estimate;
    }
    return estimate;
}

TASK int task4() {
    for (int i = 0; i < 16384; ++i) {
        int k = t[i] & 15, back = 16 - k;
        int rb = ((a[i] & 0xff00ff) * k + 0x200080 * back) >> 4;
        int g = ((a[i] & 0x00ff00) * k + 0x004000 * back) >> 4;
        b[i] = (rb & 0xff00ff) | (g & 0x00ff00);
    }
    return b[3] ^ b[8191];
}

TASK int task5() {
    for (int i = 0; i < 1024; ++i) b[i] = 0;
    int granted = 0;
    for (int i = 0; i < 16384; ++i) {
        int target = a[i] & 1023;
        if (i >= b[target]) {
            ++granted;
            b[target] = i + 16 + t[i]*3;
        }
    }
    return granted;
}

TASK float task6() {
    for (int row = 0; row < 128; ++row) {
        float horizon = 0;
        for (int col = 0; col < 128; ++col) {
            int i = row*128 + col;
            horizon = x[i] > horizon - .375f ? x[i] : horizon - .375f;
            z[i] = horizon - x[i];
        }
    }
    return z[400] + z[16000];
}

TASK int task7() {
    int best = 0, streak = 0, previous = 0;
    for (int i = 0; i < 16384; ++i) {
        int power = t[i];
        if (!power) streak = 0;
        else if (power < previous) streak = 1;
        else ++streak;
        previous = power;
        if (streak > best) best = streak;
    }
    return best;
}

TASK float task8() {
    float ux = x[13] * .015625f, uy = y[31] * .015625f;
    float cx = x[9], cy = y[7];
    for (int i = 0; i < 16384; ++i)
        z[i] = (x[i] - cx)*ux + (y[i] - cy)*uy;
    return z[512] + z[4095];
}

TASK int task9() {
    for (int row = 0; row < 128; ++row) {
        int sum = 0;
        for (int col = 0; col < 128; ++col) {
            int i = row*128 + col;
            sum += a[i] & 255;
            b[i] = sum + (row == 0 ? 0 : b[i-128]);
        }
    }
    int peak = 0;
    for (int row = 8; row < 128; ++row) {
        for (int col = 8; col < 128; ++col) {
            int i = row*128 + col;
            int box = b[i] - b[i-8] - b[i-1024] + b[i-1032];
            if (box > peak) peak = box;
        }
    }
    return peak;
}

TASK int task10() {
    for (int i = 0; i < 16; ++i) b[i] = -1;
    for (int i = 0; i < 16384; ++i) {
        int value = a[i];
        if (value > b[15]) {
            int j = 15;
            while (j > 0 && b[j-1] < value) {
                b[j] = b[j-1];
                --j;
            }
            b[j] = value;
        }
    }
    return b[0] - b[15];
}

TASK int task11() {
    unsigned long long total = 0;
    for (int i = 0; i < 16384; ++i)
        total += (unsigned long long)a[i] * ((t[i] & 15) + 1);
    return (int)(total >> 32) ^ (int)total;
}
