# Releasing a package

The [Package workflow](https://github.com/oviceinc/solid-react-compat/actions/workflows/package.yml) publishes tagged commits on `main`. Pull requests and ordinary pushes only run checks. Keep `0.0.0-development` in the repository. CI sets the real version before testing.

| Git tag | npm dist-tag | GitHub Release | Install after publication |
| --- | --- | --- | --- |
| `v1.2.3` | `latest` | Stable | `npm install @oviceinc/solid-react-compat` |
| `v1.2.4-dev.1` | `dev` | Prerelease | `npm install @oviceinc/solid-react-compat@dev` |

Use a fresh version for each build. Increase the dev counter within the next planned release, then create a new stable tag after testing. Publishing a dev tag leaves `latest` unchanged. Tag in increasing order within each channel and allow one publication to finish before starting the next. All numeric fields must be safe nonnegative integers with no leading zeros. Other prerelease names and build metadata are rejected.

## Before tagging

1. Merge the reviewed change into `main`. Update the [changelog](https://github.com/oviceinc/solid-react-compat/blob/main/CHANGELOG.md) as part of the release PR.
2. Verify the chosen commit, tag name and channel locally. The commands below use an example development version.
3. Check the archive contents. The local check uses the development version in the checkout.

```sh
git fetch origin main
git merge-base --is-ancestor HEAD origin/main
node scripts/release-version.mjs v1.2.4-dev.1
node scripts/release-version.mjs v1.2.4-dev.1 --channel
npm ci
npm run check
tar -tzf artifacts/package.tgz
```

When ready to publish, sign the tag on the reviewed commit and push only that tag.

```sh
git tag -s v1.2.4-dev.1 -m "Release 1.2.4-dev.1" HEAD
git push origin refs/tags/v1.2.4-dev.1
```

## What CI does

The read-only test job checks the tagged commit's ancestry, version, parity, coverage and installed package. After both `lint` and `test` succeed, `publish` verifies the name, version and registry and sends the tested tarball to GitHub Packages. That registry remains the default in `publishConfig` for existing consumers. Use [the scoped registry setup](getting-started.md#install-a-tagged-release) for those projects.

The release job attaches that archive to a GitHub Release with generated notes. The separate npm job uses the same artifact and only runs when the repository is public and `NPM_PUBLISH` is `true`. Publishing jobs do not check out the repository, run package lifecycle scripts or rebuild the artifact. A GitHub Release alone does not confirm publication to npm.

## First public npm release

1. Confirm that the entire Git history and previously attached assets are cleared for public visibility. Check that the npm account has publish rights to the `@oviceinc` scope. Keep `NPM_PUBLISH` unset.
2. Publish a **stable** tag through the workflow. Download `package.tgz` from the matching GitHub Release. Compare its SHA-256 with the release asset digest. Inspect the manifest and confirm the exact version and package name.
3. From a clean directory, use Node.js 24 and npm 11.5.1 or later. Run `npm config get @oviceinc:registry`. Continue only if it prints `undefined` or the public npm registry. A scoped override in your user configuration takes precedence over `--registry`. Use a separate npm user configuration if needed. Authenticate with npm and check the dry run for `registry.npmjs.org`, public access and the stable version before publishing.

```sh
npm login --registry=https://registry.npmjs.org
npm whoami --registry=https://registry.npmjs.org
tar -xOf package.tgz package/package.json
npm publish ./package.tgz --registry=https://registry.npmjs.org --access public --ignore-scripts --dry-run
npm publish ./package.tgz --registry=https://registry.npmjs.org --access public --ignore-scripts
```

4. In npm package settings, configure [Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions, owner `oviceinc`, repository `solid-react-compat`, workflow filename `package.yml` and environment `npm`. Restrict the GitHub environment to release tags and configure reviewers appropriate for the organization. Protect release tag creation, updates and deletion in the repository rules.
5. Enable the repository variable `NPM_PUBLISH=true` for **subsequent** tags. GitHub-hosted runners exchange an OIDC identity for publishing rights and request provenance. No permanent npm token is needed. Check the package's provenance on npm after the next release. A manual bootstrap does not have this CI provenance.
6. Enable the prepared npm badge in the README once the package page resolves. After switching the repository to public, set the [social preview](https://github.com/oviceinc/solid-react-compat/blob/main/.github/assets/social-preview.png) under repository settings and enable private vulnerability reporting.

## Verify or recover

Check the Actions jobs for each registry and verify the exact version with `npm view @oviceinc/solid-react-compat dist-tags --registry=https://registry.npmjs.org` in a clean directory. Test a clean installation. After a dev release, confirm that the stable tag did not move.

If one destination fails, check the other destinations before retrying. Rerun only the failed job while its tested artifact is available. Never move a published tag or republish an existing version. For a code fix, make a new PR and release a new version.

## Demo hosting

Choose GitHub Actions as the Pages source after the repository is public. Set the repository variable `PAGES_ENABLED=true`, then run the Playground workflow on `main`. The workflow tests production assets in Chrome and uploads only `playground/dist`. Verify the resulting URL before linking it from the repository homepage. Subsequent pushes to `main` refresh the demo.
