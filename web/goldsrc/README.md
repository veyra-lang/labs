# From a warehouse to a playable arena

[de_assault](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=4&mode=7&play=1) is an adaptation of supplied level geometry with new pixel art and lighting. [Assault · Dusk](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=5&mode=7&play=1) is a second layout built from the street and warehouse views in a supplied recording. The unseen alleys, objectives and routes in Dusk were designed for this game.

The included de_assault level data has separate provenance. The supplier authorised distribution in the engine format. No claim is made to ownership or relicensing of the underlying third-party map. The original ZIP, BSP, texture libraries, promotional HTML and recording are absent from this repository. All tiles are drawn by [tiles.vey](tiles.vey).

## Change a level

Run from the root of Veyra Labs. The first command checks the artwork. The next two exercise level construction and compare the resulting game data to the committed copy.

```sh
node tools/arena-map/art.mjs --check
node src/cli.mjs test tools/arena-map/dusk.vey --with tools/arena-map/layout.vey --both --budget 80000000
node tools/arena-map/pack.mjs dusk --check
```

To save a change, omit `--check`. [layout.vey](../../tools/arena-map/layout.vey) represents each solid with an origin, dimensions and optional pitch. [dusk.vey](../../tools/arena-map/dusk.vey) builds a street, a delivery van, two stacks outside the gate, an upper walkway, a security desk and a ventilation duct. [dusk-light.vey](../../tools/arena-map/dusk-light.vey) computes light and contact samples during export. [dusk.json](dusk.json) describes the output.

## Imported geometry

A maintainer with the original source may run `node tools/arena-map/pack.mjs /path/to/de_assault.zip --check`. The converter reads the version 30 binary level and its entities. The [SDK definitions](https://github.com/ValveSoftware/halflife/blob/master/utils/common/bspfile.h) describe the section layout. [hull.vey](hull.vey) intersects vertical lines with the partition tree. At each split it clips the line at the plane and visits the two resulting intervals. [sun.vey](../../tools/arena-map/sun.vey) bakes directional light and short contact rays. The original texture axes determine which way the new materials face. Moving doors are parked open, the lift is at its lower landing and vent covers let players through. The truck is stationary. These are game-specific choices. This importer does not implement the original game engine.

The [geometry record](geometry.json) keeps the source digest and counts. Check the derivative without needing access to any original game files. Both builds have 30 spawn positions and six objectives. The renderer uses one indexed mesh, a repeating array of tile textures and one lighting sheet. In a room the host opens the collision stream only.

## VYAR version 1

The first 16 bytes are ASCII `VYAR` and three unsigned little-endian lengths. The sections are UTF-8 metadata, DEFLATE-compressed collision data and a separately compressed mesh. An arena in the browser is an immutable build input. This sample reads bundled assets only.

- The metadata gives the dimensions, grid scale, spawn positions, goals, ladders, navigation links and digest. An open column can have up to six air intervals.
- The collision stream stores one interval count per column and a contiguous stream of pairs of signed 16-bit heights. Height resolution is 1/640 of a metre.
- The render stream stores four counts, 32-bit vertex positions and texture projections, 16-bit references and fan descriptors, 8-bit material identifiers and a byte per light sample. Five bits are intensity, two encode occlusion and one marks direct sunlight.

The engine uses metres, positive Y up, negative Z forward and a 60 Hz simulation. Corrections to the air intervals and ladder endpoints must pass the same checks as a visual change.
