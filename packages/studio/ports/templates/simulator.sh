#!/bin/sh
# A local simulator build only. A distribution certificate is not needed.
set -eu
cd "$(dirname "$0")"
mkdir -p build
out=build/Game.app
mkdir "$out"
arch=$(uname -m)
xcrun --sdk iphonesimulator clang -target "$arch-apple-ios15.0-simulator" \
  -fobjc-arc -DVEYRA_TEST=1 -Wno-deprecated-declarations -O2 GameApp.m \
  -framework Foundation -framework CoreGraphics -framework UIKit -framework WebKit -o "$out/Game"
cp Info.plist game.html "$out/"
plutil -lint "$out/Info.plist"
codesign --force --sign - "$out"
codesign --verify --strict "$out"
echo "$out"
