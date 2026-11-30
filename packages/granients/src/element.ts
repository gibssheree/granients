import { createGradient } from './core';
import type { GradientController, GradientOptions, SnapshotOptions } from '../types/index';

const ATTRIBUTES = ['preset', 'colors', 'effects', 'seed', 'speed', 'paused', 'time', 'duration', 'background', 'transparent', 'quality', 'fps', 'interactive', 'reduced-motion', 'gpu', 'params'] as const;

const list = (v: string | null) => (v === null ? undefined : v.split(/[\s,]+/).filter(Boolean));
const num = (v: string | null) => (v === null || v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

const BaseElement: typeof HTMLElement = typeof HTMLElement === 'undefined' ? (class {} as typeof HTMLElement) : HTMLElement;

/** `<generative-gradient preset="gradients/aurora-gradient">`. Its children are shown on top. */
export class GenerativeGradientElement extends BaseElement {
  static observedAttributes = [...ATTRIBUTES];

  private ctl: GradientController | null = null;
  private stage: HTMLDivElement | null = null;
  private props: GradientOptions = {};

  get controller(): GradientController | null {
    return this.ctl;
  }

  get ready(): Promise<void> {
    return this.ctl?.ready ?? Promise.resolve();
  }

  /** Options set from script; merged over the attributes. Every key is present, so a removed attribute resets its option. */
  get options(): GradientOptions {
    const o = this.fromAttributes();
    for (const [k, v] of Object.entries(this.props)) if (v !== undefined) (o as Record<string, unknown>)[k] = v;
    return o;
  }
  set options(value: GradientOptions) {
    this.props = { ...value };
    void this.ctl?.update(this.options);
  }

  get colors() {
    return this.options.colors;
  }
  set colors(value: string[] | undefined) {
    this.options = { ...this.props, colors: value };
  }
  get effects() {
    return this.options.effects;
  }
  set effects(value: string[] | undefined) {
    this.options = { ...this.props, effects: value };
  }
  get params() {
    return this.options.params;
  }
  set params(value: GradientOptions['params']) {
    this.options = { ...this.props, params: value };
  }

  private fromAttributes(): GradientOptions {
    const a = (name: string) => this.getAttribute(name);
    let params: GradientOptions['params'];
    if (a('params')) {
      try {
        params = JSON.parse(a('params')!);
      } catch {
        console.warn('[granients] The params attribute must be JSON, like {"speed":0.4}.');
      }
    }
    const o: GradientOptions = {
      preset: a('preset') ?? undefined,
      colors: list(a('colors')),
      effects: list(a('effects')),
      seed: num(a('seed')),
      speed: num(a('speed')),
      paused: this.hasAttribute('paused') && a('paused') !== 'false',
      time: num(a('time')),
      duration: num(a('duration')),
      background: a('background') ?? undefined,
      transparent: this.hasAttribute('transparent') && a('transparent') !== 'false',
      quality: num(a('quality')),
      fps: num(a('fps')),
      interactive: a('interactive') === 'false' ? false : undefined,
      reducedMotion: a('reduced-motion') === 'ignore' ? 'ignore' : undefined,
      gpu: a('gpu') === 'high-performance' ? 'high-performance' : undefined,
      params,
    };
    return o;
  }

  connectedCallback() {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        :host { display: block; position: relative; overflow: hidden; min-height: 150px; isolation: isolate; }
        :host([hidden]) { display: none; }
        .stage { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
      </style><div class="stage" part="stage"></div><slot></slot>`;
      this.stage = root.querySelector('.stage');
    }
    if (this.ctl) return;
    // A fresh canvas each time: a destroyed one has lost its graphics context for good.
    this.ctl = createGradient(this.stage!, { ...this.options, onError: (message) => this.dispatchEvent(new CustomEvent('gradient-error', { detail: { message }, bubbles: true, composed: true })) }, this);
  }

  disconnectedCallback() {
    // Moving the element fires disconnect then connect: keep the drawing if it comes straight back.
    queueMicrotask(() => {
      if (this.isConnected || !this.ctl) return;
      this.ctl.destroy();
      this.ctl = null;
    });
  }

  attributeChangedCallback() {
    void this.ctl?.update(this.options);
  }

  play() {
    this.ctl?.play();
  }

  pause() {
    this.ctl?.pause();
  }

  snapshot(options?: SnapshotOptions): Promise<Blob> {
    if (!this.ctl) return Promise.reject(new Error('The element is not on the page.'));
    return this.ctl.snapshot(options);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('generative-gradient')) {
  customElements.define('generative-gradient', GenerativeGradientElement);
}
