import { useState } from 'react'
import * as Popover from '@radix-ui/react-popover'

export function Counter() {
  const [count, setCount] = useState(0)
  return (
    <div className="controls">
      <button aria-label="Decrease" onClick={() => setCount(count - 1)}>
        −
      </button>
      <output aria-label="Count">{count}</output>
      <button aria-label="Increase" onClick={() => setCount(count + 1)}>
        +
      </button>
    </div>
  )
}

export function RunningTotal({ step }: { step: number }) {
  const [total, setTotal] = useState(0)
  return (
    <div className="controls">
      <output aria-label="Total">{total}</output>
      <button onClick={() => setTotal(total + step)}>Add {step}</button>
    </div>
  )
}

export const colors = {
  Indigo: '#4e46d8',
  Teal: '#007b70',
  Rose: '#bd3561',
  Copper: '#ac5418'
}

type Color = keyof typeof colors

export function Palette(props: {
  color: Color
  onChange: (color: Color) => void
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className="palette">
        <i style={{ background: colors[props.color] }} />
        {props.color}
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
          <path
            d="m4 6 4 4 4-4"
            stroke="currentColor"
            fill="none"
            strokeWidth="2"
          />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="swatches"
          aria-label="Accent color"
          sideOffset={8}
        >
          {(Object.keys(colors) as Color[]).map((name) => (
            <Popover.Close key={name} onClick={() => props.onChange(name)}>
              <i style={{ background: colors[name] }} /> {name}
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
