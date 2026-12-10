// The tools' words in the reader's language: names, summaries, help and settings, whose English
// is in the tool definitions (src/tools/*.ts) and the recipes (src/tools/recipes.ts), and the
// categories' (src/core/registry.ts). Each is looked up under a key made from the tool's id
// (tools.<id>.title, tools.<id>.params.<key>.label…); scripts/make-messages.mjs writes every key
// with its English into src/locales/tools/en.json for translators (see toolMessages.ts).
import type { CatalogueEntry, Category, RecipeText } from '../core/registry';
import type { ParamDef } from '../core/types';
import { tm } from './messages';

type Named = Pick<CatalogueEntry, 'id' | 'title' | 'summary'>;

/** An option's value as a key: letters, digits, - and _, with any other character as _ and its code (">" is "_3e"). */
export const optionKey = (value: string) => value.replace(/[^\w-]/g, (c) => `_${c.codePointAt(0)!.toString(16)}`) || '_empty';

export const toolTitle = (t: Named) => tm(`tools.${t.id}.title`, t.title);
export const toolSummary = (t: Named) => tm(`tools.${t.id}.summary`, t.summary);
export const toolAbout = (t: { id: string; about?: string }) => (t.about ? tm(`tools.${t.id}.about`, t.about) : undefined);
export const toolInputLabel = (t: { id: string; inputLabel?: string }) => (t.inputLabel ? tm(`tools.${t.id}.inputLabel`, t.inputLabel) : undefined);

/** A recipe's about and input label (its title and summary are toolTitle and toolSummary). */
export const recipeAbout = (id: string, text: RecipeText) => tm(`tools.${id}.about`, text.about);
export const recipeInputLabel = (id: string, text: RecipeText) => tm(`tools.${id}.inputLabel`, text.inputLabel);

export const paramLabel = (toolId: string, p: ParamDef) => tm(`tools.${toolId}.params.${p.key}.label`, p.label);
export const paramHelp = (toolId: string, p: ParamDef) => (p.help ? tm(`tools.${toolId}.params.${p.key}.help`, p.help) : undefined);
export const paramPlaceholder = (toolId: string, p: ParamDef) =>
  p.type === 'text' && p.placeholder ? tm(`tools.${toolId}.params.${p.key}.placeholder`, p.placeholder) : undefined;
export const optionLabel = (toolId: string, p: ParamDef, o: { value: string; label: string }) =>
  tm(`tools.${toolId}.params.${p.key}.options.${optionKey(o.value)}`, o.label);

export const categoryTitle = (c: Category) => tm(`categories.${c.id}.title`, c.title);
export const categorySummary = (c: Category) => tm(`categories.${c.id}.summary`, c.summary);

/** A kind of value, as a phrase for sentences ("a table"): what a step takes or gives. */
export function typeName(type: string): string {
  switch (type) {
    case 'text':
      return tm('tools.types.text', 'text');
    case 'table':
      return tm('tools.types.table', 'a table');
    case 'summary':
      return tm('tools.types.summary', 'a list of results');
    case 'diff':
      return tm('tools.types.diff', 'a comparison');
    case 'json':
      return tm('tools.types.json', 'JSON');
    case 'bytes':
      return tm('tools.types.bytes', 'a file');
    default:
      return type;
  }
}
