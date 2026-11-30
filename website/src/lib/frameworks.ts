import { CDN } from './site';
import type { CodeTab } from '../components/CodeBlock';

export const FRAMEWORKS: CodeTab[] = [
  {
    key: 'react',
    label: 'React',
    lang: 'tsx',
    code: `// npm i granients
import { Gradient } from 'granients/react';

export function Hero() {
  return (
    <Gradient
      preset="gradients/mesh-gradient"
      colors={['#ff5f6d', '#ffc371', '#3ad1c9']}
      style={{ height: '70vh' }}
    >
      <h1>Your headline</h1>
    </Gradient>
  );
}`,
  },
  {
    key: 'vue',
    label: 'Vue',
    lang: 'vue',
    code: `<!-- Hero.vue -->
<script setup>
import 'granients/element';
</script>

<template>
  <generative-gradient preset="gradients/aurora-gradient" style="height: 70vh">
    <h1>Your headline</h1>
  </generative-gradient>
</template>

<!-- vite.config.js: vue({ template: { compilerOptions: {
  isCustomElement: (tag) => tag === 'generative-gradient' } } }) -->`,
  },
  {
    key: 'svelte',
    label: 'Svelte',
    lang: 'svelte',
    code: `<script>
  import 'granients/element';
</script>

<generative-gradient preset="liquid/lava-lamp" colors="#ff3d00,#ffb300" speed="0.6" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>`,
  },
  {
    key: 'astro',
    label: 'Astro',
    lang: 'astro',
    code: `<generative-gradient preset="gradients/grainy-gradient" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>

<script>
  import 'granients/element';
</script>`,
  },
  {
    key: 'angular',
    label: 'Angular',
    lang: 'ts',
    code: `import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import 'granients/element';

@Component({
  selector: 'app-hero',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: \`
    <generative-gradient preset="gradients/fluid-gradient" style="height: 70vh; display: block">
      <h1>Your headline</h1>
    </generative-gradient>
  \`,
})
export class HeroComponent {}`,
  },
  {
    key: 'html',
    label: 'HTML',
    lang: 'html',
    code: `<script type="module" src="${CDN}"></script>

<generative-gradient preset="gradients/aurora-gradient" colors="#0b1026,#2b59ff,#19f5a0" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>`,
  },
  {
    key: 'js',
    label: 'JavaScript',
    lang: 'js',
    code: `import { createGradient } from 'granients';

const gradient = createGradient(document.querySelector('#hero'), {
  preset: 'gradients/fluid-gradient',
});

gradient.update({ colors: ['#0f2027', '#2c5364', '#7de2d1'] });
const png = await gradient.snapshot({ width: 2400 }); // a Blob
gradient.destroy();`,
  },
];
