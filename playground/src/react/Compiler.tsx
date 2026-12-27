import { useLayoutEffect, useRef } from 'react'

// Count commits without setting state, which would cause another render.
function Child({ input }: { input: number }) {
  const renders = useRef(0)
  const display = useRef<HTMLOutputElement>(null)
  useLayoutEffect(() => {
    display.current!.textContent = String(++renders.current)
  })
  return (
    <div>
      <output ref={display} aria-label="Child renders" />
      <span>child renders · input {input}</span>
    </div>
  )
}

type Props = { input: number; updates: number }

export function Compiled({ input, updates }: Props) {
  return (
    <div>
      <strong>Compiler on</strong> · tick {updates}
      <Child input={input} />
    </div>
  )
}

export function Uncompiled({ input, updates }: Props) {
  'use no memo'
  return (
    <div>
      <strong>Compiler off</strong> · tick {updates}
      <Child input={input} />
    </div>
  )
}
