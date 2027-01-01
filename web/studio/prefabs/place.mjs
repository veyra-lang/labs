import { bases, envelope, worldVector } from '../../../packages/engine/transforms.mjs'
import { element as el, labels } from '../panels.mjs'
import { channelsIn, descendants } from '../../../packages/engine/prefabs/format.mjs'

const number = (id, value, min = -4096, max = 4096, step = 'any') => {
  const input = el('input')
  Object.assign(input, {
    id,
    type: 'number',
    step,
    min,
    max,
    value,
    required: true,
    inputMode: step === 'any' ? 'decimal' : 'numeric',
  })
  return input
}
function spacing(nodes, side) {
  const frames = bases(nodes, side)
  const x = new Map()
  let min = 0,
    max = 0
  for (const n of nodes) {
    const centre = (x.get(n.parent) ?? 0) + worldVector(frames.get(n.parent), n).x
    x.set(n.id, centre)
    if (n.kind === 'group') continue
    const { center, radii } = envelope(n, frames.get(n.id))
    min = Math.min(min, centre + center[0] - radii[0])
    max = Math.max(max, centre + center[0] + radii[0])
  }
  return Math.max(1, Math.ceil((max - min) * 4) / 4)
}
function choose(id, options, current) {
  const select = el('select')
  select.id = id
  for (const [key, name] of options) select.add(new Option(name, String(key)))
  if (current !== undefined) select.value = String(current)
  select.required = true
  return select
}
export function placementForm({ api, host, template, instance, bind, button, field, review }) {
  const { doc, tr } = api
  const level = doc.level
  const nodes = doc.objects
  const form = el('form', null, 'pf-place')
  const select = []
  const origin = nodes.find(n => n.id === instance?.root)
  const parent = origin?.parent ?? null
  if (!bind) {
    const step = spacing(template.nodes, level.mode === '2d')
    const start = origin ? { x: origin.x + step, y: origin.y, z: origin.z } : api.placement()
    const count = number('pfCount', 1, 1, 64, 1)
    const occupied = new Set(doc.linked.instances.map(i => i.root))
    for (const n of nodes) if (occupied.has(n.parent)) occupied.add(n.id)
    const locations = [
      ['scene', 'Scene root'],
      ...nodes
        .filter(n => n.kind !== 'player' && !occupied.has(n.id))
        .map(n => ['id-' + n.id, n.name + ' · ' + n.id]),
    ]
    const parentNode = choose('pfParent', locations, parent ? 'id-' + parent : 'scene')
    const setup = el('div', null, 'pf-set')
    setup.append(field('Copies', count), field('Under', parentNode))
    form.append(setup)
    const axes = level.mode === '2d' ? ['x', 'y'] : ['x', 'y', 'z']
    function coordinates(prefix, title, point) {
      const row = el('fieldset', null, 'pf-vector')
      row.append(el('legend', title))
      const fields = axes.map(axis => {
        const input = number(prefix + axis.toUpperCase(), Number((point[axis] ?? 0).toFixed(4)))
        row.append(field(axis.toUpperCase(), input))
        return [axis, input]
      })
      form.append(row)
      return () => Object.fromEntries(fields.map(([key, node]) => [key, node.valueAsNumber]))
    }
    const at = coordinates('pf', 'First copy · metres', start)
    const delta = coordinates('pfD', 'Offset per copy · metres', {
      x: step,
    })
    select.push(() => ({
      count: count.valueAsNumber,
      parent: parentNode.value === 'scene' ? null : parentNode.value.slice(3),
      at: at(),
      step: delta(),
    }))
  }
  const channelIds = channelsIn(template)
  if (channelIds.length) {
    const policy = choose(
      'pfPolicy',
      [
        ['private', 'Separate per copy'],
        ['shared', 'Shared'],
        ['custom', 'Choose channels'],
      ],
      bind ? 'custom' : 'private',
    )
    const assigned = new Map(instance?.channels)
    const wiring = el('div', null, 'pf-channels')
    const pairs = channelIds.map(id => {
      const select = choose(
        'pfChannel' + id,
        Array.from({ length: 16 }, (_, i) => [i, String(i)]),
        assigned.get(id) ?? id,
      )
      select.dataset.channel = String(id)
      wiring.append(field('Channel ' + id, select))
      return [id, select]
    })
    const hint = el('p', null, 'pf-copy')
    const change = () => {
      wiring.hidden = policy.value !== 'custom'
      hint.textContent =
        policy.value === 'private'
          ? 'A switch opens only its own copy’s gates.'
          : 'A switch opens every gate on the same channel, including gates outside this component.'
    }
    policy.onchange = change
    change()
    form.append(field('Switches and gates', policy), hint, wiring)
    select.push(() => ({
      channels: policy.value === 'custom' ? pairs.map(([k, v]) => [k, +v.value]) : policy.value,
    }))
  }
  if (template.ports.length) {
    const blocks = bind ? descendants(nodes, instance.root) : new Set()
    const assigned = new Map(bind ? instance.targets : [])
    const targets = template.ports.map(port => {
      const candidates = nodes.filter(n => n.kind === port.kind && !blocks.has(n.id))
      const select = choose(
        'pfTarget' + port.key,
        [['', 'Choose a target'], ...candidates.map(n => [n.id, n.name + ' · ' + n.id])],
        assigned.get(port.key),
      )
      select.dataset.target = port.key
      const caption = 'External target' + ' · ' + port.name + ' · ' + tr(labels[port.kind])
      form.append(field(caption, select))
      if (!candidates.length)
        form.append(el('p', 'Add a matching object outside the copy first.', 'pf-warning'))
      return [port.key, select]
    })
    select.push(() => ({ targets: targets.map(([k, v]) => [k, v.value]) }))
  }
  const inspect = button('pfReview', 'Preview', () => {}, 'primary')
  inspect.type = 'submit'
  form.append(inspect)
  form.onsubmit = event => {
    event.preventDefault()
    const command = bind
      ? { kind: 'bind', root: instance.root }
      : { kind: 'place', template: template.id }
    for (const read of select) Object.assign(command, read())
    review(command)
  }
  host.append(form)
}
