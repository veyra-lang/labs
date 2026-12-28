# @veyra-lang/react

Use Veyra state and layouts in React, or render an independent JSX tree in Node and attach it to the browser's existing HTML.

```sh
npm install @veyra-lang/veyra @veyra-lang/react react react-dom
```

```tsx
import { load } from '@veyra-lang/veyra'
import { createStore, useVeyra } from '@veyra-lang/react'

const store = createStore(
  load(`state balance = 9

pub fn add(n: int) {
    balance += n
}`),
)

export function Counter() {
  const balance = useVeyra(
    store,
    vm => (vm.exports.balance as WebAssembly.Global).value,
  )
  return <button onClick={() => store.call('add', 1)}>{Number(balance)}</button>
}
```

Keep the selector result stable. Return a scalar or a cached immutable snapshot. `store.batch` coalesces notifications. After writing directly to an array, call `store.notify()`. Use a fresh store for each server request so that two visitors cannot share state.

* `useCell(sheet, i)` subscribes to one cell from `@veyra-lang/tools`.
* `VirtualList` takes `count`, `label`, `estimate`, `height` and `renderItem(index, selected)`. It uses a Fenwick tree of heights. Avoid interactive descendants inside an option. Arrow keys, Home, End and Page Up/Down move the active row.
* `PointCloud` takes `x`, `y`, `domain={[xMin,xMax,yMin,yMax]}`, `label` and `description`. The chart has an HTML summary and a paged data table. Only the decorative canvas is hidden from the accessibility tree.
* For very large lists the physical scrollbar is capped at eight million pixels of travel. Individual options still use their measured heights. Page Up and Page Down use the actual row offsets.
* `PointCloud` accepts a zero-based `initialPage`, `tableOpen` and a `pageHref(page)` callback. Use these to put the requested page and links to adjacent pages in the initial response. Arrow keys, Home, End and Page Up/Down navigate the numbered controls. Changing the selected point moves the indicator without drawing the whole chart again.
* `planKeys(previous, next)` returns the old indices, which entries can be retained and how many insertions, removals and moves are necessary.

## Rendering choices

For full React trees, the hooks above use React's own scheduler and server snapshot mechanism. `@veyra-lang/react/client` exposes React DOM root and hydration functions. Use ordinary React JSX settings.

## Serve a field and keep an early edit

`@veyra-lang/react/dom` is a separate, experimental JSX renderer. Import its own hooks and set `jsxImportSource` to `@veyra-lang/react`. Keep React DOM and Veyra DOM in separate containers. The [live workshop](https://veyra-lang.github.io/veyra/workshop/renderer.html) uses both.

```tsx
/** @jsxImportSource @veyra-lang/react */
// ticket.tsx
import {
  hydrateRoot,
  renderToString,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from '@veyra-lang/react/dom'

function Ticket({ initial }: { initial: string }) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial)

  useLayoutEffect(() => {
    if (field.current) setName(field.current.value)
  }, [])

  return (
    <section>
      <label htmlFor={id}>Route name</label>
      <input
        id={id}
        ref={field}
        value={name}
        onInput={event => setName(event.currentTarget.value)}
      />
      <output htmlFor={id}>{name}</output>
    </section>
  )
}

const options = { identifierPrefix: 'route-' }

export function ticketHTML(initial: string) {
  return renderToString(<Ticket initial={initial} />, options)
}

export function attachTicket(host: Element, initial: string) {
  return hydrateRoot(host, <Ticket initial={initial} />, options)
}
```

On the server, put the string returned by `ticketHTML('North loop')` inside a fixed container. In the browser, call `attachTicket(container, 'North loop')` with that same original value. Try typing before connecting, then type again. The layout effect adopts the existing value on the first render. The input event keeps it current. Inspect `root.hydration` on the returned root and call `root.unmount()` when the view closes.

Each server render has its own IDs, state and context. Use a distinct `identifierPrefix` for each root on a page. HTML text and attributes are escaped, URLs checked and raw HTML rejected. `serializeData(value)` produces JSON for a fixed inert `application/json` block. Pass public data only. Keep template structure, links and event handlers under application control.

A function component returns one root, text or null. Use `createContext`, `useContext` and `createPortal` from this same module. Mount portals after hydration in a separate target in the same document. Portal clicks also reach registered logical parents. Native listeners outside the renderer use the physical DOM path. For streaming, Suspense, transitions, React Server Components and React ecosystem libraries, use React DOM. See the [API guide and test boundaries](https://veyra-lang.github.io/veyra/guide/react.html).

State and reducer dispatches in the independent renderer update the owning branch. Edits in the same microtask are coalesced, and an ancestor update already covers descendants. Calling `root.render(tree)` still reconciles the supplied tree. Use native `onInput` to respond to typing, `onClickCapture` for the capture phase and `onDoubleClick` for double clicks. A callback ref may return a cleanup function.

Pass new coordinate arrays to `PointCloud` when the data changes. For arrays mutated in place, pass a changing `version` prop on the next React render. The [DOM comparison](https://veyra-lang.github.io/veyra/benchmarks/dom.html) shows when keyed planning saves work and when it costs more than a direct update.

[Live examples](https://veyra-lang.github.io/veyra/workshop/) · [MITNC-1.0](https://github.com/veyra-lang/veyra/blob/main/LICENSE)

## Keyed text rows

For a fixed template such as a score list or a queue, `createRows` keeps one ordinary HTML element per record. Keys are unique signed 32-bit integers. Each render reads all the input records. Label changes update existing text nodes.

```ts
import { createRows } from '@veyra-lang/react/dom'

const scores = createRows<{ id: number; name: string }>(
  document.querySelector('ol')!,
  { key: r => r.id, text: r => r.name, keyAttribute: 'data-id' },
)

scores.render([
  { id: 3, name: 'Ash' },
  { id: 7, name: 'Pine' },
])
scores.columns(Int32Array.of(7, 3), ['Pine', 'Ash']) // move one element
scores.write([1], ['Cedar']) // edit position 1
scores.unmount()
```

`columns(keys, labels)` accepts typed arrays from a Veyra module. It snapshots both arrays so they can be filled again. `write(positions, labels)` checks all positions before editing the current order. Positions are zero-based. The maximum row count is 1,048,576. Rendering that many HTML nodes is expensive. Use `VirtualList` for a scrolling viewport. Keep nested markup, per-row hooks, refs and mixed tag names in the JSX renderer.

Use matching versions of `@veyra-lang/react` and `@veyra-lang/veyra` in your project.
