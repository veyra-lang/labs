import * as jsx from '../../packages/react/dom.mjs'
import * as previous from 'previous:dom.mjs'
import * as react from 'react'
import { createRoot as reactRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { reservation, forecast, directEditor, totals } from './form.ts'

function componentEditor(api) {
  const { createElement: h, useState, useLayoutEffect } = api
  return (host, done) => {
    let chartRenders = 0
    function Fare() {
      const [seats, setSeats] = useState('4')
      const [meal, setMeal] = useState(false)
      useLayoutEffect(done, [seats, meal])
      return reservation(
        h,
        { seats, meal },
        {
          input: event => setSeats(event.currentTarget.value),
          meal: () => setMeal(value => !value),
        },
      )
    }
    function Chart() {
      const [week, choose] = useState(0)
      chartRenders++
      useLayoutEffect(done, [week])
      return forecast(h, week, () => choose(w => w + 1))
    }
    function App() {
      return h('article', null, h(Fare), h(Chart))
    }
    const root = api === react ? reactRoot(host) : api.createRoot(host)
    // Only the untimed mount requires an immediate, inspectable DOM.
    if (api === react) flushSync(() => root.render(h(App)))
    else root.render(h(App))
    return { renders: () => chartRenders, unmount: () => root.unmount() }
  }
}

const makers = {
  Veyra: componentEditor(jsx),
  React: componentEditor(react),
  TypeScript: directEditor,
  Previous: componentEditor(previous),
}
const expect = (value, message) => {
  if (!value) throw Error(message)
}
const rounded = x => +x.toFixed(5)
const tick = () => new Promise(requestAnimationFrame)
window.showVeyraEditor = (host, key) => makers[key](host, () => {})

async function series(key, scene, batch) {
  const host = document.createElement('main')
  document.body.appendChild(host)
  let accept
  const root = makers[key](host, () => {
    accept?.()
  })
  try {
    const article = host.querySelector('article')
    const field = host.querySelector('input'),
      meal = host.querySelector('section button')
    const total = host.querySelector('output'),
      parts = Array.from(host.querySelectorAll('dd'))
    const chart = host.querySelector('figure'),
      bars = Array.from(chart.querySelectorAll('rect'))
    expect(
      bars.length === 14 && parts.length === 3 && article.children.length === 2,
      'Editor structure',
    )
    const control = scene === 'Passengers' ? field : meal
    control.focus()
    const base = host.offsetHeight
    expect(base > 0 && document.activeElement === control, 'Initial focus and layout')
    const model = { seats: '4', meal: false }
    let commit = 0,
      layout = 0
    for (let i = 0; i < batch; i++) {
      const count = String(1 + ((i * 7 + 11) % 19))
      const event =
        scene === 'Passengers'
          ? new InputEvent('input', {
              bubbles: true,
              data: count,
              inputType: 'insertReplacementText',
            })
          : null
      const done = new Promise(resolve => {
        accept = resolve
      })
      if (event) model.seats = count
      else model.meal = !model.meal
      const start = performance.now()
      if (event) {
        field.setRangeText(count, 0, field.value.length, 'end')
        field.dispatchEvent(event)
      } else meal.click()
      await done
      const edited = performance.now()
      const height = host.offsetHeight
      const end = performance.now()
      accept = null
      commit += edited - start
      layout += end - start
      // Check every edit outside the two timing intervals.
      const quote = totals(model)
      expect(height === base && field.value === model.seats, 'Layout or value changed')
      expect(document.activeElement === control && control.isConnected, 'Lost focus')
      if (event)
        expect(
          field.selectionStart === count.length && field.selectionEnd === count.length,
          'Caret moved',
        )
      expect(meal.getAttribute('aria-pressed') === String(model.meal), 'Button state')
      expect(
        total.textContent === 'Total $' + quote.total &&
          parts[0].textContent === '$' + quote.subtotal &&
          parts[1].textContent === '$' + quote.discount &&
          parts[2].textContent === '$' + quote.extra,
        'Fare breakdown',
      )
      expect(
        article.lastChild === chart &&
          chart.firstChild.textContent === 'Seat availability · week 1' &&
          bars.every(b => b.isConnected),
        'Chart identity',
      )
    }
    return {
      commit: rounded(commit / batch),
      ms: rounded(layout / batch),
      chartRenders: root.renders() - 1,
      height: base,
    }
  } finally {
    root.unmount()
    expect(!host.firstChild, 'Editor unmount')
    host.remove()
  }
}

window.runVeyraEditor = async (rounds, batch) => {
  const order = [0, 1, 3, 2]
  const names = Object.keys(makers)
  const results = ['Passengers', 'Meals'].map(name => ({
    name,
    versions: Object.fromEntries(names.map(key => [key, { commit: [], ms: [], chartRenders: [] }])),
  }))
  let height
  for (let turn = 0; turn < rounds + 4; turn++) {
    for (let op = 0; op < 2; op++) {
      const i = (op + turn) % 2
      const row = results[i]
      for (const index of order) {
        const name = names[(index + turn + i) % names.length]
        const sample = await series(name, row.name, batch)
        height ??= sample.height
        expect(sample.height === height, 'Renderer heights differ')
        if (turn >= 4) {
          const dest = row.versions[name]
          dest.commit.push(sample.commit)
          dest.ms.push(sample.ms)
          dest.chartRenders.push(sample.chartRenders)
        }
      }
    }
    await tick()
  }
  return { results, height }
}
