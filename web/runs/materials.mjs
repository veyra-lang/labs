// IDs belong to one world's palette. A colour is a preview convention,
// never the meaning of the ordinal in somebody else's program.
const shades = {
  stone: ['#9ea9b1', '#697383', '#414758'],
  slate: ['#647383', '#424b62', '#2f364b'],
  basalt: ['#667485', '#424559', '#292f41'],
  sand: ['#ffe2a6', '#dbaf79', '#9d755a'],
  clay: ['#e3bf91', '#ae7657', '#794a41'],
  grass: ['#b2d470', '#739755', '#406746'],
  wood: ['#dcaa67', '#97613d', '#573b39'],
  copper: ['#ffb661', '#c46b3a', '#753c32'],
  moss: ['#80ad69', '#4c7756', '#274e3e'],
  snow: ['#fffff8', '#d6e5f1', '#90afc5'],
  water: ['#66cfdc', '#328daa', '#305a7f'],
  light: ['#fff0ae', '#ffb43b', '#db5132'],
}
const category = new Map([
  ['rock', 'stone'],
  ['limestone', 'stone'],
  ['granite', 'stone'],
  ['ore', 'basalt'],
  ['soil', 'clay'],
  ['dirt', 'clay'],
  ['earth', 'clay'],
  ['turf', 'grass'],
  ['meadow', 'grass'],
  ['timber', 'wood'],
  ['trunk', 'wood'],
  ['leaves', 'moss'],
  ['glow', 'light'],
  ['lamp', 'light'],
])
export const nameOf = (data, mat) => data.materials[mat]?.toLowerCase() || ''
export function material(name) {
  const role = category.get(name) || name
  if (Object.hasOwn(shades, role)) return shades[role]
  if (!name) return shades.stone
  let hash = 0
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  return [72, 52, 36].map(light => `hsl(${hash % 360} 32% ${light}%)`)
}

function path(ctx, corners, paint) {
  ctx.fillStyle = paint
  ctx.beginPath()
  for (const [x, y] of corners) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fill()
}

export function grain(ctx, corners, block, side, ore) {
  const [[x, y], [a, b], , [c, d]] = corners
  ctx.save()
  ctx.transform(a - x, b - y, c - x, d - y, x, y)
  const seed = (block.x * 73 + block.y * 41 + block.z * 17 + side * 13) >>> 0
  ctx.fillStyle = 'rgba(12,21,34,.16)'
  ctx.fillRect(0, 0, 1, 0.038)
  ctx.fillRect(0, 0, 0.032, 1)
  ctx.fillStyle = 'rgba(255,255,255,.13)'
  ctx.fillRect(0.04, 0.94, 0.92, 0.035)
  for (let i = 0; i < 8; i++) {
    const u = (2 + ((seed + i * 7) % 13)) / 16
    const v = (2 + ((seed * 17 + i * i * 3) % 13)) / 16
    ctx.fillStyle =
      ore && i < 6 ? (i % 2 ? '#fd9453' : '#ffce87') : i % 2 ? '#06172e34' : '#daf7ff27'
    ctx.fillRect(u, v, i % 3 ? 0.074 : 0.11, ore ? 0.09 : 0.062)
  }
  ctx.restore()
}

// A torch occupies an addressable cell but its visible shape is narrower.
export function lantern(ctx, p, project, scale, normal = [0, 1, 0]) {
  const [dx, , dz] = normal
  const centre = [p.x + 0.5, p.y, p.z + 0.5]
  const foot = project(
    centre[0] - 0.48 * dx,
    centre[1] + (dx || dz ? 0.2 : 0),
    centre[2] - 0.48 * dz,
  )
  const top = project(centre[0], centre[1] + 0.65, centre[2])
  const [x, y] = top
  const s = Math.max(0.16, scale)
  const aura = ctx.createRadialGradient(x, y - 0.1 * s, 0.035 * s, x, y - 0.1 * s, s * 1.68)
  aura.addColorStop(0, '#ffb126a1')
  aura.addColorStop(0.4, '#ffa23145')
  aura.addColorStop(1, '#ff8b1000')
  ctx.globalCompositeOperation = 'screen'
  ctx.fillStyle = aura
  ctx.fillRect(x - 2 * s, y - 2 * s, s * 4, s * 4)
  ctx.globalCompositeOperation = 'source-over'
  const stick = (colour, width, shift = 0) => {
    ctx.strokeStyle = colour
    ctx.lineWidth = Math.max(0.6, width * s)
    ctx.beginPath()
    ctx.moveTo(foot[0] + s * shift, foot[1])
    ctx.lineTo(x + s * shift, y)
    ctx.stroke()
  }
  stick('#301e22', 0.205)
  stick('#945235', 0.145)
  stick('#f2ab53', 0.051, -0.049)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(s, s)
  ctx.fillStyle = '#422930'
  ctx.fillRect(-0.14, -0.045, 0.28, 0.16)
  ctx.fillStyle = '#d68032'
  ctx.fillRect(-0.115, 0.042, 0.23, 0.04)
  path(
    ctx,
    [
      [-0.119, 0],
      [-0.194, -0.17],
      [-0.132, -0.35],
      [-0.081, -0.28],
      [-0.02, -0.58],
      [0.122, -0.34],
      [0.17, -0.22],
      [0.128, -0.06],
      [0.06, 0],
    ],
    '#fd7525',
  )
  path(
    ctx,
    [
      [-0.081, 0],
      [-0.132, -0.17],
      [-0.035, -0.34],
      [0.01, -0.45],
      [0.105, -0.2],
      [0.095, -0.08],
      [0.045, 0.008],
    ],
    '#ffe474',
  )
  path(
    ctx,
    [
      [0, 0.01],
      [-0.069, -0.12],
      [0.024, -0.26],
      [0.071, -0.105],
    ],
    '#fffde1',
  )
  ctx.fillStyle = '#ffcb63'
  ctx.fillRect(-0.157, -0.57, 0.05, 0.05)
  ctx.fillRect(0.13, -0.45, 0.05, 0.04)
  ctx.restore()
  return [
    [x - s * 0.22, y - s * 0.63],
    [x + s * 0.22, y - s * 0.63],
    [foot[0] + s * 0.2, foot[1]],
    [foot[0] - s * 0.2, foot[1]],
  ]
}
