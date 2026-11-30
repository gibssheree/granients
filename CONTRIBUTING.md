# Contributing to Granients

Thanks for wanting to help. Bug reports, style ideas, documentation fixes and new styles are all welcome, and you don't need to be a shader expert to make a difference.

By taking part, you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug.** [Open an issue](https://github.com/gibssheree/granients/issues/new/choose) with the style id, your browser and what you expected to see. A screenshot or a short screen recording helps a lot.
- **Suggest a style or a feature.** Open an issue and describe what it should look like. A reference image is perfect.
- **Improve the docs.** The README, the website's docs page (`website/src/pages/Docs.tsx`) and the skill's API reference (`packages/granients/skill/granients/references/api.md`) can all use fresh eyes.
- **Fix or add a style.** See [Working on styles](#working-on-styles) below.

For anything bigger than a small fix, please open an issue first so we can agree on the approach before you spend time on it.

## Set up

You need Node.js 22 or newer and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/gibssheree/granients.git
cd granients
pnpm install
pnpm --dir website install
pnpm build:lib     # builds the package, which the website imports
```

Then start whichever part you are working on:

```bash
pnpm dev           # Generative Studio, http://127.0.0.1:5183
pnpm site:dev      # the website, http://127.0.0.1:5191
```

## How the code is organised

| Folder | What lives there |
|---|---|
| `src/engine/` | The renderer contract, compositor and shared helpers (shaders, particles, simulations, Three.js scenes) |
| `src/packs/<category>/` | One folder per category: its library entries (`manifest.ts`) and renderers |
| `src/catalog/spec.ts` | The fixed list of style names and ids |
| `src/app/`, `src/ui/`, `src/state/`, `src/export/` | The studio's interface, controls, document store and exporters |
| `packages/granients/` | The npm package: entry points, types, CLI, Claude skill and build scripts |
| `website/` | The website (React, Vite, Tailwind) |

The package is built from the studio's engine and packs, so a change to a style shows up in the studio, the package and the website.

## Working on styles

1. Read [`src/packs/README.md`](src/packs/README.md). It explains how a style is defined and points to a working example of every kind (shader, effect, multi-pass, raymarched 3D, Three.js, simulation, particles and vector).
2. Build and tune it in the studio with `pnpm dev`.
3. Check it with the automated QA, which renders it in headless Chrome and tests that it compiles, isn't blank, animates when it says it does, loops cleanly and releases its GPU resources:

   ```bash
   pnpm qa --pack liquid              # one category
   pnpm qa --entry liquid/lava-lamp   # one style, with large frames to inspect
   ```

   QA also writes a contact sheet to `qa-out/`. Please look at it: no automated check can tell whether something looks good.
4. Run `pnpm build:lib`. This regenerates the style catalogue and the skill's style reference, and fails if the docs name a style that does not exist.
5. To give the style a thumbnail on the website, render it with `website/scripts/render.html` (see the comments in that file).

Keep styles kind to laptops: they should hold 60 fps on an ordinary laptop's integrated GPU at the default quality.

## Before you open a pull request

Run the same checks as CI:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm build:lib
pnpm exec tsc -p website --noEmit
pnpm site:build
```

Then:

- Keep each pull request to one change. Several small ones are easier to review than one large one.
- Say what changed and why. For anything visual, include a screenshot or a short recording.
- Match the style of the code around you. Comments should explain why, not what.
- Update the docs if you change behaviour or add an option.
- Add a line to [CHANGELOG.md](CHANGELOG.md) under **Unreleased** if users will notice the change.

## Commit messages

Write a short summary in the imperative, like `Fix banding in the sunset gradient` or `Add a reduced-motion still to lava lamp`. Add a body if the reason isn't obvious.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE), the same as the rest of the project.
