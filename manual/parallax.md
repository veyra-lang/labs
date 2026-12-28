# Depth Studio

[Open Depth Studio](https://veyra-lang.github.io/veyra/d/parallax/) and drag the image sideways. The trees, observatory and ridge move by different amounts. **Original** restores the head-on view for comparison. **Play motion** animates a small camera move. Stop it to render a still.

## Try three starting points

- **Observatory** uses the project’s existing [summit image](https://github.com/veyra-lang/labs/blob/main/gallery/stack/summit.png) with a hand-authored depth study. The silhouette is approximate. Fine branches and roof edges can separate imperfectly.
- **Still life** intersects camera rays with three spheres and a floor. This supplies known surface depths for a test image. Reprojection only retains the surface visible in the original view.
- **Photo** opens a local PNG, JPEG or WebP of up to 20 MiB and 36 megapixels. The supported width-to-height ratio is 0.3–3.5. The longer edge is reduced to at most 2,048 pixels. The page processes the file in this tab without sending it to a service.

A single photograph cannot establish true metric depth. **Landscape estimate** favours a distant sky and a nearer ground plane. **Centred subject** considers the image centre and the difference from border colours. Eight colour-aware smoothing passes refine those initial estimates. **Flat surface** gives a neutral starting plane. Neither heuristic recognizes objects reliably. Compare them before editing.

## Correct a map

1. Choose **Brush**. The camera returns to the original viewpoint. Brighter cells are nearer.
2. Use **Nearer** on a foreground object or **Farther** on a distant part of the picture. **Respect colour edges** reduces the effect across a colour change.
3. Choose **Soften** to smooth an abrupt change, or **Restore** to recover the starting estimate locally. Undo and redo retain up to sixteen strokes. Selecting another starting method or importing a map begins a new history.
4. Choose **Preview** and move the camera. **Mesh** shows a grid at eight-cell intervals. **Uncertainty** marks assigned depths in cyan, uncertain estimates in amber and the unseen backing surface in pink. The colours indicate the source of the estimate.
5. Turn off **Estimate missing surfaces** to see empty regions. Move modestly. The borders of the original photo still limit what can be shown.

## From pixels to geometry

The [Veyra module](https://github.com/veyra-lang/labs/blob/main/gallery/parallax/sim.vey) samples a 256 × 144 depth map. Each cell emits four 3D corners and two triangles. Neighbouring surface points average nearby depths within a threshold. At a large depth jump, the front and back edges are separate. A single stretched triangle would otherwise pull the foreground colour across the gap.

At relief 1, normalized nearness d corresponds to an arbitrary camera distance of `1 / (0.11 + 0.72 × d)`. The original projection maps each texture coordinate onto the ray from a pinhole camera at the origin. A new camera produces a perspective matrix. [WebGL 2 depth testing](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/depthFunc) keeps the closest visible fragment. Without WebGL, the Wasm renderer projects the same triangles, interpolates texture coordinates over the perspective divisor and tests inverse depth in software. It uses a smaller texture and reduces the resolution while moving.

A second plane borrows colour from nearby farther cells. It approximates gaps that open when the camera moves. This simple fill cannot recover the actual hidden scene. The distinction between observed and inferred surfaces is central to [layered 3D photography](https://shihmengli.github.io/3D-Photo-Inpainting/). This demo uses a local geometric heuristic without a trained inpainting model.

## Save and verify

- **PNG** saves the current rendered view.
- **Depth PNG** saves a separate 8-bit grayscale map. **Load depth** reads a map for the current image. A round trip quantizes the map to 256 possible values.
- **PLY** saves 147,456 vertices and 73,728 triangles in [binary little-endian PLY](https://www.paulbourke.org/dataformats/ply/). The file includes colour and an uncertainty byte at each vertex. It omits the inferred backing plane. Independent corners preserve gaps. The mesh is an open surface in arbitrary units and cannot serve as a watertight printable solid.

```sh
node tools/gallery.mjs parallax
node --test tests/parallax.test.mjs
node tools/parallax-test.mjs
node tools/parallax-test.mjs --webkit
node tools/parallax-test.mjs --cpu
```

The numerical tests verify every original-view colour in the procedural image, the position of overlapping surfaces, the depth buffer, undo, map quantization and each exported vertex and face. Browser checks use only project imagery and generated files. The portable benchmark constructs the still life, moves the camera and counts newly visible backing-plane pixels in a 320 × 180 frame. This measures a known projection task and makes no claim about the accuracy of automatic depth estimates.
