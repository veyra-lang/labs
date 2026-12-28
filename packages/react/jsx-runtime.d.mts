export const Fragment: unique symbol
export type Child = VNode | string | number | boolean | bigint | null | undefined | readonly Child[]
export interface VNode {
  type: string | ((props: never) => Child) | typeof Fragment
  key: string | number | null
  props: object
}
type Handler<T extends Element, E extends Event> = (
  event: E & { readonly currentTarget: T },
) => void
type Events<T extends Element> = {
  onClick?: Handler<T, MouseEvent>
  onDoubleClick?: Handler<T, MouseEvent>
  onMouseDown?: Handler<T, MouseEvent>
  onMouseUp?: Handler<T, MouseEvent>
  onMouseMove?: Handler<T, MouseEvent>
  onPointerDown?: Handler<T, PointerEvent>
  onPointerUp?: Handler<T, PointerEvent>
  onPointerMove?: Handler<T, PointerEvent>
  onKeyDown?: Handler<T, KeyboardEvent>
  onKeyUp?: Handler<T, KeyboardEvent>
  onInput?: Handler<T, Event>
  onChange?: Handler<T, Event>
  onSubmit?: Handler<T, SubmitEvent>
  onReset?: Handler<T, Event>
  onFocus?: Handler<T, FocusEvent>
  onBlur?: Handler<T, FocusEvent>
  onScroll?: Handler<T, Event>
  onWheel?: Handler<T, WheelEvent>
}
type Capture<T> = { [K in keyof T as `${K & string}Capture`]: T[K] }
type Host<T extends Element> = Events<T> &
  Capture<Events<T>> & {
    children?: Child
    ref?: { current: T | null } | ((element: T | null) => void | (() => void)) | null
    [name: string]: unknown
  }
type BuiltIns = {
  [K in keyof HTMLElementTagNameMap]: Host<HTMLElementTagNameMap[K]>
} & {
  [K in Exclude<keyof SVGElementTagNameMap, keyof HTMLElementTagNameMap>]: Host<
    SVGElementTagNameMap[K]
  >
}

export namespace JSX {
  interface Element extends VNode {}
  interface ElementChildrenAttribute {
    children: unknown
  }
  interface IntrinsicAttributes {
    key?: string | number
  }
  type ElementType = string | ((props: never) => Child)
  interface IntrinsicElements extends BuiltIns {
    [tag: string]: { children?: Child; [prop: string]: unknown }
  }
}
export function jsx(type: VNode['type'], props: object | null, key?: string | number): VNode
export { jsx as jsxs, jsx as jsxDEV }
export function createElement(
  type: VNode['type'],
  props: object | null,
  ...children: Child[]
): VNode
