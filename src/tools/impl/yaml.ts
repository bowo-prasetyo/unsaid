/** YAML ⇄ JSON with the `yaml` package, loaded only when these tools run. */
import { tm } from '../../i18n/messages';
import { parseAllDocuments, stringify } from 'yaml';
import { ToolError } from '../../core/types';
import { lineColumn, parseJson, type JsonNode } from '../lib/json';

/** JSON text for a value from YAML; integers of any size stay exact (they arrive as BigInt). */
function toJsonText(value: unknown, indent: string, level = 0): string {
  const nl = indent ? '\n' : '';
  const pad = indent.repeat(level + 1);
  const end = indent.repeat(level);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ToolError(tm('tools.code.yaml.suchInfNan', '{{value}} (such as .inf or .nan in YAML) has no JSON equivalent.', { value }));
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[${nl}${value.map((v) => pad + toJsonText(v, indent, level + 1)).join(`,${nl}`)}${nl}${end}]`;
  }
  if (value instanceof Map) value = Object.fromEntries([...value].map(([k, v]) => [String(k), v]));
  if (value instanceof Set) return toJsonText([...value], indent, level);
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return '{}';
  const colon = indent ? ': ' : ':';
  return `{${nl}${entries.map(([k, v]) => pad + JSON.stringify(k) + colon + toJsonText(v, indent, level + 1)).join(`,${nl}`)}${nl}${end}}`;
}

export function yamlToJson(text: string, indent: string): string {
  if (text.trim() === '') throw new ToolError(tm('tools.code.yaml.enterSomeYaml', 'Enter some YAML.'));
  const docs = parseAllDocuments(text, { intAsBigInt: true, prettyErrors: false, uniqueKeys: true });
  if (!Array.isArray(docs)) throw new ToolError(tm('tools.code.yaml.couldReadYaml', 'Could not read this YAML.'));
  for (const doc of docs) {
    const error = doc.errors[0];
    if (error) {
      const { line, column } = lineColumn(text, error.pos[0]);
      throw new ToolError(tm('tools.code.yaml.invalidYamlLine', 'Invalid YAML: {{problem}} (line {{line}}, column {{column}}).', { problem: error.message.split('\n')[0]!.replace(/ at line \d+, column \d+:?$/, ''), line, column }));
    }
  }
  const values = docs.map((d) => d.toJS({ maxAliasCount: 1000 }));
  // Several documents (separated by ---) become a JSON list.
  return toJsonText(values.length === 1 ? values[0] : values, indent);
}

function fromNode(node: JsonNode): unknown {
  switch (node.t) {
    case 'null':
      return null;
    case 'boolean':
    case 'string':
      return node.v;
    case 'number':
      // Whole numbers stay exact at any size; others become ordinary numbers.
      return /^-?\d+$/.test(node.raw) && !Number.isSafeInteger(Number(node.raw)) ? BigInt(node.raw) : Number(node.raw);
    case 'array':
      return node.items.map(fromNode);
    case 'object':
      return Object.fromEntries(node.entries.map(([k, v]) => [k, fromNode(v)]));
  }
}

export function jsonToYaml(text: string, indent: number): string {
  return stringify(fromNode(parseJson(text)), { indent, lineWidth: 0, aliasDuplicateObjects: false });
}
