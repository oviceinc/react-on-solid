import {
  createEffect,
  createRenderEffect,
  onCleanup,
  untrack,
  type Accessor
} from 'solid-js'
import { assign } from 'solid-js/web'
import { runCleanup } from './cleanup.js'
import { attach, isDiscreteInput, settleInput } from './hooks.js'
import type { Props } from './elements.js'

const unitless =
  /^(?:animationIterationCount|aspectRatio|borderImage(?:Outset|Slice|Width)|box(?:Flex|FlexGroup|OrdinalGroup)|columnCount|columns|flex(?:Grow|Positive|Shrink|Negative|Order)?|grid(?:Area|Row|Column)(?:End|Span|Start)?|fontWeight|lineClamp|lineHeight|opacity|order|orphans|scale|tabSize|widows|zIndex|zoom|fillOpacity|floodOpacity|stopOpacity|stroke(?:Dasharray|Dashoffset|Miterlimit|Opacity|Width)|WebkitLineClamp|--.*)$/
const svgDashed =
  /^(?:accent|alignment|arabic|baseline|cap|clip|color|dominant|enable|fill|flood|font|glyph|horiz|image|letter|lighting|marker|overline|paint|pointer|rendering|shape|stop|strikethrough|stroke|text|transform|underline|unicode|vector|vert|word|writing|x)[A-Z]/
const dashed = (key: string) =>
  key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()).replace(/^ms-/, '-ms-')

function styles(value: Props) {
  const css: Props = {}
  for (const [key, v] of Object.entries(value)) {
    const name = key.startsWith('--') ? key : dashed(key)
    css[name] =
      typeof v === 'number' && v !== 0 && !unitless.test(key) ? v + 'px' : v
  }
  return css
}

const urlAttribute = /^(?:src|href|xlink:?href|action|formaction)$/i

function safeUrl(value: unknown) {
  if (value == null) return value
  const url = String(value)
  // URL parsing ignores leading C0 controls and spaces, plus tabs and newlines
  // anywhere in the scheme. Preserve the original spelling of allowed URLs.
  let start = 0
  while (url.charCodeAt(start) <= 32) start++
  if (url[start] !== 'j' && url[start] !== 'J') return url
  const scheme = url
    .slice(start)
    .replace(/[\t\n\r]/g, '')
    .slice(0, 11)
  return scheme.toLowerCase() === 'javascript:' ? 'about:blank' : url
}

function syncSelect(node: HTMLSelectElement, value: unknown) {
  if (value == null) return
  if (node.multiple) {
    const selected = new Set(
      (Array.isArray(value) ? value : [value]).map(String)
    )
    for (const option of node.options) {
      const match = selected.has(option.value)
      if (option.selected !== match) option.selected = match
    }
    return
  }
  const target = String(value)
  if (node.value === target && node.selectedIndex >= 0) return
  let fallback: HTMLOptionElement | undefined
  for (const option of node.options) {
    if (option.value === target) {
      option.selected = true
      return
    }
    if (!option.disabled) fallback ??= option
  }
  if (fallback) fallback.selected = true
}

function bindSelect(node: HTMLSelectElement, props: Accessor<Props>) {
  // Options may mount or change inside an independently updating child.
  createEffect(() => syncSelect(node, props().value))
  const observer = new MutationObserver(() =>
    syncSelect(node, untrack(props).value)
  )
  observer.observe(node, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ['value', 'selected', 'disabled']
  })
  onCleanup(() => observer.disconnect())
}

function restoreControl(node: Element, { value, checked }: Props) {
  if (node.localName === 'select') {
    syncSelect(node as HTMLSelectElement, value)
    return
  }
  const field = node as HTMLInputElement | HTMLTextAreaElement
  if (value != null && field.type !== 'file' && field.value !== String(value))
    field.value = String(value)
  if (
    checked != null &&
    'checked' in field &&
    field.checked !== Boolean(checked)
  )
    field.checked = Boolean(checked)
}

function eventProp(node: Element, key: string) {
  const capture = key.endsWith('Capture') && !key.endsWith('PointerCapture')
  const name = key.slice(2, capture ? -7 : undefined).toLowerCase()
  const text =
    node.localName === 'textarea' ||
    (node.localName === 'input' &&
      !['checkbox', 'radio', 'file', 'range', 'color'].includes(
        (node as HTMLInputElement).type
      ))
  const event =
    name === 'change' && text
      ? 'input'
      : name === 'doubleclick'
        ? 'dblclick'
        : name === 'focus'
          ? 'focusin'
          : name === 'blur'
            ? 'focusout'
            : name
  return (capture ? 'oncapture:' : 'on:') + event
}

function dispatch(fn: (event: Event) => void, e: Event) {
  if (!('nativeEvent' in e)) {
    const stop = e.stopPropagation.bind(e)
    let stopped = false
    Object.defineProperties(e, {
      stopPropagation: {
        value: () => {
          stopped = true
          stop()
        }
      },
      nativeEvent: { value: e },
      persist: { value: () => undefined },
      isDefaultPrevented: { value: () => e.defaultPrevented },
      isPropagationStopped: { value: () => stopped }
    })
  }
  fn(e)
  if (isDiscreteInput(e)) settleInput()
  return (
    e as Event & { isPropagationStopped?: () => boolean }
  ).isPropagationStopped?.()
}

// Dismissable layers use capture handlers to distinguish interactions inside
// their own nested popups from focus or pointer presses outside the layer.
const layerEvents = {
  focusin: 'onFocusCapture',
  focusout: 'onBlurCapture',
  pointerdown: 'onPointerDownCapture'
} as const
const layerProps = new WeakMap<Node, Props>()
const portalMarkers = new WeakMap<Node, Text>()

export function bindPortal(container: Element, marker: Text) {
  portalMarkers.set(container, marker)
  const capture = (event: Event) => {
    const key = layerEvents[event.type as keyof typeof layerEvents]
    const path = event.composedPath()
    const parents: Node[] = []
    let node: Node | null = marker.parentNode
    // Stop where native capture has already delivered this event.
    while (node && !path.includes(node)) {
      if (layerProps.has(node)) parents.push(node)
      node = (portalMarkers.get(node) ?? node).parentNode
    }

    for (const parent of parents.reverse()) {
      const handler = layerProps.get(parent)?.[key]
      if (typeof handler !== 'function') continue
      const previous = Object.getOwnPropertyDescriptor(event, 'currentTarget')
      try {
        Object.defineProperty(event, 'currentTarget', {
          configurable: true,
          value: parent
        })
        if (dispatch(handler as (event: Event) => void, event)) break
      } finally {
        if (previous) Object.defineProperty(event, 'currentTarget', previous)
        else Reflect.deleteProperty(event, 'currentTarget')
      }
    }
  }
  for (const type in layerEvents)
    container.addEventListener(type, capture, true)
  onCleanup(() => {
    portalMarkers.delete(container)
    for (const type in layerEvents)
      container.removeEventListener(type, capture, true)
  })
}

// Solid diffs properties and listeners during updates. At disposal detach
// only our listeners so retained elements keep their attributes and values.
export function bindProps(node: Element, props: Accessor<Props>, svg: boolean) {
  let disposed = false
  let last: unknown
  let release: (() => void) | undefined
  const isSelect = node.localName === 'select'
  const isField =
    isSelect || node.localName === 'input' || node.localName === 'textarea'
  if (isSelect) bindSelect(node as HTMLSelectElement, props)
  const previous: Props = {}
  const handlers = new Map<string, (event: Event) => void>()
  createRenderEffect(() => {
    const values = props()
    if (
      values.onFocusCapture ||
      values.onBlurCapture ||
      values.onPointerDownCapture
    )
      layerProps.set(node, values)
    else layerProps.delete(node)
    const result: Props = {}
    if (node.localName === 'input' && typeof values.type === 'string') {
      if (node.getAttribute('type') !== values.type)
        node.setAttribute('type', values.type)
    }
    const events = new Map<string, string[]>()
    for (const key in values) {
      const value = values[key]
      if (
        (isSelect && key === 'value') ||
        key === 'children' ||
        key === 'ref' ||
        key === 'key' ||
        key === 'innerHTML' ||
        key === 'outerHTML' ||
        key === 'textContent' ||
        /^on[^A-Z]/.test(key) ||
        key === 'suppressHydrationWarning' ||
        key === 'suppressContentEditableWarning' ||
        // The browser focuses the field whatever the value of the attribute is.
        (key === 'autoFocus' && !value)
      )
        continue
      if (isField && (key === 'defaultValue' || key === 'defaultChecked')) {
        // As an attribute the browser ignores them. The properties apply until
        // the user edits the field.
        result['prop:' + key] = value ?? (key === 'defaultValue' ? '' : false)
      } else if (key === 'dangerouslySetInnerHTML') {
        result.innerHTML = (value as { __html?: string })?.__html ?? ''
      } else if (key === 'style' && value && typeof value === 'object') {
        result.style = styles(value as Props)
      } else if (/^on[A-Z]/.test(key)) {
        if (typeof value !== 'function') continue
        const event = eventProp(node, key)
        const names = events.get(event) ?? []
        names.push(key)
        events.set(event, names)
      } else {
        const name =
          svg && svgDashed.test(key)
            ? dashed(key)
            : key === 'xlinkHref'
              ? 'xlink:href'
              : key
        result[name] = urlAttribute.test(name) ? safeUrl(value) : value
      }
    }
    // A rejected edit can leave state unchanged, so no render will restore it.
    const restore =
      isField && (values.value != null || values.checked != null)
        ? eventProp(node, 'onChange')
        : undefined
    if (restore && !events.has(restore)) events.set(restore, [])
    for (const [event, names] of events) {
      const shouldRestore = event === restore
      const id = (shouldRestore ? 'restore:' : '') + names.join(',')
      let handler = handlers.get(id)
      if (!handler) {
        handler = (e) => {
          const current = untrack(props)
          for (const name of names)
            dispatch(current[name] as (event: Event) => void, e)
          if (shouldRestore)
            queueMicrotask(() => {
              if (!disposed) restoreControl(node, untrack(props))
            })
        }
        handlers.set(id, handler)
      }
      result[event] = handler
    }
    assign(node, result, svg, true, previous, true)
    const ref = values.ref
    if (last === ref) return
    // A replacement can mount while its predecessor is still visible.
    // Publish refs after the retiring root's render effect has detached them.
    createEffect(() => {
      last = ref
      untrack(() => {
        release?.()
        release = ref ? attach(ref, node) : undefined
      })
    })
  })
  onCleanup(() => {
    disposed = true
    layerProps.delete(node)
    if (handlers.size) {
      const listeners: Props = {}
      for (const key in previous) {
        if (key.startsWith('on:') || key.startsWith('oncapture:'))
          listeners[key] = previous[key]
      }
      assign(node, {}, svg, true, listeners, true)
    }
    if (release) runCleanup(release)
  })
}
