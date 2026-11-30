# Granients

![Granients: add moving gradients to anything you build](assets/cover.jpg)

Granients gives Claude 352 animated gradient and generative styles for websites and apps. They include mesh, aurora, grainy, liquid, glass, chrome, neon, particles, noise, retro, glitch and 3D. Ask for a background in your own words. Claude picks a style that fits the mood, recolours it with your brand colours and writes the code for your project.

You can browse every style at [granients.art](https://granients.art).

## Install

On claude.ai, in the Claude app and in Cowork, add Granients under **Customize > Plugins**.

In Claude Code:

```
/plugin install granients --marketplace gibssheree/granients
```

## Use it

Ask the way you would ask a designer, for example:

- "Add an animated aurora background behind the hero, in our colours #0b1026 and #2b59ff."
- "Make me a landing page with a warm, grainy gradient."
- "Give this React card a calm liquid gradient that doesn't distract from the text."

Claude suggests a main style and one or two alternatives by name. It keeps your text readable and the page light. Then it writes one of these:

- a `<generative-gradient>` tag with a script link, for plain HTML and for artifacts in Claude
- the `<Gradient>` component, for React and Next.js
- the same tag after `npm install granients`, for Vue, Svelte, Astro and other frameworks
- `createGradient()`, for full control from JavaScript

Every gradient pauses when it is off screen, caps its frame rate and asks for the low-power graphics chip. It shows a still frame to people who turn on reduced motion in their system settings.

## What it runs and sends

This plugin is one skill: written instructions and two reference files. It has no connectors, hooks, commands or scripts. It runs nothing when you install it, and it sends no data anywhere.

The code that Claude writes uses the open-source [granients](https://www.npmjs.com/package/granients) library (MIT). That library is installed from the npm registry, or loaded from cdn.jsdelivr.net when you use the script tag. It runs in the browser of whoever views your page and draws with WebGL2. It fetches only its own code files and makes no other network requests. When Claude has a terminal, as in Claude Code, it may run `npx granients@1.0.0 list` to search the styles, which downloads that same package from npm.

## Licence

MIT. Made by [gilbertsambow](https://gilbertsambow.com). The source code is at [github.com/gibssheree/granients](https://github.com/gibssheree/granients).
