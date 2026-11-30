import type { ForwardRefExoticComponent, HTMLAttributes, ReactNode, RefAttributes } from 'react';
import type { GradientController, GradientOptions } from './index.js';

export interface GradientProps extends GradientOptions, Omit<HTMLAttributes<HTMLDivElement>, keyof GradientOptions | 'children' | 'onError'> {
  /** Shown on top of the gradient. */
  children?: ReactNode;
}

export interface GradientHandle extends Pick<GradientController, 'play' | 'pause' | 'snapshot'> {
  readonly controller: GradientController | null;
}

/** A `<div>` filled with a live style. Give it a size with `className` or `style`. */
export declare const Gradient: ForwardRefExoticComponent<GradientProps & RefAttributes<GradientHandle>>;
export type { GradientController, GradientOptions, SnapshotOptions, ParamValue } from './index.js';
