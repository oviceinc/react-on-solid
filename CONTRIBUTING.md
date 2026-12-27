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

See [Testing](docs/testing.md#check-this-repository) to run an individual check. The [Excalidraw benchmark](docs/excalidraw.md#reproduce-the-benchmark) is optional and requires separate package access.

## Open a pull request

1. Create a branch in your fork or in this repository if you have write access.
2. For behavior shared with React DOM, add a [comparison test](docs/testing.md#compare-behavior-with-react-dom) under `tests/parity/`. Put Solid-specific regression tests under `src/` so they run against both Solid builds. For a change to package exports or compiler integration, cover the installed package in `tests/`.
3. Open a pull request against `main`. Describe what changes for users and how you tested it. Keep the development version in the manifest and lockfile. Maintainers handle [release tags](docs/releasing.md).

The [main branch rules](https://github.com/oviceinc/solid-react-compat/rules/30597993) require a pull request and successful `lint` and `test` checks for everyone. The [review rule](https://github.com/oviceinc/solid-react-compat/rules/30603507) requires approval from a [code owner](.github/CODEOWNERS). New commits that change the diff require fresh approval. Only @satoren and @haseqp can bypass the review requirement when merging a pull request. Keep the review rule's user list in sync with CODEOWNERS.

## Updating dependencies

The root manifest overrides `parse5` for the Solid JSX build tool. The benchmark manifest overrides the editor's pins for `lodash` and `nanoid`. These overrides affect local npm resolution only. Excalidraw also ships prebuilt copies inside its own distribution. Updating those requires a new editor build.

Revisit these overrides when upgrading their parent packages. Keep both lockfiles in sync with their respective manifests. Run the benchmark separately when changing its dependencies.
