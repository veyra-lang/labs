// The strokes come from drawLine in last-light.vey. Only their colours,
// print scale, layout and labels belong to this Canvas adapter.
export function postcard(canvas, view, above, game, labels) {
  const g = canvas.getContext('2d')
  const { state: s, data } = game
  view.postcard(g, above)
  g.save()
  const paper = '#fff9e9',
    ink = '#192e4a',
    hot = '#be3720'
  g.fillStyle = paper
  g.strokeStyle = paper
  g.lineWidth = 44
  g.strokeRect(0, 0, 1440, 960)
  g.fillRect(22, 22, 510, 916)
  g.fillStyle = ink
  g.font = '800 24px Manrope'
  g.fillText('V E Y R A    /    0' + (s.course + 1), 67, 99)
  g.font = '400 65px "Russo One"'
  const words = labels.title.split(' ')
  for (let i = 0; i < words.length; i++) g.fillText(words[i], 65, 192 + i * 67, 425)
  g.strokeStyle = '#d2cabc'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(67, 314)
  g.lineTo(467, 314)
  g.moveTo(67, 664)
  g.lineTo(467, 664)
  g.stroke()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  for (let i = 0; i < s.arches; i++) {
    const drawn = s.design & (1 << i)
    g.setLineDash(drawn ? [] : [7, 13])
    g.strokeStyle = drawn ? (game.api.lane(Math.floor(i / 4)) === 2 ? '#056b96' : hot) : '#b5b4ab'
    g.lineWidth = drawn ? 11 : 5
    g.beginPath()
    for (let j = 0; j <= 12; j++) {
      const k = 13 * i + j
      g.lineTo(54 + data['ink.u'][k] * 4.28, 348 + data['ink.v'][k] * 4.36)
    }
    g.stroke()
  }
  g.fillStyle = ink
  g.font = '400 47px "Russo One"'
  g.fillText(labels.name, 67, 741, 415)
  g.font = '800 27px Manrope'
  g.fillText(labels.score, 67, 804, 425)
  g.font = '800 25px Manrope'
  g.fillStyle = hot
  g.fillText(labels.role, 67, 886, 425)
  g.restore()
}
