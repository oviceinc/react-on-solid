# Interactive playground

[Try five examples](https://oviceinc.github.io/react-on-solid/) in one SolidJS page. The [Vite configuration](vite.config.ts) redirects React imports to the local compatibility package and runs React Compiler on [the app’s React components](src/react). The [Solid host](src/main.tsx) uses `fromReact` to mount them.

## Run locally

From the repository root, use Node.js 24 and npm. The playground has a separate lockfile. Its `file:..` dependency points to the package built in the second step.

```sh
npm ci
npm run build
npm ci --prefix playground
npm run dev --prefix playground
```

Open the URL Vite prints. After editing the compatibility package, rebuild it from the root and restart Vite with `npm run dev --prefix playground -- --force`.

## Try each interaction

| Example | What to try |
| --- | --- |
| [Counter](src/react/Examples.tsx) | Click + and − to exercise React’s `useState`. |
| [Shared state](src/main.tsx) | Add 3, move the slider one step right, then add 4. The Solid prop changes while the React total persists and reaches 7. |
| [Radix UI](src/react/Examples.tsx) | Open the popover and choose a color. The selection in a React portal updates the Solid page. |
| [React Compiler](src/react/Compiler.tsx) | Click **Update parents**, then **Change input**. The two child render counts go from 1/1 to 1/2 to 2/3. |
| [Excalidraw](src/Board.tsx) | Load the editor, draw a shape, switch to **View only**, then resume editing. Refreshing the page clears the drawing. |

The compiler example compares two parents side by side. One uses React Compiler’s default behavior. The other opts out with `'use no memo'`. Both render the same child. A layout effect counts committed renders without scheduling another update. Use these counts to check reuse in this example.

## Check the production build

```sh
npm run build --prefix playground
npm run smoke --prefix playground
npm run preview --prefix playground
```

The build type-checks the demo and runs the plugin’s [bundle check](../docs/runtime.md#bundle-check). npm may install React as a peer dependency of the libraries. The Vite plugin checks the actual output chunks for React runtime modules.

The [smoke test](smoke.mjs) launches Chrome, serves the build under a project subpath and exercises all five examples, including drawing on the canvas. Set `CHROME_PATH` to use another Chromium executable.

Only `playground/dist/` is needed for static hosting. The [upstream Excalidraw package](https://www.npmjs.com/package/@excalidraw/excalidraw) and its styles load when requested. The build copies its fonts to `dist/fonts/` so the editor can request them from this site.
