# React and the independent renderer

An existing React app can use Veyra for computation and keep React DOM for rendering. The independent Veyra DOM renderer can also produce HTML on the server and attach event handlers to it in the browser. Each renderer owns a separate container and has its own hooks.

## Subscribe to a scalar

```sh
npm install @veyra-lang/veyra @veyra-lang/react react react-dom
```

```tsx
import { load } from '@veyra-lang/veyra'
import { createStore, useVeyra } from '@veyra-lang/react'

export function makeCounter() {
  return createStore(
    load(
      `state clicks = 0

pub fn add(n: int) {
    clicks += n
}`,
    ),
  )
}

export function Counter({ store }: { store: ReturnType<typeof makeCounter> }) {
  const n = useVeyra(store, vm =>
    Number((vm.exports.clicks as WebAssembly.Global).value),
  )
  return <button onClick={() => store.call('add', 1)}>{n}</button>
}
```

Construct the store once per independent tree. For a server, give each request its own state. The first client snapshot must match the server snapshot. The binding uses [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) and React's ordinary [hydration path](https://react.dev/reference/react-dom/client/hydrateRoot).

When a browser store can receive data before hydration, pass a third argument to `useVeyra`. For example, `useVeyra(store, readCount, () => initialCount)` uses the request's initial count on the server and during hydration. Afterwards the subscription reads the current store. The optional snapshot function must return the same value that was rendered into the server response.

Return a scalar or a cached immutable result from a selector. A fresh array on every read is unstable. A mutable typed array returned by reference can change without React detecting a different identity. Use a scalar version as the snapshot and read the view in a drawing effect when needed.

`store.call` notifies subscribers even if a call traps after a partial write. `store.batch` coalesces notifications. It does not roll back failed operations. Call `store.notify()` after direct buffer edits.

## Display many rows

```tsx
import { VirtualList } from '@veyra-lang/react'

export function Jobs() {
  return (
    <VirtualList
      count={100000}
      label="Jobs"
      estimate={36}
      height={360}
      overscan={4}
      renderItem={(i, selected) => (
        <span>
          {i + 1} {selected ? 'selected' : ''}
        </span>
      )}
    />
  )
}
```

A Fenwick tree stores row heights. A prefix sum finds the offset of a given row. The inverse lookup finds the row at a scroll position. Both take logarithmic time after construction. `rowLayout(n, height).measure(i, h, anchor)` returns the offset correction needed to keep the anchor at the same position.

The component exposes a single-select listbox. Arrow keys, Page Up, Page Down, Home and End move the active descendant. Only visible rows, overscan and the active item exist in the DOM. Follow the [WAI-ARIA listbox guidance](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) and keep interactive controls outside individual options. A complex data grid needs different semantics.

For a list with different row heights, pass a stable `rowHeight(index)` function. Page Up and Page Down use measured offsets. A million tall rows can exceed the browser's maximum box height, so the component caps native scrollbar travel at 8,000,000 pixels. It maps the scrollbar back to a logical offset and keeps visible row heights unchanged. The keyboard can select an exact row even when several rows share one physical scrollbar position. Overscan and the active descendant stay in document order.

## Use Canvas for points

```tsx
import { PointCloud } from '@veyra-lang/react'

export function Trace() {
  return (
    <PointCloud
      label="Frame time"
      description="A single spike at the second sample."
      domain={[0, 4, 0, 200]}
      x={[1, 2, 3]}
      y={[16, 173, 17]}
      pageSize={10}
    />
  )
}
```

The server emits a figure, caption, status and the first table page. A client effect draws visible points using a device-pixel-aware backing buffer. The decorative canvas is hidden from the accessibility tree. The table supports paging and selection by keyboard.

The layout copies the coordinates into a Wasm buffer. Pass new arrays when points change. If a simulation mutates its existing arrays, pass a changing `version` such as a frame number so the canvas and the table use the same snapshot. A React render still needs to be scheduled. Keep the coordinate values within the finite Float32 range.

The numbered buttons in the data table support Arrow Up, Arrow Down, Page Up, Page Down, Home and End. Selection moves a separate marker over the canvas. The drawing runs again when its data, domain, dimensions or colour changes. The table and marker read the same coordinates from the snapshot returned by `pointLayout`. Call `layout.at(i)` to read one pair.

For an indexable series, render the requested page on the server and generate persistent links. This example uses one-based public URLs and a zero-based component page.

```tsx
import { PointCloud } from '@veyra-lang/react'

export function Samples({ page }: { page: number }) {
  return (
    <PointCloud
      label="Signal strength"
      description="Six readings in acquisition order."
      x={[1, 2, 3, 4, 5, 6]}
      y={[2, 6, 8, 11, 9, 7]}
      domain={[1, 6, 0, 12]}
      pageSize={2}
      initialPage={page - 1}
      tableOpen
      pageHref={index => '/samples/' + (index + 1)}
    />
  )
}
```

Serve each linked URL with the corresponding HTML and the same props for hydration. On page two the table already contains readings three and four, with real links to pages one and three. Without `pageHref`, the paging controls change the client view in place.

A canvas bitmap has no inherent document structure. The [Canvas reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas) explains the accessibility implications. Provide a real description of the result. For pages that need search indexing, put the essential content in server HTML and link to stable paginated URLs. The component does not make every hidden point or virtualised row discoverable by search engines. See [Google's JavaScript SEO guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).

## Mount an independent JSX tree

```tsx
/** @jsxImportSource @veyra-lang/react */
import { createRoot, useState } from '@veyra-lang/react/dom'

function Counter({ label }: { label: string }) {
  const [n, inc] = useState(0)
  return (
    <button onClick={() => inc(x => x + 1)}>
      {label} {n}
    </button>
  )
}

const root = createRoot(document.getElementById('sample')!)
root.render(['a', 'b', 'c'].map(key => <Counter key={key} label={key} />))
root.render(['c', 'a', 'b'].map(key => <Counter key={key} label={key} />))
console.log(root.stats.moves) // 1
```

The host maps keys to previous positions. A Veyra kernel computes the longest increasing subsequence. Existing nodes in that sequence stay put and the others move in reverse destination order. A retained key of the same type keeps its component state. Stable keys matter for [state identity](https://react.dev/learn/preserving-and-resetting-state).

This independent renderer supports basic HTML, inline SVG, refs, function components with one root, state, reducers, memoisation, callbacks and effects. The same renderer supplies context, client portals, HTML output and hydration. Use React DOM for concurrent scheduling, Suspense, streaming, React Server Components and libraries that use React hooks. Do not mix the two hook implementations inside a component.

A keyed fragment can group siblings without adding an HTML wrapper. Keys are local to their group. When you move the group, the children keep their own state. Refs attach before layout effects run, and child effects run before parent effects. Duplicate keys in a plain JSX subtree are rejected before it changes the host. A component can still throw during a commit. If updates already began, the renderer discards that tree so a later valid render can start cleanly.

### State and events

A setter or reducer dispatch schedules its component for the next microtask. If both an ancestor and its descendant changed, one visit from the ancestor covers them both. Unrelated branches keep their state and skip rendering. An explicit `root.render` processes the supplied tree and consumes pending state. Treat props as immutable and put calculations that depend on state inside the component that owns it.

Use `onInput` for text edits, `onChange` for the native change event, `onDoubleClick` for a double click and a `Capture` suffix for capture listeners. These are native events. The TypeScript declarations infer the target element through `event.currentTarget`. An uncontrolled input keeps its live value during a keyed move. For a controlled input, supply the updated value on each render.

A callback ref may return a cleanup function. When the ref is detached the renderer calls that cleanup or, if none was returned, calls the ref with `null`. Unmounting releases pending branches and event handlers. A throwing cleanup still allows sibling disposal before its error propagates. Dispatchers retained after disposal are inert.

## Keep a name typed before startup

Hydration attaches a program to the elements the reader already sees. In the [workshop](https://veyra-lang.github.io/veyra/workshop/renderer.html), type a route into the field before pressing **Connect field**. The boarding pass picks up your text. Type a second time and the pass updates immediately. **Reset field** returns this part of the page to plain HTML.

This example uses the independent renderer throughout. Put the component in `ticket.tsx` and enable the automatic JSX transform in your TypeScript build with `"jsx": "react-jsx"`. The file selects the Veyra JSX runtime with a pragma.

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

On the server, use the same initial value for the HTML and the public snapshot sent to the browser. The following example makes a fragment for an application with a trusted page template.

```ts
// server.ts
import { serializeData } from '@veyra-lang/react/dom'
import { ticketHTML } from './ticket.js'

export function fragment(initial: string) {
  const content = ticketHTML(initial)
  const data = serializeData({ initial })
  return `<div id="ticket">${content}</div>
<script id="route-data" type="application/json">${data}</script>`
}
```

For example, send `fragment('North loop')` and load your browser bundle after those elements. Both the label and the route are in the initial response. A search engine or a reader with scripting disabled can see them.

```ts
// browser.ts
import { attachTicket } from './ticket.js'

const data = JSON.parse(document.getElementById('route-data')!.textContent!)
if (typeof data?.initial !== 'string') throw Error('Expected a route name')
const root = attachTicket(document.getElementById('ticket')!, data.initial)
console.log(root.hydration.reused, root.hydration.preserved)
```

The browser starts from the original server props. A reader might already have typed, selected an option or changed a checkbox. Hydration reuses matching fields and leaves those edits in place. The layout effect copies the current input into component state before another render can reapply the controlled value. Later edits use the native input event. An uncontrolled input can use `defaultValue` instead. A multiple select takes an array of values. Avoid setting both a controlled value and a default on one control.

No events from before hydration are replayed. A corrected subtree can replace a control. The renderer does not copy text into a different field or a different form. It can preserve the original node when matching controls have changed order. Always give controls stable names, IDs and types. Call `root.unmount()` to dispose of the view.

### Requests and diagnostics

`renderToString` is synchronous. Each call creates a fresh hook tree. It never mounts refs or runs effects. Use request-local application data and create a fresh Veyra store for each independent request. A module-level store is still shared, even when the renderer isolates hook state.

`useId()` supplies stable label and control IDs in a matching render order. Set the same `identifierPrefix` on server and client and use a distinct prefix for each root on the page. Prefixes accept up to 80 ASCII letters, digits, hyphens and underscores.

Pass `onRecoverableError(error, issue)` to `hydrateRoot` to learn about server and client differences. Only a category and child positions are included. Inspect the returned root's `hydration` report for elements reused, moved, created and removed, text and attribute repairs, preserved controls and the total mismatch count. The first 20 issues are available in `issues` and through the callback. Adjacent text expressions can share one browser text node. The renderer splits that node at expression boundaries while attaching to it. `root.stats` reports the latest update separately.

Validation runs before attaching listeners. A malformed component tree, duplicate keys or a rejected attribute abort the initial pass. Valid trees with differing server content can be repaired in place. Fix the source of the mismatch. Neither renderer can make nondeterministic server and browser data identical. A pre-existing document must be trusted, since any active markup in it may run before a client library starts.

### Data and HTML boundaries

Supply element names, attribute names, styles and handlers from trusted application code. Put user text in JSX text positions. The renderer escapes text and attributes, rejects raw HTML and requires functions for events. It supports a restricted set of HTML and inline SVG elements. Use an explicit `tbody` with tables and keep text-only controls simple. Active tags, custom elements, inline script text, frame sources, `srcSet` and attribute strings for events are outside the subset.

Use relative URLs or explicit HTTP or HTTPS addresses. An ordinary anchor can also use `mailto:` and `tel:`. SVG `use` references stay local to a fragment. Protocol-relative paths, control characters, backslashes, data URLs and executable schemes are rejected. CSS comes from an object with simple values. External resource functions and declaration separators are rejected. Check destination hosts and application permissions separately. The [OWASP guidance on output contexts](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) explains why escaping alone cannot establish a trusted destination.

`serializeData` escapes HTML delimiters and line separators for the text of an inert JSON block. Parse the text with `JSON.parse` and validate its shape. Use ordinary JSON values. Cycles, undefined values, functions, BigInt and non-finite numbers raise an error. Every byte sent to a browser can be read by its recipient. Keep credentials and other private data off the page. Nonempty file and password defaults are rejected during server rendering and hydration.

### Context and portals

`createContext(defaultValue)` returns a provider. Pass the value through `<Theme value={theme}>` or `<Theme.Provider value={theme}>`. A descendant reads the nearest provider with `useContext(Theme)`. As with other components in this renderer, a provider takes one root child. Wrap siblings in a semantic container.

```tsx
/** @jsxImportSource @veyra-lang/react */
// notice.tsx
import {
  createContext,
  createPortal,
  useContext,
  useLayoutEffect,
  useState,
} from '@veyra-lang/react/dom'

const Theme = createContext('plain')
function Notice() {
  const theme = useContext(Theme)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setTarget(document.getElementById('notices')), [])
  return target ? createPortal(<p className={theme}>Ready</p>, target) : null
}

export function Page() {
  return (
    <Theme.Provider value="calm">
      <Notice />
    </Theme.Provider>
  )
}
```

The initial render returns null. Place a separate `<aside id="notices">` in the same document outside the controlled container. The effect mounts the notice there after hydration. It keeps its component context. Changing the target remounts the portal's children. Unmounting removes the owned range and preserves unrelated target content.

As with [React portals](https://react.dev/reference/react-dom/createPortal), registered handlers on logical parents can receive a child's click across the portal. The renderer listens for those events on the destination. It follows the original event for the target, cancellation and propagation, and supplies a temporary view with the current logical handler's `currentTarget` and phase. A listener added directly with `addEventListener` still follows the physical DOM. The renderer does not emulate React's synthetic event plugins or invent a bubbling phase for a native event that never bubbles.

### What the checks cover

Run `node tools/react-ssr-test.mjs` to compare the same application with the installed React DOM server and client APIs in Chromium, WebKit and Firefox. The test compares server headings, links, labels, fields and SVG, checks node identity, initial edits, subsequent keyboard input, state after a reorder, focus, effects and a set of automated accessibility rules. It also checks a 4,099-item server list, nested portals, capture and cancellation, listener cleanup and local mismatch repair.

`node tools/react-package-test.mjs --browser` packs a local consumer with an empty npm cache, type-checks these examples with both pinned TypeScript versions and runs the field example in Chromium. `node --expose-gc tools/react-ssr-memory.mjs --browser` checks whether old dispatchers or unmounted roots keep selected inputs alive after forced collection. This is a reachability check for those objects. It does not measure total process memory.

The event lifetime check holds a click from each portal and one from an ordinary DOM listener. In Chromium, keeping the event also kept the physical destination reachable in both cases. After dropping the event references, all tracked destinations were released. For a history or undo stack, capture the value you need in the handler and let the event go.

Two differences appeared with React 19.3.1 in the tested scenarios. An edit made before attaching a textarea with a nonempty `defaultValue` survived in Veyra DOM. React restored the default in that field. In a separate test the server sent a different heading. Veyra repaired the heading and kept the adjacent input. React replaced the input while recovering. These observations apply to the tested versions and trees. See the React references for [rendering to a string](https://react.dev/reference/react-dom/server/renderToString), [hydration](https://react.dev/reference/react-dom/client/hydrateRoot) and [IDs](https://react.dev/reference/react/useId).

## A score list backed by Veyra

Use `createRows` from `@veyra-lang/react@0.2.1` when every record renders as one text element. Imagine a scoreboard that receives a complete ranking once per second and individual scores in between. The language can own the two columns.

```veyra
// scores.vey
buffer player: int[3]
buffer score: int[3]

pub fn start() {
    player[0] = 15
    player[1] = 27
    player[2] = 41
    score[0] = 810
    score[1] = 770
    score[2] = 740
}

pub fn bonus() {
    score[1] += 15
}

test "bonus changes one position" {
    start()
    bonus()
    assert score[1] == 785
}
```

Place `<ol id="scores" aria-label="Player scores"></ol>` in the page. Compile `scores.vey` with `npx veyra build scores.vey -o scores.wasm` and serve the files from the same origin.

```ts
import { instantiate } from '@veyra-lang/veyra'
import { createRows } from '@veyra-lang/react/dom'

const source = await fetch('./scores.wasm')
const vm = instantiate(new Uint8Array(await source.arrayBuffer()))
const scores = createRows(document.querySelector<HTMLOListElement>('#scores')!, {
  tag: 'li',
  keyAttribute: 'data-player',
})

vm.call('start')
const player = vm.arrays.player as Int32Array
const score = vm.arrays.score as Int32Array
scores.columns(player, score)

vm.call('bonus')
scores.write([1], score.subarray(1, 2))
```

Use `columns` for a complete snapshot, including a change in rank. It copies the values before returning, so Veyra can reuse both buffers. Pass up to 1,048,576 distinct signed 32-bit keys. `write` takes zero-based positions in the **current order**. A player ID may be unrelated to its current position. Call `scores.unmount()` when the owning view goes away.

For object records, use the same component with two selectors.

```ts
const players = createRows<{ id: number; name: string }>(host, {
  tag: 'li',
  key: player => player.id,
  text: player => player.name,
})
players.render([
  { id: 5, name: 'Willow' },
  { id: 7, name: 'Pine' },
])
players.render([
  { id: 7, name: 'Pine' },
  { id: 5, name: 'Willow' },
])
```

Every record still has a real HTML element. A full update visits every record, even when only one label changed. Use `write` for known edits and a virtualised view for very large data sets. For rich components choose the JSX renderer. For server output and hydration use React DOM.

Integer-key matching uses a bounded probe table in WebAssembly and falls back to a host map after 32 probes. The planner finds an increasing subsequence of old positions in destination order. Moving the remaining elements preserves the maximum number of existing positions. The browser moves existing elements atomically when possible. The fallback uses `insertBefore` and restores the active control and input selection. Focus events can still fire on this path.

## What to measure

An algorithm can avoid scanning a million rows on one edit. It cannot remove the browser's costs for layout, painting and assistive technology. Measure the same inputs and visible result in production builds. Include startup, transfer and keyboard interactions. A React render measurement alone excludes part of the [render and commit cycle](https://react.dev/learn/render-and-commit).

The [keyed-list measurements](https://veyra-lang.github.io/veyra/benchmarks/dom.html) compare nine updates with React DOM and a direct TypeScript implementation in Chromium and WebKit. Inspect moves and time separately. An update with fewer moves can still lose if planning or layout dominates.

Try [the two renderers](https://veyra-lang.github.io/veyra/workshop/renderer.html) together and the [virtualised formula table](https://veyra-lang.github.io/veyra/workshop/).
