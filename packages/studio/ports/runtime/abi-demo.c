/* Minimal C host. Build with make and run ./demo from this folder. */
#include "veyra_port.h"
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    if (vgp_abi() != VGP_ABI) return 1;
    vgp_options options;
    vgp_defaults(&options);
    vgp_layout layout;
    if (vgp_measure(&options, &layout) != VGP_OK) return 2;
    FILE *file = fopen("art.bin", "rb");
    if (!file) return 3;
    size_t size = (size_t)layout.artwork;
    unsigned char *art = malloc(size);
    int ok = art && fread(art, 1, size, file) == size && fgetc(file) == EOF;
    fclose(file);
    vgp_game *game = NULL;
    int status = ok ? vgp_open(&game, &options, art, size) : VGP_ARTWORK;
    free(art);
    if (status != VGP_OK) {
        fprintf(stderr, "%s\n", vgp_message(status));
        return 4;
    }
    const vg_frame *frame = vgp_read(game);
    const uint32_t *pixels = vgp_pixels(game);
    if (!pixels || !frame) { vgp_close(game); return 5; }
    printf("{\"tick\":%d,\"hz\":%d,\"width\":%u,\"height\":%u,\"bytes\":%llu,"
           "\"artworkBytes\":%llu,\"firstPixel\":%u}\n",
           frame->tick, frame->hz, layout.width, layout.height,
           (unsigned long long)layout.total, (unsigned long long)layout.artwork, pixels[0]);
    vgp_close(game);
    return 0;
}
