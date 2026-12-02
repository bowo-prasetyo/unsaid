/**
 * Every tool, fully defined. This module pulls in every category, so the
 * page bundle does not import it: pages use the catalogue (catalogue.json)
 * and load a category's definitions when needed (ui/registry.ts). The
 * isolated worker, the tests and the catalogue generator use it.
 */
import { Registry } from '../core/registry';
import type { AnyTool, CategoryId } from '../core/types';
import color from './color';
import data from './data';
import datetime from './datetime';
import developer from './developer';
import images from './images';
import math from './math';
import security from './security';
import text from './text';
import units from './units';

export const TOOLS_BY_CATEGORY: Partial<Record<CategoryId, AnyTool[]>> = { text, developer, data, math, datetime, units, color, security, images };

export const TOOLS: AnyTool[] = Object.values(TOOLS_BY_CATEGORY).flat();

export function createRegistry(): Registry {
  return new Registry(TOOLS);
}
