// Page titles and descriptions. Used in the browser (on navigation) and by the build, which writes
// a static HTML file for every page with these in its <head>. No browser APIs here.

export interface PageMeta {
  title: string;
  description: string;
  image?: string;
}

const NAME = 'Granients';

export function pageMeta(styles: number, categories: number) {
  return {
    home: {
      title: `${NAME} · Live gradients for the web`,
      description: `${styles} animated gradients for websites and apps, drawn live with WebGL2. Add one with an HTML tag or a React component.`,
    },
    styles: {
      title: `All ${styles} styles · ${NAME}`,
      description: `Browse ${styles} live styles in ${categories} categories: mesh, aurora, liquid, grain, glass, particles, retro and more.`,
    },
    playground: {
      title: `Playground · ${NAME}`,
      description: `Try any of the ${styles} styles live, set your own colours and copy the code.`,
    },
    docs: {
      title: `Docs · ${NAME}`,
      description: 'Install, options, the element, React, JavaScript, snapshots, performance and the Claude skill.',
    },
    privacy: {
      title: `Privacy policy · ${NAME}`,
      description: 'No cookies, no analytics, no tracking. What the server logs, and the rights you have.',
    },
    terms: {
      title: `Terms of use · ${NAME}`,
      description: 'The terms for using this website. The package itself is under the MIT License.',
    },
    license: {
      title: `License · ${NAME}`,
      description: 'Granients is open source under the MIT License, free for personal and commercial use.',
    },
    notFound: {
      title: `Not found · ${NAME}`,
      description: 'There is no page here.',
    },
  } satisfies Record<string, PageMeta>;
}

export function styleMeta(s: { id: string; name: string; description: string; categoryTitle: string }): PageMeta {
  return {
    title: `${s.name} · ${s.categoryTitle} · ${NAME}`,
    description: `${s.description} Part of ${NAME}: copy the code and use it on your site.`,
    image: `/styles/${s.id.replace('/', '-')}.webp`,
  };
}
