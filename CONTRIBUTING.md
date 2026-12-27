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
2. For a runtime fix, add a regression test under `src/`. The test suite runs it against both Solid builds. For a change to package exports or compiler integration, cover the installed package in `tests/`.
3. Open a pull request against `main`. Describe what changes for users and how you tested it. Keep the development version in the manifest and lockfile. Maintainers handle [release tags](docs/releasing.md).

GitHub requests review from the [code owners](.github/CODEOWNERS). Both `lint` and `test` must pass.
