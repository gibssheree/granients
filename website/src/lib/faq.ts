// Questions and answers for the home page. Plain text, no browser APIs: the page shows them, and the
// build puts the same words into the page's structured data (FAQPage), so search engines and AI
// answers can quote what Granients is.

export interface Faq {
  q: string;
  a: string;
}

export function faqs(styles: number, categories: number): Faq[] {
  return [
    {
      q: 'What is Granients?',
      a: `Granients is a free, open-source library of ${styles} animated gradient backgrounds for websites and apps: mesh, aurora, grainy, liquid, glass, chrome, particle, retro, glitch and 3D styles in ${categories} categories. Each one is drawn live in the browser with WebGL2 and takes your own colours.`,
    },
    {
      q: 'How do I add an animated gradient background to my website?',
      a: 'Add one script tag and one element: <generative-gradient preset="gradients/mesh-gradient" colors="#0b1026,#2b59ff,#8fb0ff">, with your content inside it. Or install it with npm i granients and use the React component. Every style page on granients.art has the code ready to copy.',
    },
    {
      q: 'Does it work with React, Vue or Svelte?',
      a: 'Yes. There is a React component, and the custom element works in Vue, Svelte, Astro, Angular, plain HTML and any other framework, including site builders that accept custom code.',
    },
    {
      q: 'Is it free for commercial projects?',
      a: 'Yes. Granients is open source under the MIT License, free for personal and commercial use. There is no account, no API key and no tracking.',
    },
    {
      q: 'Will an animated background slow my site down?',
      a: 'The core is about 115 kB, and each style category downloads only when you use it. Drawing stops when the gradient is scrolled out of view or the tab is hidden, it asks for the low-power GPU, and visitors who prefer reduced motion get a still frame. Without WebGL2 it falls back to CSS.',
    },
    {
      q: 'Can I make a gradient without writing code?',
      a: 'Yes. Granients Studio, free at granients.art/studio, lets you layer styles, animate them with keyframes and export MP4, WebM, GIF, PNG, JPEG, WebP or SVG, or copy the result as CSS, an HTML page, Three.js or GLSL.',
    },
  ];
}
