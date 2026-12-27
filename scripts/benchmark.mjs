import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cpus, platform, arch } from 'node:os'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'
import { build, preview, version as vite } from 'vite'
import { solidReactCompat } from '../vite.mjs'

const root = 'benchmark'
const rounds = Number(process.env.ROUNDS ?? 20)
assert.ok(Number.isSafeInteger(rounds) && rounds > 0 && rounds % 2 === 0)
const read = (path) => JSON.parse(readFileSync(root + '/' + path, 'utf8'))
const dependencies = read('package.json').dependencies
for (const [name, version] of Object.entries(dependencies)) {
  assert.equal(read('node_modules/' + name + '/package.json').version, version)
}

async function prepare(name, plugins) {
  const config = {
    root,
    configFile: false,
    logLevel: 'error',
    plugins,
    define: { 'process.env.IS_PREACT': false },
    build: { outDir: 'dist/' + name }
  }
  const { output } = await build(config)
  const chunks = output.filter((chunk) => chunk.type === 'chunk')
  const ids = chunks.flatMap((chunk) => Object.keys(chunk.modules))
  assert.equal(
    ids.some((id) => id.includes('/node_modules/react-dom/')),
    name === 'react'
  )
  assert.equal(
    ids.some((id) => id.endsWith('/dist/compat/dom.js')),
    name === 'solid'
  )
  // Count static JS only. Exclude dynamic language packs, fonts and styles.
  const initial = new Set()
  function visit(chunk) {
    if (initial.has(chunk)) return
    initial.add(chunk)
    for (const file of chunk.imports)
      visit(chunks.find((item) => item.fileName === file))
  }
  visit(chunks.find((chunk) => chunk.isEntry))
  const gzipBytes = [...initial].reduce(
    (size, chunk) => size + gzipSync(chunk.code, { level: 9 }).length,
    0
  )
  const server = await preview({
    ...config,
    preview: { host: '127.0.0.1', port: 0 }
  })
  return { name, server, gzipBytes, samples: [] }
}

async function run(browser, target) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
    deviceScaleFactor: 1
  })
  try {
    const url = target.server.resolvedUrls.local[0]
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort()
    )
    await page.goto(url)
    const sample = await page.evaluate(() =>
      Promise.race([
        window.measure(),
        new Promise((_, reject) =>
          setTimeout(() => reject(Error('Editor timeout')), 25000)
        )
      ])
    )
    // Collect after all timed interactions so forcing GC cannot stall them.
    const session = await page.context().newCDPSession(page)
    await session.send('HeapProfiler.collectGarbage')
    const { usedSize } = await session.send('Runtime.getHeapUsage')
    await page.evaluate(() => window.disposeEditor())
    assert.deepEqual(errors, [])
    return { ...sample, heapBytes: usedSize }
  } finally {
    await page.close()
  }
}

const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b)
  const half = sorted.length / 2
  return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2
}
const targets = []
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' }
)
try {
  targets.push(await prepare('react', []))
  targets.push(await prepare('solid', [solidReactCompat()]))
  console.log({
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
    browser: browser.version(),
    vite,
    dependencies
  })
  for (let round = 0; round <= rounds; round++) {
    for (const target of round % 2 ? targets : targets.toReversed()) {
      const sample = await run(browser, target)
      if (round) target.samples.push(sample)
    }
  }
  for (const { name, gzipBytes, samples } of targets) {
    const summary = {}
    for (const key of [
      'mount',
      'updates',
      'single',
      'tool',
      'zoom',
      'mode',
      'heapBytes'
    ]) {
      summary[key] = median(
        samples.map((s) => (Array.isArray(s[key]) ? median(s[key]) : s[key]))
      )
    }
    console.log(
      JSON.stringify({ name, gzipBytes, summary, samples }, (_, value) =>
        typeof value === 'number' ? Number(value.toFixed(3)) : value
      )
    )
  }
} finally {
  await browser.close()
  for (const target of targets) await target.server.close()
}
