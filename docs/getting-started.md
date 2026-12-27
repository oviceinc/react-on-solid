# Add react-on-solid to an app

Use Node.js 24 and npm. To run the bundled example, `npm ci` and `npm run dev` from the repository root are enough. The steps below install the package in a separate Vite app.

## Choose a release channel

Install the stable release from [npm](https://www.npmjs.com/package/@oviceinc/react-on-solid). No GitHub token is needed for the public registry.

```sh
npm install @oviceinc/react-on-solid
```

The default tag is `latest`. To try a development build when one is available, use `npm install @oviceinc/react-on-solid@dev`. Check the available channels with `npm view @oviceinc/react-on-solid dist-tags`.

If `npm config get @oviceinc:registry` points to GitHub Packages, this project uses the [GitHub Packages setup](#install-a-tagged-release). To test the public release, use a project and npm configuration without that override. You can also [install a local tarball](#install-a-local-tarball).

## Install a local tarball

This path works without registry access to the adapter. Run these commands in a checkout of this repository.

```sh
npm ci
npm pack
```

The `prepack` script builds the JavaScript and declarations. Copy the path of the resulting `.tgz`. In the **consumer app**, install that file, substituting its actual path.

```sh
npm install /absolute/path/to/oviceinc-react-on-solid-0.0.0-development.tgz
```

A tarball exercises the same entry points as an installed release. Rebuild and reinstall it to test changes. Keep machine-specific file paths out of a shared lockfile.

## Install a tagged release

For projects configured to use GitHub Packages, install a [tagged release](releasing.md) from that registry. Your GitHub account needs read access to the package. For local installs, use a [classic personal access token with `read:packages`](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry#installing-a-package) supplied as `NODE_AUTH_TOKEN` by your credential manager.

Add the following to the consuming project's `.npmrc`. Keep the environment placeholder literal and keep the token value out of source control. The scope mapping applies to all `@oviceinc` packages in this project.

```ini
@oviceinc:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```sh
npm install @oviceinc/react-on-solid
```

For a registry access error, check that a release exists, the scope resolves to GitHub Packages and your account has package access. See [npm configuration](https://docs.npmjs.com/cli/v11/configuring-npm/npmrc/) for environment interpolation.

## Set up Vite and TypeScript

Use the versions in the [package manifest](../package.json) as the reference. These commands fill in dependencies for a new app. Keep an existing app's compatible versions and TypeScript settings.

```sh
npm install solid-js@^1.9.21
npm install -D vite@8 vite-plugin-solid@^2.11.17 typescript @types/node@24 @types/react@19
```

Use ESM for the Vite config. Set `"type": "module"` in the consumer's `package.json` or name the config `vite.config.mts`. For plain `.tsx` files, use React automatic JSX by default. Put the Solid pragma on the first line of native Solid files. The pragma lets TypeScript select Solid's JSX types and tells the Vite plugin to run the Solid transform.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "types": ["vite/client", "node"],
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "vite.config.ts"]
}
```

If an existing app sets `jsxImportSource` to `solid-js` globally, check that React files still target the React JSX runtime. A single default for all files can transform a library component with the wrong runtime.

### Mixed app configuration

If you own React components or hooks, [configure React Compiler](compiler.md) and run the [mixed example](../example/). Preserve compiler coverage for code in shared workspace packages too.

### Library-only configuration

For a Solid app consuming prebuilt React libraries, put the following in `vite.config.ts`. The plugin integrates `vite-plugin-solid`. Registering a second Solid transform can compile the React files as Solid.

```ts
import { defineConfig } from 'vite'
import { reactOnSolid } from '@oviceinc/react-on-solid/vite'

export default defineConfig({
  plugins: [reactOnSolid()]
})
```

The [Excalidraw example](excalidraw.md) shows how to mount an editor with this configuration. If you still have application-owned React source, keep the compiler pass from the mixed configuration.

## Check the integration

For a new app, add these elements to the body of `index.html`.

```html
<div id="app"></div>
<script type="module" src="/src/main.tsx"></script>
```

Try the [mixed app](compiler.md) or [whiteboard](excalidraw.md) in `src/main.tsx`. Run the following commands from the app root.

```sh
npx tsc --noEmit
npx vite build
npx vite preview
```

Open the preview URL. Exercise a component update, then navigate away and back. Verify that each interaction runs once. For issues with imports, providers or duplicate state, start with [runtime troubleshooting](runtime.md#troubleshooting).
