# Bootstrap with make, a C11 toolchain and the system math library.
BUILD ?= build
CFLAGS ?= -O2
VEYCFLAGS = $(CFLAGS) -std=c11 -ffp-contract=off -fno-math-errno
ENGINE = compiler/engine/order $(wildcard compiler/engine/*.vey src/standard/*.vey compiler/runtime/*.h)
BOOT = compiler/boot
HOST = compiler/driver.c compiler/object-cache.h $(wildcard compiler/host/*.h)
.DELETE_ON_ERROR:
.PHONY: all verify

all: $(BUILD)/veyra $(BUILD)/veyra.wasm

$(BUILD):
	mkdir -p "$@"

$(BUILD)/prepare: $(BOOT)/prepare.c | $(BUILD)
	$(CC) $(VEYCFLAGS) $< -o "$@"

$(BUILD)/compiler.vey: $(BUILD)/prepare $(ENGINE)
	$(BUILD)/prepare > "$@"

$(BUILD)/seed: $(BOOT)/stage.c $(BOOT)/seed.c | $(BUILD)
	$(CC) $(VEYCFLAGS) $^ -lm -o "$@"

$(BUILD)/stage1.c: $(BUILD)/seed $(BUILD)/compiler.vey
	$(BUILD)/seed c < $(BUILD)/compiler.vey > "$@"

$(BUILD)/stage1: $(BOOT)/stage.c $(BUILD)/stage1.c
	$(CC) $(VEYCFLAGS) $^ -lm -o "$@"

$(BUILD)/veyra.c: $(BUILD)/stage1 $(BUILD)/compiler.vey
	$(BUILD)/stage1 c < $(BUILD)/compiler.vey > "$@"

$(BUILD)/veyra.wasm: $(BUILD)/stage1 $(BUILD)/compiler.vey
	$(BUILD)/stage1 wasm < $(BUILD)/compiler.vey > "$@"

$(BUILD)/veyra: $(BUILD)/veyra.c $(HOST)
	$(CC) $(VEYCFLAGS) compiler/driver.c $(BUILD)/veyra.c -lm -o "$@"

verify: all
	$(BUILD)/veyra build $(BUILD)/compiler.vey --module-c -o $(BUILD)/rebuilt.c
	$(BUILD)/veyra build $(BUILD)/compiler.vey --strip -o $(BUILD)/rebuilt.wasm
	cmp $(BUILD)/veyra.c $(BUILD)/rebuilt.c
	cmp $(BUILD)/veyra.wasm $(BUILD)/rebuilt.wasm
