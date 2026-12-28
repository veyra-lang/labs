// Only the selected project's copy enters its page. A rebuilt project has no
// published measurement and must not reuse numbers from the release machine.
import { describeTrial, timeLabel } from './measure.mjs'
import { gameCases } from './games-ru.mjs'
import { toolCases } from './tools-ru.mjs'

function display(n, max = 8) {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: max })
}
// Use an extra digit only when rounding hides the difference the caption
// describes. Leave the published measurements and their decisions intact.
function pair(p, ru) {
  const values = [p.optimized, p.scalar]
  let labels
  for (let digits = 2; digits <= 8; digits++) {
    labels = values.map(us => {
      const ms = us >= 1000,
        ns = us < 1
      const value = ms ? us / 1000 : ns ? us * 1000 : us
      const n = ns ? digits - 1 : digits
      const unit = ru ? (ms ? ' мс' : ns ? ' нс' : ' мкс') : ms ? ' ms' : ns ? ' ns' : ' µs'
      return (ru ? display(value, n) : value.toFixed(n)) + unit
    })
    if (labels[0] !== labels[1] || values[0] === values[1]) break
  }
  return labels
}
export function englishStudy(proof) {
  const panel = proof?.panel
  if (
    !panel?.[3] ||
    !validTrial(proof) ||
    proof.optimized === proof.scalar ||
    timeLabel(proof.optimized) !== timeLabel(proof.scalar)
  )
    return panel
  const label = timeLabel(proof.optimized)
  const [optimized, scalar] = pair(proof, false)
  const tokens = panel[3][1].split(label)
  if (tokens.length !== 3) return panel
  const result = panel.slice()
  result[3] = [panel[3][0], tokens[0] + optimized + tokens[1] + scalar + tokens[2]]
  return result
}
function measurement(id, p) {
  // Use exactly the paired decision the English report makes. Decimal and
  // unit formatting is local to this presentation, never part of measurement.
  const { close, sameDirection } = describeTrial(id, p)
  const less = p.optimized < p.scalar
  const gap = Math.abs(100 * (p.optimized / p.scalar - 1))
  const percent = gap < 0.05 ? 'менее 0,05 %' : display(gap, gap < 10 ? 1 : 0) + ' %'
  const heading = close
    ? 'Явной разницы в скорости нет'
    : less
      ? 'Оптимизация сократила время'
      : 'Оптимизация увеличила время'
  const [optimized, scalar] = pair(p, true)
  const reading = close
    ? 'Разница составляет ' + percent + '. Этот замер не показывает устойчивого выигрыша.'
    : (less ? 'Время уменьшилось на ' : 'Время выросло на ') +
      percent +
      '. Версия с оптимизацией оказалась ' +
      (less ? 'быстрее' : 'медленнее') +
      ' в ' +
      sameDirection +
      ' сериях из ' +
      p.samples.length +
      '.'
  return [
    heading,
    'С оптимизацией типичное время расчёта составило ' +
      optimized +
      ', без неё — ' +
      scalar +
      '. ' +
      reading +
      ' Измеряли только расчёт, без отрисовки.',
  ]
}
function validTrial(p) {
  return (
    p &&
    Number.isFinite(p.value) &&
    [p.optimized, p.scalar].every(v => Number.isFinite(v) && v > 0) &&
    Array.isArray(p.samples) &&
    p.samples.length > 0 &&
    p.samples.every(Number.isFinite) &&
    Array.isArray(p.scalarSamples) &&
    p.scalarSamples.length === p.samples.length &&
    p.scalarSamples.every(Number.isFinite)
  )
}

export function withStudyRu(meta, proof) {
  const copy = gameCases[meta.id] ?? toolCases[meta.id]
  if (!copy) return meta
  const panel = [
    ['Что делает Veyra', copy.design],
    ['Попробуй сам', copy.experiment],
  ]
  if (validTrial(proof) && copy.trial) {
    const value = Number.isInteger(proof.value) ? proof.value : Number(proof.value.toPrecision(5))
    panel.push(
      [copy.trial[0], copy.trial[1].replaceAll('{n}', display(value))],
      measurement(meta.id, proof),
    )
  }
  panel.push(['Почему так устроено', copy.alternative], ['Ограничения', copy.limit])
  return { ...meta, genreRu: copy.category, panelRu: panel }
}
