/** YAML ⇄ JSON with the `yaml` package, loaded only when these tools run. */
import { tm } from '../../i18n/messages';
import { isMap, isSeq, parseAllDocuments, stringify, visit, type Document, type Scalar } from 'yaml';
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

/** Every document in YAML 1.2 (or the version a %YAML directive names), or the first error, with its line and column. */
function readYaml(text: string): Document.Parsed[] {
  const docs = parseAllDocuments(text, { intAsBigInt: true, prettyErrors: false, uniqueKeys: true });
  if (!Array.isArray(docs)) throw new ToolError(tm('tools.code.yaml.couldReadYaml', 'Could not read this YAML.'));
  for (const doc of docs) {
    const error = doc.errors[0];
    if (error) throw invalidAt(text, error.message.split('\n')[0]!.replace(/ at line \d+, column \d+:?$/, ''), error.pos[0]);
  }
  return docs;
}

function invalidAt(text: string, problem: string, offset: number): ToolError {
  const { line, column } = lineColumn(text, offset);
  return new ToolError(tm('tools.code.yaml.invalidYamlLine', 'Invalid YAML: {{problem}} (line {{line}}, column {{column}}).', { problem, line, column }));
}

export function yamlToJson(text: string, indent: string): string {
  if (text.trim() === '') throw new ToolError(tm('tools.code.yaml.enterSomeYaml', 'Enter some YAML.'));
  const docs = readYaml(text);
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

// ---------------------------------------------------------------------------
// The YAML validator and formatter
// ---------------------------------------------------------------------------

type Resolved = { type: 'null' | 'bool' | 'str' | 'special' } | { type: 'int'; value: bigint } | { type: 'float' };

/** What a plain scalar means in YAML 1.2's core schema (the default of current parsers). */
function core12(s: string): Resolved {
  if (/^(~|null|Null|NULL)$/.test(s)) return { type: 'null' };
  if (/^(true|True|TRUE|false|False|FALSE)$/.test(s)) return { type: 'bool' };
  if (/^[-+]?[0-9]+$/.test(s)) return { type: 'int', value: BigInt(s) };
  if (/^0o[0-7]+$/.test(s)) return { type: 'int', value: BigInt(s) };
  if (/^0x[0-9a-fA-F]+$/.test(s)) return { type: 'int', value: BigInt(s) };
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(s)) return { type: 'float' };
  if (/^([-+]?\.(inf|Inf|INF)|\.(nan|NaN|NAN))$/.test(s)) return { type: 'special' };
  return { type: 'str' };
}

/**
 * What a plain scalar means in YAML 1.1 (yaml.org/type), which PyYAML, Go's
 * yaml.v2 and many older tools still follow: yes, on and y are true, 010 is
 * octal, 1:30 is 90 (base 60), 1_000 is 1000 and 2026-01-01 is a date.
 */
function yaml11(s: string): Resolved {
  if (/^(~|null|Null|NULL)$/.test(s)) return { type: 'null' };
  if (/^(y|Y|yes|Yes|YES|n|N|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF)$/.test(s)) return { type: 'bool' };
  const sign = s.startsWith('-') ? -1n : 1n;
  const body = s.replace(/^[-+]/, '').replace(/_/g, '');
  if (/^[-+]?0b[01_]+$/.test(s)) return { type: 'int', value: sign * BigInt(body) };
  if (/^[-+]?0x[0-9a-fA-F_]+$/.test(s)) return { type: 'int', value: sign * BigInt(body) };
  if (/^[-+]?0[0-7_]+$/.test(s)) return { type: 'int', value: sign * BigInt(`0o${body.slice(1)}`) };
  if (/^[-+]?(0|[1-9][0-9_]*)$/.test(s)) return { type: 'int', value: sign * BigInt(body) };
  if (/^[-+]?[1-9][0-9_]*(:[0-5]?[0-9])+$/.test(s)) return { type: 'int', value: body.split(':').reduce((n, part) => n * 60n + BigInt(part), 0n) * sign };
  if (/^[-+]?([0-9][0-9_]*)?\.[0-9.]*([eE][-+][0-9]+)?$/.test(s) || /^[-+]?[0-9][0-9_]*(:[0-5]?[0-9])+\.[0-9_]*$/.test(s)) return { type: 'float' };
  if (/^([-+]?\.(inf|Inf|INF)|\.(nan|NaN|NAN))$/.test(s)) return { type: 'special' };
  if (/^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(([Tt]|[ \t]+)[0-9]{1,2}:[0-9]{2}:[0-9]{2}(\.[0-9]*)?([ \t]*(Z|[-+][0-9]{1,2}(:[0-9]{2})?))?)?$/.test(s)) return { type: 'special' };
  return { type: 'str' };
}

/**
 * A plain scalar written so that YAML 1.1 and YAML 1.2 read it alike, keeping
 * its YAML 1.2 meaning: text YAML 1.1 would read as something else gets
 * quotes ("yes", "on", "1:30", "2026-01-01"), whole numbers YAML 1.1 reads
 * differently are written in decimal (010 → 10, 0o17 → 15), and decimals get
 * the point and exponent sign YAML 1.1 needs (1e3 → 1.0e+3). Undefined when
 * it already reads alike.
 */
export function sameIn11(s: string): { quote: true } | { plain: string } | undefined {
  // "<<" is a merge key in YAML 1.1 and in many YAML 1.2 parsers: leave it alone.
  if (s === '<<' || s === '') return undefined;
  const now = core12(s);
  const old = yaml11(s);
  switch (now.type) {
    case 'str':
      return old.type === 'str' ? undefined : { quote: true };
    case 'int':
      return old.type === 'int' && old.value === now.value ? undefined : { plain: now.value.toString() };
    case 'float': {
      if (old.type === 'float') return undefined;
      const m = /^([-+]?)([0-9]*)(\.[0-9]*)?(?:[eE]([-+]?)([0-9]+))?$/.exec(s)!;
      const [, sign, whole, fraction, expSign, exp] = m;
      return { plain: `${sign}${whole || '0'}${fraction && fraction !== '.' ? fraction : '.0'}${exp === undefined ? '' : `e${expSign || '+'}${exp}`}` };
    }
    default:
      return undefined;
  }
}

export interface YamlFormatOptions {
  indent: number;
  /** Indent a list that is the value of a mapping key ("key:\n  - a"), as most style guides do. */
  indentLists: boolean;
  /** Write flow collections ({ a: 1 }, [a, b]) as block mappings and lists. */
  expandFlow: boolean;
  /** Make values mean the same to YAML 1.1 parsers (sameIn11). */
  yaml11: boolean;
}

/**
 * Checks YAML against YAML 1.2 (syntax, duplicate keys, aliases with no
 * anchor), then writes it again with the chosen indentation, keeping
 * comments, anchors, tags, document markers and how every value was written.
 */
export function formatYaml(text: string, options: YamlFormatOptions): string {
  if (text.trim() === '') throw new ToolError(tm('tools.code.yaml.enterSomeYaml', 'Enter some YAML.'));
  for (const doc of readYaml(text)) {
    visit(doc, {
      Alias(_, alias) {
        if (!alias.resolve(doc)) throw invalidAt(text, tm('tools.code.yaml.noAnchor', 'the alias *{{name}} has no anchor &{{name}} before it', { name: alias.source }), alias.range?.[0] ?? 0);
      },
    });
  }
  // Read again with the failsafe schema, where every value is text, so each is written again exactly as it was (010 stays 010, 1.50 stays 1.50).
  const docs = parseAllDocuments(text, { schema: 'failsafe', prettyErrors: false }) as Document.Parsed[];
  // A file with only comments has no documents: it is valid, and there is nothing to re-indent.
  if (docs.length === 0) return `${text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim()}\n`;
  for (const doc of docs) {
    if (options.expandFlow) {
      visit(doc, (_, node) => {
        if (isMap(node) || isSeq(node)) node.flow = false;
      });
    }
    if (options.yaml11 && doc.directives?.yaml.version !== '1.1') {
      visit(doc, {
        Scalar(_, node: Scalar) {
          if (node.type !== 'PLAIN' || node.tag || typeof node.value !== 'string') return;
          const fix = sameIn11(node.value);
          if (fix && 'quote' in fix) node.type = 'QUOTE_DOUBLE';
          else if (fix) node.value = fix.plain;
        },
      });
    }
  }
  return docs.map((doc) => doc.toString({ indent: options.indent, indentSeq: options.indentLists, lineWidth: 0, flowCollectionPadding: false })).join('');
}
