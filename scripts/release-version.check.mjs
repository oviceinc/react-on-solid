import assert from 'node:assert/strict'
import test from 'node:test'
import { releaseVersion, releaseChannel } from './release-version.mjs'

test('uses exactly the stable version from the tag', () => {
  for (const version of ['0.0.0', '0.1.0', '10.12.345']) {
    assert.equal(releaseVersion('v' + version), version)
    assert.equal(releaseChannel('v' + version), 'latest')
  }
})

test('only explicit numbered dev tags select the dev channel', () => {
  for (const version of ['0.1.2-dev.0', '1.0.0-dev.1', '10.12.345-dev.123']) {
    assert.equal(releaseVersion('v' + version), version)
    assert.equal(releaseChannel('v' + version), 'dev')
  }
})

test('rejects malformed tags, other prereleases and unsafe npm versions', () => {
  for (const tag of [
    undefined,
    'vendor',
    '1.2.3',
    'v1',
    'v1.2',
    'v1.2.3.4',
    'v01.2.3',
    'v1.02.3',
    'v1.2.03',
    'v1.2.3-beta',
    'v1.2.3-dev',
    'v1.2.3-dev.01',
    'v1.2.3-dev.-1',
    'v1.2.3-dev.1.extra',
    'v1.2.3-dev.1+meta',
    'v1.2.3-dev.9007199254740992',
    'v1.2.3-dev.1\n',
    'v1.2.3+build',
    'v1.2.3\n',
    'v1.2.3$(echo)',
    'v1.2.9007199254740992'
  ]) {
    assert.throws(() => releaseChannel(tag))
    assert.throws(
      () => releaseVersion(tag),
      /release tag|safe integers/,
      String(tag)
    )
  }
})
