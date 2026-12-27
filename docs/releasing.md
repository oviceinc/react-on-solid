# Releasing a package

Pushing a tag such as `v1.2.3` starts the [Package workflow](https://github.com/oviceinc/solid-react-compat/actions/workflows/package.yml). A successful run publishes `@oviceinc/solid-react-compat@1.2.3` to **GitHub Packages** at `https://npm.pkg.github.com`. Pushing a tag is the release action. Use a [local tarball](getting-started.md#install-a-local-tarball) to preview a build.

| Event | What runs |
| --- | --- |
| Pull request, merge queue or push to `main` | Run the [lint and test checks](testing.md#check-this-repository) in parallel. No publishing. |
| Push a tag matching `vX.Y.Z` | Set the package version in the runner's checkout, run the same checks and publish the tested tarball. |
| Push another tag starting with `v` | Fail validation before publishing. Tags without the `v` prefix do not start this workflow. |

Each of X, Y and Z must be a nonnegative decimal integer. Use `v0.1.0`, for example. Leading zeros, prerelease suffixes and build metadata are rejected. Leave the development version in both `package.json` and `package-lock.json`. CI runs `npm version` with Git tagging and lifecycle scripts disabled.

## Before tagging

Choose a new version and the reviewed commit you intend to release. In a clean checkout of that commit, run the [local checks](testing.md). You can validate the proposed tag without contacting a registry.

```sh
node scripts/release-version.mjs v1.2.3
npm ci
npm run check
tar -tzf artifacts/package.tgz
```

The first command prints `1.2.3` without changing any files. The local tarball still has the development version. Verify the files you intend to ship are present.

## Publish and verify

Once ready to publish, create the tag on the reviewed commit and push **only that tag**. Replace the example version below with the chosen release.

```sh
git tag v1.2.3 HEAD
git push origin refs/tags/v1.2.3
```

1. Open **Actions → Package** and find the run for the tag. Both `lint` and `test` must pass. These jobs have read-only repository access. The `test` job builds, exercises and uploads the tarball.
2. The `publish` job downloads that run's tested `package.tgz` and verifies its name, version and registry. It publishes the same archive with lifecycle scripts disabled. Only this job has `packages: write`, and only the publish step receives `NODE_AUTH_TOKEN` from the workflow's `GITHUB_TOKEN`.
3. Check the package version and access settings in GitHub. Follow the [consumer setup](getting-started.md#install-a-tagged-release) in a clean project and try `npm install @oviceinc/solid-react-compat@1.2.3`.

If the publish step fails, check whether GitHub already lists the version before retrying. For a permission error, verify the organization allows package creation and this repository has write access to the package. See [GitHub's npm registry guide](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry). If the code needs a fix, review the change and use a fresh version and tag.
