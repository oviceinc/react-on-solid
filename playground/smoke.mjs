import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// Test the production files under a subpath, as on GitHub Pages.
const server = await preview({
  base: '/solid-react-compat/',
  preview: { host: '127.0.0.1', port: 0 }
})
let browser
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' }
  )
  const page = await browser.newPage({ locale: 'en-US' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error))
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  const renders = () => page.getByLabel('Child renders').allTextContents()
  await page.goto(server.resolvedUrls.local[0])

  await click('Increase')
  assert.equal(await page.getByLabel('Count').textContent(), '1')
  await click('Add 3')
  await page.getByLabel('Step').press('ArrowRight')
  await click('Add 4')
  assert.equal(await page.getByLabel('Total').textContent(), '7')

  await click('Indigo')
  await click('Teal')
  await page
    .getByRole('dialog', { name: 'Accent color' })
    .waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Teal', exact: true }).waitFor()
  assert.deepEqual(await renders(), ['1', '1'])
  await click('Update parents')
  assert.deepEqual(await renders(), ['1', '2'])
  await click('Change input')
  assert.deepEqual(await renders(), ['2', '3'])

  const canvas = page.locator('canvas.excalidraw__canvas.interactive')
  assert.equal(await canvas.count(), 0)
  await click('Load Excalidraw')
  const rectangle = page.locator('label').filter({
    has: page.getByRole('radio', { name: 'Rectangle', exact: true })
  })
  await rectangle.click()
  await canvas.scrollIntoViewIfNeeded()
  const { x, y, width, height } = await canvas.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + 120, y + height / 2 + 80, { steps: 6 })
  await page.mouse.up()
  await page.getByText('1 shape', { exact: true }).waitFor()
  await click('View only')
  await rectangle.waitFor({ state: 'hidden' })
  await click('Enable editing')
  await rectangle.waitFor()
  assert.equal(await page.getByLabel('Drawing size').textContent(), '1 shape')
  assert.deepEqual(errors, [])
  console.log(
    'Counter, signals, Radix UI, React Compiler and Excalidraw passed.'
  )
} finally {
  await browser?.close()
  await server.close()
}
