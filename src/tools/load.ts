/** Load one category's tool definitions on demand: each category is its own chunk. */
import type { AnyTool, CategoryId } from '../core/types';

export const CATEGORY_LOADERS: Partial<Record<CategoryId, () => Promise<AnyTool[]>>> = {
  text: () => import('./text').then((m) => m.default),
  developer: () => import('./developer').then((m) => m.default),
  data: () => import('./data').then((m) => m.default),
  math: () => import('./math').then((m) => m.default),
  datetime: () => import('./datetime').then((m) => m.default),
  units: () => import('./units').then((m) => m.default),
  color: () => import('./color').then((m) => m.default),
  security: () => import('./security').then((m) => m.default),
  images: () => import('./images').then((m) => m.default),
};
