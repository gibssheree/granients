import { definePlayground } from '@/engine/playground';

/** The four shader-playground renderers. Each library entry gives one of them its own starting code. */
export const generators = [
  definePlayground('shader.image', 'Fragment shader', { mode: 'image' }),
  definePlayground('shader.effect', 'Effect shader', { mode: 'effect' }),
  definePlayground('shader.feedback', 'Feedback shader', { mode: 'feedback' }),
  definePlayground('shader.vertex', 'Vertex shader', { mode: 'vertex' }),
];
