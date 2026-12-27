// Accept only stable npm versions. The workflow's v* glob also matches
// prereleases and unrelated tags such as "vendor".
export function releaseVersion(tag) {
  const parts = tag?.startsWith('v') ? tag.slice(1).split('.') : []
  if (
    parts.length !== 3 ||
    !parts.every((part) => /^(0|[1-9]\d*)$/.test(part))
  ) {
    throw new Error('Expected a release tag of the form vX.Y.Z')
  }
  if (!parts.every((part) => Number.isSafeInteger(Number(part)))) {
    throw new Error('Version components must be safe integers')
  }
  return parts.join('.')
}

if (import.meta.main) {
  console.log(releaseVersion(process.argv[2]))
}
