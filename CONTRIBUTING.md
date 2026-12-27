# Contributing to solid-react-compat

For a compatibility bug, include a minimal component, the expected behavior, the observed behavior and your Node.js, SolidJS and Vite versions. Remove credentials, private package contents and customer data from examples and logs.

## Run the checks

Use Node.js 24, npm and Chrome. Set `CHROME_PATH` if you use another Chromium executable. The main tests and example work without access to GitHub Packages.

```sh
npm ci
npm run dev
```

Stop the development server when you finish trying the example. Run the same checks as CI before opening a pull request.

```sh
npm run check
```

See [Testing](docs/testing.md#check-this-repository) to run an individual check. The [Excalidraw benchmark](docs/excalidraw.md#reproduce-the-benchmark) and [playground](docs/playground.md) use public dependencies and separate lockfiles.

## Open a pull request

1. Create a branch in your fork or in this repository if you have write access.
2. For behavior shared with React DOM, add a [comparison test](docs/testing.md#compare-behavior-with-react-dom) under `tests/parity/`. Put Solid-specific regression tests under `src/` so they run against both Solid builds. For a change to package exports or compiler integration, cover the installed package in `tests/`.
3. Open a pull request against `main`. Describe what changes for users and how you tested it. Keep the development version in the manifest and lockfile. Maintainers handle [release tags](docs/releasing.md).

The main branch requires verified commit signatures, a pull request and successful `lint` and `test` checks. Request a [code owner](.github/CODEOWNERS) review. New commits that change the diff require fresh approval. The code owner exception applies only to the review requirement.

## Updating dependencies

Review the overrides in the root, playground and benchmark manifests when upgrading dependencies. Keep each lockfile in sync with its manifest. Run the benchmark separately when changing its dependencies.
