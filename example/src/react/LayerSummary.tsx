// src/react/LayerSummary.tsx
type Props = {
  layers: readonly { visible: boolean }[]
  readOnly: boolean
}

export function LayerSummary({ layers, readOnly }: Props) {
  const visible = layers.filter((layer) => layer.visible)
  return (
    <p>
      {readOnly ? 'Viewing' : 'Editing'} · {visible.length} visible
    </p>
  )
}
