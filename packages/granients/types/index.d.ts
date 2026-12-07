/**
 * Granients: 352 animated gradient and generative styles for the web, drawn with WebGL2.
 */

/** A value for one of a style's settings. */
export type ParamValue = number | boolean | string | [number, number] | [number, number][];

export interface GradientOptions {
  /** Style id, such as `gradients/mesh-gradient`. Run `npx granients list` to see them all. Default: `gradients/mesh-gradient`. */
  preset?: string;
  /** Hex colours (`#rrggbb` or `#rgb`) that replace the style's own palette. */
  colors?: string[];
  /** Effect styles drawn on top, such as `textures/film-grain`. */
  effects?: string[];
  /** Changes the random layout. The default seed matches the style's picture in the studio. */
  seed?: number;
  /** Playback speed. 1 is normal, 0.5 is half speed, 0 holds still. Default 1. */
  speed?: number;
  /** Start paused. */
  paused?: boolean;
  /** The moment to show, in seconds. Used for the first frame, and for the still shown when paused or when motion is reduced. */
  time?: number;
  /** Length of the motion loop in seconds. Default 10. */
  duration?: number;
  /** Colour behind the style, `#rrggbb`. */
  background?: string;
  /** Leave the background transparent, so the page shows through gaps. */
  transparent?: boolean;
  /**
   * Advanced: override the style's settings by name (the names are listed in the studio's code panel).
   * Each name goes to the first layer of the style that has it, so one object tunes a layered style
   * (`amount` reaches the grain of `gradients/grainy-gradient`). Effects keep their own settings.
   */
  params?: Record<string, ParamValue>;
  /** Highest pixel density to render at. Lower is faster and cooler. Default 1.5. */
  quality?: number;
  /** Highest frame rate. Default 60. */
  fps?: number;
  /** Interactive styles follow the pointer. Default true. */
  interactive?: boolean;
  /** `respect` shows a still frame to people who ask their system for less motion. Default `respect`. */
  reducedMotion?: 'respect' | 'ignore';
  /** Which graphics chip to ask for. `low-power` keeps laptops cool. Default `low-power`. */
  gpu?: 'low-power' | 'high-performance';
  /** Called with a message when a style cannot be drawn. */
  onError?: (message: string) => void;
}

export interface SnapshotOptions {
  /** Pixels. Defaults to the size on screen; give one side to keep the shape. */
  width?: number;
  height?: number;
  /** Seconds. Defaults to the moment on screen. */
  time?: number;
  /** Default `image/png`. */
  type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** 0..1, for JPEG and WebP. */
  quality?: number;
}

export interface GradientController {
  /** Resolves once the style's code has loaded and the first frame can be drawn. Rejects if the style is unknown. */
  readonly ready: Promise<void>;
  /** False when WebGL2 is unavailable; a plain CSS gradient in the style's colours is shown instead. */
  readonly supported: boolean;
  readonly playing: boolean;
  /** Seconds into the loop. */
  readonly time: number;
  /** Change any options. Unchanged options keep their values. */
  update(options: GradientOptions): Promise<void>;
  play(): void;
  pause(): void;
  /** Render a still image at any size. */
  snapshot(options?: SnapshotOptions): Promise<Blob>;
  /** Stop drawing and free the graphics memory. */
  destroy(): void;
}

/**
 * Draw a style into an element. Pass a `<canvas>` to draw into it directly, or any other element to
 * fill it (a canvas is added behind its content; the element becomes `position: relative` if static, and `isolation: isolate`).
 */
export declare function createGradient(target: HTMLElement, options?: GradientOptions): GradientController;

/** Whether this browser can draw the styles (WebGL2). */
export declare function isSupported(): boolean;

export declare const DEFAULT_PRESET: string;
