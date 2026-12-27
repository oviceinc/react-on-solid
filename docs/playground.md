# Interactive playground

[Open the hosted playground](https://oviceinc.github.io/solid-react-compat/) once Pages is enabled. The same five examples run locally from the [source repository](https://github.com/oviceinc/solid-react-compat/tree/main/playground) with Node.js 24. The demo uses a local link to the checkout and public dependencies. No GitHub Packages token is required.

```sh
npm ci
npm run build
npm ci --prefix playground
npm run build --prefix playground
npm run preview --prefix playground
```

Open the local URL printed by Vite. For a quick tour, try these interactions.

1. Increment the counter twice, then decrement once. The React hook remembers state across events.
2. Change the step slider, add the new step and change it again. The step belongs to Solid and the running total belongs to the wrapped component.
3. Pick a new accent in the Radix popover. A portaled React menu calls back into the Solid parent.
4. Update the parent without changing the child input. Compare the two commit counts, then change the child input. See the [compiler configuration](compiler.md).
5. Load the whiteboard, draw a shape, then undo it. The editor downloads on demand. See the [reproducible benchmark](excalidraw.md).

![The playground after two parent updates. The compiled child has committed once and the uncompiled child three times.](https://raw.githubusercontent.com/oviceinc/solid-react-compat/main/.github/assets/playground.png)

To edit the demo, run `npm run dev --prefix playground` after building the package. To check the built site in Chrome, run `npm run smoke --prefix playground`. The [deployment workflow](https://github.com/oviceinc/solid-react-compat/actions/workflows/playground.yml) runs this check before uploading static files.
