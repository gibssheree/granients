import data from '../generated/styles.json';
import type { CategoryInfo, StyleInfo } from '../types/styles';

/** Every style, in catalogue order. Generated from the studio's library at build time. */
export const styles: StyleInfo[] = data.styles as StyleInfo[];
export const categories: CategoryInfo[] = data.categories;

const byId = new Map(styles.map((s) => [s.id, s]));
export const getStyle = (id: string): StyleInfo | undefined => byId.get(id);

/** Styles whose id, name, category or description contain every word of the query. */
export function findStyles(query: string): StyleInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return styles;
  return styles.filter((s) => {
    const text = `${s.id} ${s.name} ${s.categoryTitle} ${s.kind} ${s.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
