import type { GradientController, GradientOptions, SnapshotOptions } from './index.js';

/**
 * `<generative-gradient preset="gradients/aurora-gradient" colors="#0f2027,#2c5364,#7de2d1">`
 *
 * Attributes: `preset`, `colors` (comma separated), `effects` (comma separated), `seed`, `speed`,
 * `paused`, `time`, `duration`, `background`, `transparent`, `quality`, `fps`, `interactive="false"`,
 * `reduced-motion="ignore"`, `gpu`, `params` (JSON). Its children are shown on top of the gradient.
 * Fires `gradient-error` with `detail.message` when a style cannot be drawn.
 */
export declare class GenerativeGradientElement extends HTMLElement {
  /** Options set as properties (arrays and objects), merged over the attributes. */
  options: GradientOptions;
  colors: string[] | undefined;
  effects: string[] | undefined;
  params: GradientOptions['params'];
  readonly controller: GradientController | null;
  readonly ready: Promise<void>;
  play(): void;
  pause(): void;
  snapshot(options?: SnapshotOptions): Promise<Blob>;
}

declare global {
  interface HTMLElementTagNameMap {
    'generative-gradient': GenerativeGradientElement;
  }
}
