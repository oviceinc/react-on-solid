import { Children, createElement, isValidElement } from 'react'
import { expect, it } from 'vitest'

it('retries a pending child and traverses its resolved value', async () => {
  const child = Promise.resolve('Ada')
  const read = () => Children.toArray([child])
  expect(read).toThrow(child)
  await child
  expect(read()).toEqual(['Ada'])
})

it('keeps the positions of promises resolving to elements with matching keys', async () => {
  const children = [1, 2].map(() =>
    Promise.resolve(createElement('input', { key: 'entry' }))
  )
  const read = () => Children.toArray(children)
  for (const pending of children) {
    expect(read).toThrow(pending)
    await pending
  }
  const keys = read()
    .filter(isValidElement)
    .map((child) => child.key)
  expect(new Set(keys).size).toBe(2)
})
