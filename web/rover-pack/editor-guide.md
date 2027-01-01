# Community Maps

Choose **New**, **Top rated** or **Most played**. Search for a creator or
a map in **Filters**, or narrow the field by world record pace, location,
weather and whether you have finished a lap. Each card shows the route and
its start line over a picture of the setting. Select the map for details or
press **Play** to drive a timed lap immediately.

- Your first start has no ghost. Later starts chase the nearest faster
  verified lap. Lead the board and you’ll see your own best. The buttons on
  the map let you change that target or turn it off.
- Save a map with the star. **Favorites** holds up to 100 maps. You can
  like a map by another creator after the server verifies your first finish.
  Top rated uses the share of finishers who liked a map and accounts for
  sample size. Replaying a favorite does not dilute its rating.
- **Challenges** shows when a mutual friend passes you or a driver takes
  your overall record. The game keeps the latest challenge on each map,
  up to 24 challenges from the last 30 days, entirely in the game.
- **Share** copies a link to the public map. Choose **Challenge friends**
  to include your public driver tag. The game looks up your verified best
  when a friend opens the link.

## Circuit Studio

Open **Community Maps → Create** to start with a ready-to-drive example.
The name at the top is editable. Tap **Save** to keep the example as it is.
Changes to a valid circuit save automatically. **Undo** and **Redo** work during
the editing session. A change to the road has its own best time. Undoing the
change restores the old road and its time.

## Lay out the course

- **Line → Draw → New lap** accepts a continuous stroke or a sequence of taps.
  Add more strokes if you need to lift a finger. Check the yellow preview, try
  the three smoothing levels and choose **Close loop**. The last gap closes
  automatically. The draft stays separate until you apply it.
- **Redraw part** changes the shorter arc between the two ends of a stroke.
  Start and end on the existing road. Nearby objects keep their positions.
- In **Points**, drag a white dot to move it. Drag the road between dots to add
  one. Select a dot to adjust its height, soften the corner or delete it.
  The small + beside the point number inserts a neighbour halfway to the next dot.
- Drag the flag to move the starting line. The flag button finds a clear stretch.
  Select a bridge to swap its upper and lower roads. The curved arrow reverses
  the direction of the whole course.
- Pinch, use the wheel or tap + and − to zoom. Zooming in on a selected point
  or object centres it. Drag empty ground to pan. The four-corner icon fits the lap.

## Shape the road and place objects

**Road → Width** sets the full width from 4 to 10 metres in steps of 0.2 m.
Tap **Whole lap** to apply your choice everywhere. Tap a stretch to paint
10 metres or drag along the road to paint a longer section. The slider updates
that selection. The yellow dimension labels show the resulting width at the
sampled points. Edges merge gradually and pull inward on tight bends, following
the same surface used for driving and bot steering. **Surface** works the same
way with nine materials. **Height** lets you edit hills directly in profile.

Open **Objects → All** to search the 55 entries. Choose a breakable object,
then tap the road to place it. Drag along the road to place a row. You can
also drag a tile directly out of its tray. Select an object to move it, rotate
it by 5° steps, change its size from 60% to 160%, move it to the opposite side
or duplicate it. Turbo pads move independently. Ramps, bridges and moving
hazards follow the road direction. Tap one to inspect its settings or drag
its end handle to change its length.

**Drive** starts a test run. The small rover on the map marks the start of
a practice session. Drag it to a place you want to test. Use the flag beside
Drive to run a timed lap from the actual start. **Edit** or Tab takes you
back to your work. The bot checks your route in the background. Choose **Share** to publish. You can include a description of up to
150 characters. A server-side test rover must complete the course. Its test
does not set a record or count as a play. You may include your own verified
lap when you publish or set a time later.

## Published circuits

**My Maps → Published** lists the projects published by the active
online driver, including those from another device. **Open a copy** creates
a new editable project and leaves the published version and its times
untouched. The new copy credits its source. Editing an already published
map creates a separate draft. Only other drivers can like or report your map.

In **Lap times**, tap a driver to open the matching profile or tap the
adjacent play button to watch the verified lap. Scroll the rows for more
drivers. **Medals** switches to the target times.

Changing the scenery or hour preserves the same lap record. Weather
can change the grip. A previous time in other conditions is identified
in **Place**. Change back to those conditions to race against it again.

## Import a route you own

Open **Line → Import** or **My Maps → Import route**. Choose a file, drop it
on the panel or paste the data. Use routes you created or have permission to
use. Imports read coordinates locally. The file, GPS origin and source metadata
are discarded. A linked account can sync the resulting Rover circuit. Its
outline can still be recognizable when shared.

| Source | Data used |
| --- | --- |
| [BeamNG DecalRoad](https://documentation.beamng.com/modding/levels/level_classes/decalorad/) and [MeshRoad](https://documentation.beamng.com/modding/levels/level_classes/meshroad/) | The x, y, elevation and width fields of road nodes in JSON or one object per line in `items.level.json` |
| [Tiled JSON](https://docs.mapeditor.org/en/stable/reference/json-map-format/) | A polyline or polygon in an object layer, including nested groups and rotation |
| [TORCS XML](https://torcs.sourceforge.net/api/track_manual.html) and compatible [Speed Dreams](https://sourceforge.net/p/speed-dreams/wiki/UpdatesToTrackFormat/) files | Main Track / Track Segments. Straight lengths, left and right arcs, radii, slopes, centre heights and widths |
| [GPX](https://www.topografix.com/gpx/1/1/) | Each track segment or route, with optional elevation |
| [GeoJSON](https://www.rfc-editor.org/rfc/rfc7946) | LineString, MultiLineString and outer Polygon rings. Geographic formats use a local approximation suited to short routes |
| CSV | `x,z,height,width` or `longitude,latitude,elevation`. Height and width are optional. Use decimal points. A semicolon or tab can also separate columns |
| Rover Rally | A local `.rally` download, circuit code or circuit link. This restores editable geometry, weather and objects. Times must be earned in-game |

Try pasting this original CSV route.

```csv
x,z,height,width
0,0,0,4
70,0,1,6
70,40,2,8
0,40,1,6
```

Choose the correct path in a file with multiple roads. Review the direction,
turn the map, adjust target length and smoothing, and choose whether to keep the
elevation and road widths where available. Long roads scale to the island.
The converter closes open paths, simplifies the centreline to at most 48
control points and fits hills into the 6 m height range. Some narrow layouts
need more space or fewer crossings. **Add circuit** keeps a separate copy.
No external references, tiles, meshes, textures or scripts are loaded.
The file limit is 2 MiB with at most 40,000 source points and 256 paths.

Use **Save current lap → Rover file** to keep the full circuit on your device.
**CSV** exports the centreline, base elevation and effective width for use in
other tools. Keep the Rover file if you need the exact surface, start, objects
and environment.

## Compatibility and checks

Classic circuits still produce version 1 links. A fractional half-width, a new
object or a rotated or resized one uses version 2. The race plan keeps its
existing format. Custom tracks stay within the original 70–520 m editor limits.

```sh
node --test tests/rover-editor*.test.mjs
node tools/rover-editor-test.mjs --from=site --shots=./editor-shots
node tools/rover-editor-test.mjs --from=site --webkit
node tools/rover-editor-test.mjs --from=site --desktop
```
