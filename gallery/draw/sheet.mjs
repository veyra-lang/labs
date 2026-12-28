export const WIDTH = 1200,
  HEIGHT = 820
export const palette = ['#ba4827', '#225cb8', '#7d426e', '#127964']
const safe = s =>
  s
    .toWellFormed()
    .replace(/[\u0000-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

export function polygon({ k, x, y, w, h }) {
  return k === 2
    ? [
        [x + w / 2, y],
        [x + w, y + h / 2],
        [x + w / 2, y + h],
        [x, y + h / 2],
      ]
    : [
        [x + w / 2, y],
        [x + w, y + h],
        [x, y + h],
      ]
}
export function labelStyle({ k, x, y, w, h, label }) {
  const maxWidth = w * (k === 2 ? 0.55 : k === 3 ? 0.48 : 0.76)
  const size = Math.max(
    2,
    Math.min(30, h * 0.23, maxWidth / (Math.max(1, Array.from(label).length) * 0.69)),
  )
  return { x: x + w / 2, y: y + h * (k === 3 ? 0.68 : 0.5), size, maxWidth }
}
export const routeColour = (info, original) => {
  if (!info) return original
  return info.chosen
    ? '#06715b'
    : info.hops < 0
      ? '#697482'
      : info.cycle || info.finishes === false
        ? '#ad4916'
        : original
}
export function routeBadge({ k, x, y, w, h }) {
  const u = [0.15, 0, 0.25, 0.375][k],
    v = [0.15, 0, 0.25, 0.25][k]
  return [x + Math.round(w * u), y + Math.round(h * v)]
}
export function svg(items, links, report) {
  const pointList = pts => pts.map(p => p.join(',')).join(' ')
  const shapes = items.map((item, i) => {
    const { x, y, w, h, k, label } = item
    const info = report?.nodes[i]
    const colour = routeColour(info, palette[k])
    const opt = `id="shape${i}" fill="${colour}" fill-opacity="${info?.chosen ? '.18' : '.09'}" stroke="${colour}" stroke-width="${info?.chosen ? 7 : 4}"`
    const node =
      k === 0
        ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${opt}/>`
        : k === 1
          ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${opt}/>`
          : `<polygon points="${pointList(polygon(item))}" ${opt}/>`
    if (!label) return node
    const style = labelStyle(item)
    return (
      node +
      `<text x="${style.x}" y="${style.y}" font-family="sans-serif" font-weight="bold" font-size="${style.size}" text-anchor="middle" dominant-baseline="middle" fill="#1b2c4a">${safe(label)}</text>`
    )
  })
  const paths = links.map(({ src, dst, path }, i) => {
    const info = report?.edges[i]
    const dash = info?.cycle ? ' stroke-dasharray="14 8"' : ''
    return `<polyline data-from="shape${src}" data-to="shape${dst}" points="${pointList(path)}" fill="none" stroke="${routeColour(info, '#1b2c4a')}" stroke-width="${info?.chosen ? 8 : 4}"${dash} marker-end="url(#arrow)"/>`
  })
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`,
    '<title>Veyra diagram</title>',
    '<defs><marker id="arrow" markerWidth="12" markerHeight="12" refX="12" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L12 6L0 12Z" fill="#1b2c4a"/></marker></defs>',
    ...paths,
    ...shapes,
    ...(report?.path ?? []).map((id, step) => {
      const [x, y] = routeBadge(items[id])
      return `<circle cx="${x}" cy="${y}" r="22" fill="#06715b" stroke="#fffef7" stroke-width="4"/><text x="${x}" y="${y}" font-family="sans-serif" font-weight="bold" font-size="24" text-anchor="middle" dominant-baseline="middle" fill="#fff">${step + 1}</text>`
    }),
    '</svg>',
    '',
  ].join('\n')
}
