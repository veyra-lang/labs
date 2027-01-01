# Portable C11 board. The windowed target uses the macOS SDK.
CC ?= cc
CFLAGS ?= -O3
BASE = -std=c11 -ffp-contract=off
FRAMEWORKS = -framework AppKit -framework CoreGraphics -framework CoreText -framework QuartzCore -framework ImageIO -framework AudioToolbox

ifneq (,$(wildcard scene.zlib))
EXTRA = -DVG_METAL metal.m
FRAMEWORKS += -framework Metal -lz
SCENE_FILES = metal.m metal.h stage.metal scene.zlib
endif

.PHONY: check play
check: replay
	./replay

game.o: game.c game.h
	$(CC) $(BASE) $(CFLAGS) -c game.c -o $@

board.o: board.c board.h game.h
	$(CC) $(BASE) $(CFLAGS) -c board.c -o $@

replay: game.o board.o replay.c board.h
	$(CC) $(BASE) $(CFLAGS) replay.c game.o board.o -lm -o $@

game: game.o board.o drawing.m drawing.h audio.h audio.m player.m board.h $(SCENE_FILES)
	$(CC) $(BASE) $(CFLAGS) -fobjc-arc $(EXTRA) drawing.m audio.m player.m game.o board.o $(FRAMEWORKS) -o $@

play: game
	./game
