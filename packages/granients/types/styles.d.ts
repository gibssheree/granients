export interface StyleInfo {
  /** Pass this as `preset` (or in `effects`, for effect styles). */
  id: string;
  name: string;
  /** Category key, such as `gradients`. */
  category: string;
  categoryTitle: string;
  /** `picture` draws on its own. `scene` is a complete art direction with several layers. `effect` goes on top of another style. */
  kind: 'picture' | 'scene' | 'effect';
  animated: boolean;
  /** Reacts to the pointer. */
  interactive: boolean;
  description: string;
  /** The style's own colours. */
  colors: string[];
}

export interface CategoryInfo {
  key: string;
  title: string;
  count: number;
}

/** Every style, in catalogue order. */
export declare const styles: StyleInfo[];
export declare const categories: CategoryInfo[];
/** Styles whose id, name, category or description contain every word of the query. */
export declare function findStyles(query: string): StyleInfo[];
export declare function getStyle(id: string): StyleInfo | undefined;
