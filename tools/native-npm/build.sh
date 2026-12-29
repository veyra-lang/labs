#!/bin/sh
# Usage: sh tools/native-npm/build.sh /path/to/veyra-git /path/to/new-build /path/to/zig
# Build the committed tree at HEAD. The checkout can stay read-only.
# Uses local tools without downloading dependencies or changing the checkout.
set -eu
umask 022
export LC_ALL=C
if [ "$#" != 3 ]; then
    echo "Usage: sh tools/native-npm/build.sh REPOSITORY NEW_BUILD_DIRECTORY ZIG_EXECUTABLE" >&2
    exit 2
fi
root=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
repo=$(CDPATH= cd -- "$1" && pwd)
zig=$(CDPATH= cd -- "$(dirname "$3")" && pwd)/$(basename "$3")
commit=$(git -C "$repo" rev-parse HEAD)
test "$(git -C "$repo" rev-parse "$commit^{commit}")" = "$commit"
if test "$(uname -s)" != Darwin; then
    echo "The six-target build needs macOS with the Apple toolchain." >&2
    exit 2
fi
test -x "$zig"
zigroot=$(dirname "$zig")
for required in LICENSE lib/libc/musl/COPYRIGHT lib/libc/mingw/COPYING; do
    if ! test -r "$zigroot/$required"; then
        echo "Use a complete Zig toolchain. Missing $required." >&2
        exit 2
    fi
done
python3 "$root/../language.py" --from "$repo"
node "$root/kit.mjs" --check
printf 'Zig '
"$zig" version
cc --version | head -n 1
printf 'Mac SDK '
xcrun --show-sdk-version

mkdir "$2"
work=$(CDPATH= cd -- "$2" && pwd)
mkdir "$work/source" "$work/out"
export ZIG_GLOBAL_CACHE_DIR="$work/global-cache"
export ZIG_LOCAL_CACHE_DIR="$work/local-cache"
git -C "$repo" archive -o "$work/source.tar" --format=tar "$commit"
tar -xf "$work/source.tar" -C "$work/source"
cd "$work/source"
make -j 3 verify CC=cc CFLAGS=-O2
version=$(build/veyra --version)
mkdir "$work/out/notices"
cp LICENSE compiler/UNICODE-LICENSE.txt "$work/out/notices/"
cp "$zigroot/LICENSE" "$work/out/notices/ZIG-LICENSE.txt"
cp "$zigroot/lib/libc/musl/COPYRIGHT" "$work/out/notices/MUSL-COPYRIGHT.txt"
cp "$zigroot/lib/libc/mingw/COPYING" "$work/out/notices/MINGW-COPYING.txt"
build_targets() {
    arch=$1
    platform=$2
    apple=$3
    base="$work/out"
    mkdir "$base/darwin-$platform" "$base/linux-$platform" "$base/win32-$platform"
    cc -arch "$apple" -mmacosx-version-min=11.0 -O2 -std=c11 -ffp-contract=off -fno-math-errno \
        compiler/driver.c build/veyra.c -lm -Wl,-adhoc_codesign -o "$base/darwin-$platform/veyra"
    codesign --verify --strict "$base/darwin-$platform/veyra"
    codesign -dv "$base/darwin-$platform/veyra" 2>&1 | grep -q '^Signature=adhoc$'
    "$zig" cc -target "$arch-linux-musl" -static -s -O2 -std=c11 -ffp-contract=off -fno-math-errno \
        compiler/driver.c build/veyra.c -lm -o "$base/linux-$platform/veyra"
    "$zig" cc -target "$arch-windows-gnu" -static -s -std=c11 -O2 -ffp-contract=off -fno-math-errno \
        -Wall -Wextra -Werror -c compiler/win32.c -o "$work/$arch.o"
    "$zig" cc -target "$arch-windows-gnu" -static -s -std=c11 -O2 -ffp-contract=off -fno-math-errno \
        -municode "$work/$arch.o" build/veyra.c -lm -o "$base/win32-$platform/veyra.exe"
}
build_targets aarch64 arm64 arm64 &
pid=$!
status=0
build_targets x86_64 x64 x86_64 &
pid2=$!
wait "$pid" || status=1
wait "$pid2" || status=1
test "$status" = 0
cd "$work/out"
shasum -a 256 darwin-*/veyra linux-*/veyra win32-*/veyra.exe > SHA256SUMS
cat SHA256SUMS
node "$root/kit.mjs" "$work/out" "$work/source" "$commit" "$version"
