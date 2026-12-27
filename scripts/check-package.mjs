import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { build, createServer, preview } from 'vite'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const artifacts = resolve('artifacts')
const tarball = join(artifacts, 'package.tgz')
mkdirSync(artifacts, { recursive: true })
// Keep the consumer outside the checkout so it cannot resolve our React baseline.
const root = mkdtempSync(join(tmpdir(), 'solid-react-compat-consumer-'))
const reactPackages = ['react', 'react-dom']

// Use the same npm executable and cache as the caller.
function npm(args, cwd) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    stdio: 'inherit'
  })
}

async function checkPage(browser, server) {
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.goto(server.resolvedUrls.local[0])
    await page.getByText('Editing · 1 visible', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Toggle mode' }).click()
    await page.getByText('Viewing · 1 visible', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add layer' }).click()
    await page.getByText('Viewing · 2 visible', { exact: true }).waitFor()
    assert.deepEqual(errors, [])
    await page.close()
  } finally {
    await server.close()
  }
}

try {
  npm(['pack', '--pack-destination', artifacts, '--silent'])
  const filename =
    pkg.name.replace('@', '').replace('/', '-') + '-' + pkg.version + '.tgz'
  renameSync(join(artifacts, filename), tarball)
  // Reuse the locked tooling. npm may need public metadata to validate
  // the peer ranges even if npm ci already cached all of the tarballs.
  copyFileSync('package-lock.json', join(root, 'package-lock.json'))
  const devDependencies = { ...pkg.devDependencies }
  for (const name of [
    ...reactPackages,
    '@types/react-dom',
    '@vitest/coverage-v8'
  ])
    delete devDependencies[name]
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      devDependencies,
      overrides: pkg.overrides
    })
  )
  npm(
    [
      'install',
      '--prefer-offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--no-save',
      tarball
    ],
    root
  )

  const installed = join(root, 'node_modules', pkg.name)
  const manifest = JSON.parse(
    readFileSync(join(installed, 'package.json'), 'utf8')
  )
  const consumer = createRequire(join(installed, 'package.json'))
  for (const name of reactPackages) {
    for (const field of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies'
    ])
      assert.ok(
        !Object.hasOwn(manifest[field] ?? {}, name),
        name + ' in ' + field
      )
    assert.throws(() => consumer.resolve(name), { code: 'MODULE_NOT_FOUND' })
  }
  assert.equal(manifest.license, 'MIT')
  assert.equal(
    readFileSync(join(installed, 'LICENSE'), 'utf8'),
    readFileSync('LICENSE', 'utf8')
  )
  for (const entry of Object.values(pkg.exports)) {
    for (const file of Object.values(entry)) {
      assert.ok(existsSync(join(installed, file)), 'Missing export ' + file)
    }
  }
  cpSync(join(installed, 'example'), root, { recursive: true })
  copyFileSync('tests/consumer.spec.tsx', join(root, 'src/consumer.spec.tsx'))
  for (const name of ['aliases.config.ts', 'aliases.test.mjs']) {
    copyFileSync(join('tests', name), join(root, name))
  }
  execFileSync('tsc', ['--noEmit', '--skipLibCheck', 'false'], {
    cwd: root,
    stdio: 'inherit'
  })
  execFileSync(
    'vitest',
    ['run', 'consumer.spec.tsx', '--environment', 'happy-dom'],
    { cwd: root, stdio: 'inherit' }
  )

  execFileSync('vitest', ['run', '--config', 'aliases.config.ts'], {
    cwd: root,
    stdio: 'inherit'
  })

  const config = { root, logLevel: 'warn' }
  const result = await build(config)
  const modules = result.output.flatMap((chunk) =>
    Object.keys(chunk.modules ?? {})
  )
  for (const path of ['dist/compat/compiler-runtime.js', 'dist/web.js']) {
    assert.ok(
      modules.some((id) => id.includes(pkg.name + '/' + path)),
      'Expected ' + path
    )
  }
  const browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' }
  )
  try {
    const listen = { host: '127.0.0.1', port: 0 }
    await checkPage(browser, await preview({ ...config, preview: listen }))
    const server = await createServer({ ...config, server: listen })
    await checkPage(browser, await server.listen())
    console.log(
      'Installed package passed the production and development browser checks.'
    )
  } finally {
    await browser.close()
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
