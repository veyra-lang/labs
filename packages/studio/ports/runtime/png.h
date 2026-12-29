/* A dependency-free RGB PNG snapshot. Stored DEFLATE blocks use no dictionary. */
static void big32(unsigned char *p, uint32_t n) {
    p[0] = (unsigned char)(n >> 24);
    p[1] = (unsigned char)(n >> 16);
    p[2] = (unsigned char)(n >> 8);
    p[3] = (unsigned char)n;
}
static int pngBlock(FILE *file, const char *type, const unsigned char *data, unsigned len) {
    unsigned char header[4];
    big32(header, len);
    if (fwrite(header, 1, 4, file) != 4 || fwrite(type, 1, 4, file) != 4 ||
        (len && fwrite(data, 1, len, file) != len))
        return 0;
    uint32_t crc = 0xffffffff;
    for (unsigned i = 0; i < len + 4; i++) {
        crc ^= i < 4 ? (unsigned char)type[i] : data[i - 4];
        for (int j = 0; j < 8; j++)
            crc = (crc >> 1) ^ (crc & 1 ? 0xedb88320u : 0);
    }
    big32(header, ~crc);
    return fwrite(header, 1, 4, file) == 4;
}
static int snapshot(const char *name) {
    unsigned stride = 1 + 3 * (unsigned)W, total = stride * (unsigned)screenHeight;
    unsigned char *raw = malloc(total), *z = malloc(total + total / 65535 * 5 + 16);
    if (!raw || !z) {
        free(raw);
        free(z);
        return 0;
    }
    for (int y = 0; y < screenHeight; y++) {
        unsigned char *p = raw + stride * y;
        *p++ = 0;
        for (int x = 0; x < W; x++) {
            unsigned c = surface[y * W + x];
            *p++ = (unsigned char)(c >> 16);
            *p++ = (unsigned char)(c >> 8);
            *p++ = (unsigned char)c;
        }
    }
    uint32_t a = 1, b = 0;
    for (unsigned i = 0; i < total; i++) {
        a = (a + raw[i]) % 65521;
        b = (a + b) % 65521;
    }
    z[0] = 0x78;
    z[1] = 1;
    unsigned used = 2;
    for (unsigned i = 0; i < total;) {
        unsigned n = total - i > 65535 ? 65535 : total - i;
        z[used++] = (unsigned char)(i + n == total);
        z[used++] = (unsigned char)n;
        z[used++] = (unsigned char)(n >> 8);
        z[used++] = (unsigned char)~n;
        z[used++] = (unsigned char)(~n >> 8);
        memcpy(z + used, raw + i, n);
        used += n;
        i += n;
    }
    big32(z + used, (b << 16) | a);
    used += 4;
    unsigned char header[13] = {0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0};
    big32(header, W);
    big32(header + 4, screenHeight);
    FILE *file = fopen(name, "wbx");
    int ok = file && fwrite("\211PNG\r\n\032\n", 1, 8, file) == 8 &&
             pngBlock(file, "IHDR", header, 13) && pngBlock(file, "IDAT", z, used) &&
             pngBlock(file, "IEND", NULL, 0);
    if (file && fclose(file))
        ok = 0;
    free(raw);
    free(z);
    return ok;
}
