// The workflow's v* glob is broader than the two release channels.
export function releaseVersion(tag) {
  const match = /^v(\d+)\.(\d+)\.(\d+)(?:-dev\.(\d+))?$/.exec(tag)
  const numbers = match?.slice(1).filter((part) => part !== undefined)
  if (!numbers || numbers.some((part) => part.length > 1 && part.startsWith('0'))) {
    throw new Error('Expected a release tag of the form vX.Y.Z or vX.Y.Z-dev.N')
  }
  if (!numbers.every((part) => Number.isSafeInteger(Number(part)))) {
    throw new Error('Version components must be safe integers')
  }
  return tag.slice(1)
}

export function releaseChannel(tag) {
  return releaseVersion(tag).includes('-dev.') ? 'dev' : 'latest'
}

if (import.meta.main) {
  const tag = process.argv[2]
  console.log(process.argv[3] === '--channel' ? releaseChannel(tag) : releaseVersion(tag))
}
