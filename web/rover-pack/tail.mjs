// The back wall of the usual rover, as on the real ones: a big cover with round
// corners that reaches over the edge of the lid, a dark window with two cameras,
// and the brake light as a red frame around that window.
//
// n is the mesh builder of the game: y out of the wall, z down along it.
export const PANEL = { y: 0.434, w: 0.352, h: 0.318, r: 0.05, z: 0.3892, thick: 0.0074 }
// hw, r: the light is a line of this half length with this radius around it.
export const LIGHT = { y: 0.522, hw: 0.1, r: 0.034 }
export const SILL = { y: 0.2215, h: 0.078, w: 0.332 }

const ring = (n, y, w, h, thick, colour, bevel) => n.box(0, y, 0, w, thick, h, h / 2, colour, bevel)

/** `ink`: what the paint is laid on with. `of`: colours and small parts of the game. */
export function tail(n, ink, of) {
  const { paper, black, matt, dark, unlit, lit, lens } = of
  const quarter = Math.PI / 2
  // The dark sill under the wall, with two eyes for the ground.
  n.at(0, SILL.y, 0.384, quarter, 0, 0, () => {
    n.box(0, 0, 0, SILL.w, 0.018, SILL.h, 0.03, dark, 0.007)
    for (const e of [-1, 1]) lens(n, e * 0.128, 0.0085, 0.002, 0.0165)
  })
  n.at(0, PANEL.y, PANEL.z, quarter, 0, 0, () => {
    const { w, h, r, thick } = PANEL
    // The gap around the cover.
    n.box(0, 0.0004, 0, w + 0.0075, 0.0032, h + 0.0075, r + 0.0036, black, 0.0006)
    n.ink = ink
    n.region = 1
    n.box(0, thick / 2 + 0.0006, 0, w, thick, h, r, paper, 0.0034)
    n.ink = null
    n.region = 0
  })
  n.at(0, LIGHT.y, PANEL.z + PANEL.thick + 0.0006, quarter, 0, 0, () => {
    const { hw, r } = LIGHT
    ring(n, 0, 2 * (hw + r), 2 * r, 0.0026, unlit, 0.0012)
    ring(n, 0.0013, 2 * (hw + r) - 0.005, 2 * r - 0.005, 0.0022, lit, 0.001)
    ring(n, 0.0021, 2 * (hw + r) - 0.022, 2 * r - 0.022, 0.0026, matt, 0.0011)
    for (const e of [-1, 1]) lens(n, e * 0.062, 0.0032, 0, 0.0105)
    if (n.detail) lens(n, 0, 0.0032, 0, 0.006)
  })
}
