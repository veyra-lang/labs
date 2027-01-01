import { element as el, labels, effectNames } from '../panels.mjs'

const names = {
  name: 'Name',
  parent: 'Parent',
  color: 'Colour',
  width: 'Width',
  height: 'Height',
  depth: 'Depth',
  force: 'Launch speed',
  channel: 'Channel',
  motion: 'Motion',
  transform: 'Node transform',
  artwork: 'Artwork',
  added: 'Added',
  removed: 'Removed',
  actions: 'Event rules',
  x: 'X',
  y: 'Y',
  z: 'Z',
}
const actions = {
  award: 'Points',
  open: 'Open',
  launch: 'Launch',
  speed: 'Speed',
  gravity: 'Gravity',
  enable: 'Show',
  disable: 'Hide',
}
const motionModes = {
  once: 'Once',
  loop: 'Loop',
  pingpong: 'Out and back',
  pose: 'Hold pose',
}
export function bindingSummary(item, nodes, tr) {
  const box = el('p', null, 'pf-mono pf-bindings')
  for (const [from, to] of item.channels)
    box.append(el('span', 'Channel ' + from + (from === to ? '' : ' → ' + to)))
  for (const [, target] of item.targets) {
    const node = nodes.find(n => n.id === target)
    box.append(el('span', 'External target' + ' · ' + node.name + ' (' + target + ')'))
  }
  return box
}
function measure(field, v, tr) {
  if (v == null) return '—'
  if (field === 'motion')
    return v.track
      ? 'Keys ' + v.track.keys.length + ' · ' + tr(motionModes[v.track.mode])
      : v.axis === 'none'
        ? 'Still'
        : v.axis.toUpperCase() + ' · ' + v.travel + ' × ' + v.duration
  if (field === 'transform')
    return Object.entries(v)
      .map(([k, n]) => k.slice(-1) + ' ' + n + (k.startsWith('scale') ? '×' : '°'))
      .join(' · ')
  if (field === 'artwork') {
    if (!v.asset) return 'Built-in'
    const values = [v.asset]
    if (v.scale !== undefined) values.push('Size ' + v.scale + '×')
    for (const axis of ['X', 'Y', 'Z'])
      if (v['rotation' + axis] !== undefined) values.push(axis + ' ' + v['rotation' + axis] + '°')
    if (v.clip) {
      values.push('Clip ' + (v.clip.index + 1), tr(motionModes[v.clip.mode ?? 'loop']))
      if (v.clip.speed !== undefined) values.push('Speed ' + v.clip.speed + '×')
      if (v.clip.offset !== undefined) values.push(+v.clip.offset.toFixed(5) + ' s')
    }
    return values.join(' · ')
  }
  if (field === 'actions')
    return (
      v
        .map(rule =>
          [
            tr(effectNames[rule.when] ?? rule.when),
            tr(actions[rule.do]),
            rule.target ?? rule.value,
          ].join(' · '),
        )
        .join(', ') || '—'
    )
  if (field === 'added' || field === 'removed') return tr(labels[v] ?? v)
  return typeof v === 'number' ? String(+v.toFixed(5)) : String(v)
}

export function differences(host, title, changes, tr, open = false) {
  if (!changes.length) return
  const details = el('details', null, 'pf-diff')
  const summary = el('summary', title + ' · ' + changes.length)
  details.append(summary)
  const show = () => {
    if (!details.open || details.childElementCount > 1) return
    const list = el('ul')
    for (const change of changes) {
      const { name, id, field, before, after } = change
      const item = el('li')
      const label = el('div')
      label.append(el('strong', name), el('small', tr(names[field]) + ' · ' + id))
      const values = el('div', null, 'pf-change')
      for (const [i, v] of [before, after].entries()) {
        const word = el('span', measure(field, v, tr))
        if (field === 'color' && v) word.style.setProperty('--swatch', v)
        if (i) values.append(document.createTextNode(' → '))
        values.append(word)
      }
      item.append(label, values)
      list.append(item)
    }
    details.append(list)
  }
  details.ontoggle = show
  details.open = open
  show()
  host.append(details)
}

export function describePlan(host, report, tr) {
  const { copies, changed, kept, templateChanges } = report
  const texts = ['Copies affected ' + changed + ' / ' + copies.length, 'Local edits kept ' + kept]
  if (!copies.length) texts.splice(0, 2, 'Only the component definition will change.')
  const summary = el('p', null, 'pf-outcome')
  for (const copy of texts) summary.append(el('span', copy))
  summary.id = 'pfSummary'
  host.append(summary)
  if (report.changedOrder)
    host.append(
      el(
        'p',
        'The object list changes. Check any positions referred to by number in your custom rules.',
        'pf-warning',
      ),
    )
  differences(host, 'New defaults', templateChanges, tr, templateChanges.length <= 3)
  for (const copy of copies) {
    const card = el('section', null, 'pf-result')
    const title = el('h4', copy.name)
    title.append(el('small', copy.root))
    card.append(title)
    if (copy.channels.length || copy.targets.length) {
      card.append(bindingSummary(copy, report.level.nodes, tr))
    }
    if (!copy.changes.length && !copy.kept.length) card.append(el('p', 'No field changes'))
    differences(card, 'Changes', copy.changes, tr, copies.length === 1 && copy.changes.length < 5)
    differences(card, 'Local edits kept', copy.kept, tr)
    host.append(card)
  }
}
