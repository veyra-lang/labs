#!/bin/sh
set -eu
cd "$(dirname "$0")"
dir=../Plugins/VeyraGame/Source/VeyraGame/Private
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
for part in board game veyra_port; do
    "${CC:-cc}" -std=c11 -O2 -ffp-contract=off -fno-math-errno \
        -c "$dir/Generated/$part.c" -o "$out/$part.o"
done
"${CXX:-c++}" -std=c++17 -Wall -Wextra -Werror -I"$dir" Host.cpp \
    "$out/board.o" "$out/game.o" "$out/veyra_port.o" -lm -o "$out/test"
"$out/test"
