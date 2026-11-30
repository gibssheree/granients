# Changelog

All notable changes to the `granients` package are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - not yet published

The first release.

### Added

- **352 styles in 16 categories**: mesh, aurora, grainy, liquid, glass, chrome, neon, particles, noise, waves, retro, glitch, nature, typography, 3D and full art directions, all designed in Generative Studio.
- **Three ways to use it**: the `<generative-gradient>` element for any framework or plain HTML, `<Gradient>` for React and Next.js, and `createGradient()` for full control.
- **Make any style yours**: recolour it with `colors`, add effects such as film grain on top, and set speed, seed and loop length.
- **Still images at any size** with `snapshot()`, for social cards, email headers and posters.
- **Kind to laptops**: draws only while on screen and in a visible tab, caps at 60 fps and limits canvas size, asks for the low-power GPU, shows a still frame for reduced motion, and falls back to a CSS gradient without WebGL2.
- **Small to start**: no dependencies, about 115 kB gzipped for the core, and each category's code loads the first time one of its styles is used.
- **Command line**: `npx granients list | show | snippet | skill`.
- **Claude skill**: `npx granients skill` teaches Claude to choose a style, match brand colours and write the code. For claude.ai, upload `granients-skill.zip`.

### Known limits

- Each live gradient uses its own WebGL context, and browsers allow about 16 per page.
- Three.js is bundled for the 3D styles, so it isn't shared with a site's own copy.
- The studio's 25 motion behaviours (spin, follow the pointer and so on) are not part of the package.

[Unreleased]: https://github.com/gibssheree/granients/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gibssheree/granients/releases/tag/v0.1.0
