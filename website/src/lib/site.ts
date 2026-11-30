// Small constants for the page shell. Kept apart from the catalogue so the first load stays light;
// the counts are read from the package's styles.json at build time (see vite.config.ts).

export const VERSION = '0.1.0';
export const CDN = `https://cdn.jsdelivr.net/npm/granients@${VERSION}/dist/element.js`;
export const INSTALL = 'npm i granients';
export const NPM_URL = 'https://www.npmjs.com/package/granients';
export const REPO_URL = 'https://github.com/gibssheree/granients';
export const SKILL_ZIP = '/granients-skill.zip';

export const STYLE_COUNT: number = __STYLE_COUNT__;
export const CATEGORY_COUNT: number = __CATEGORY_COUNT__;

/** The still rendered by `website/scripts/render.html` with the package's own `snapshot()`. */
export const thumb = (id: string) => `/styles/${id.replace('/', '-')}.webp`;

export const styleHref = (id: string) => `/styles/${id}`;
