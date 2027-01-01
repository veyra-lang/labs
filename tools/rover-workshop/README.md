# Rover Rally workshop

The workshop has six camera positions with separate portrait and landscape
renders. Blender Cycles renders the room, glass frames, lighting and parts
once at build time. The runtime adds the selected player's live rover and
a small number of cached views of their other vehicles.

The wall art shows the original Courier No. 07 in ten different scenes.
The selection buttons use separate transparent views of all nine models.
Both sets use the actual meshes, livery renderer and game typefaces. The
room uses the system Impact typeface if available.

## Rebuild

Use the unmodified `site/rover` checkout in the [pack instructions](../../web/rover-pack/README.md)
and the same browser dependencies as the mobile tests. Run from the Labs root.
The released images were generated on macOS using Chromium with Metal,
Blender 4.5.3, Python 3.11 and the included Node tooling.

```sh
python3.11 -m venv .tmp/bay
.tmp/bay/bin/pip install bpy==4.5.3
node tools/rover-workshop/kit.mjs > .tmp/bay/parts.json
node tools/rover-workshop/posters.mjs --from=site --out=.tmp/bay/prints
node tools/rover-workshop/posters.mjs --from=site --thumbs --out=web/rover-pack/files
.tmp/bay/bin/python tools/rover-workshop/bay.py .tmp/bay/parts.json .tmp/bay/proof 35 6 home
for zone in home wheels engine body turbo paint
do
  .tmp/bay/bin/python tools/rover-workshop/bay.py .tmp/bay/parts.json web/rover-pack/bay 100 26 "$zone"
done
```

Keep `prints/` beside `parts.json`. The two numbers are the output percentage
and samples per pixel. Append `wide` or `mobile` for one camera. The pack
builder installs all twelve backgrounds and replaces both original pit
images even in an existing checkout.
