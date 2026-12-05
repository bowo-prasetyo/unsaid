/** XML ⇄ JSON with fast-xml-parser, loaded only when these tools run. */
import { tm } from '../../i18n/messages';
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { ToolError } from '../../core/types';
import type { JsonNode } from '../lib/json';

/** Plain JS (strings, arrays, objects) to a JSON tree. */
function toNode(v: unknown): JsonNode {
  if (v === null || v === undefined) return { t: 'null' };
  if (Array.isArray(v)) return { t: 'array', items: v.map(toNode) };
  if (typeof v === 'object') return { t: 'object', entries: Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, toNode(x)]) };
  if (typeof v === 'boolean') return { t: 'boolean', v };
  return { t: 'string', v: String(v) };
}

export function xmlToJson(text: string, alwaysLists: boolean): JsonNode {
  if (text.trim() === '') throw new ToolError(tm('tools.code.xml.enterSomeXml', 'Enter some XML.'));
  // Entity definitions can expand exponentially ("billion laughs"); this tool does not support them.
  if (/<!ENTITY/i.test(text)) throw new ToolError(tm('tools.code.xml.xmlDefinesOwn', 'This XML defines its own entities (<!ENTITY …>), which this tool does not expand.'));
  const valid = XMLValidator.validate(text);
  if (valid !== true) throw new ToolError(tm('tools.code.xml.invalidXmlLine', 'Invalid XML: {{problem}} (line {{line}}, column {{column}}).', { problem: valid.err.msg, line: valid.err.line, column: valid.err.col }));
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@',
    textNodeName: '#text',
    parseTagValue: false,
    parseAttributeValue: false,
    ignoreDeclaration: true,
    ignorePiTags: true,
    trimValues: true,
    processEntities: true,
    htmlEntities: false,
    // Elements that contain other elements become lists, so records have the same shape whether there is one or many.
    ...(alwaysLists ? { isArray: (_name: string, _path: unknown, isLeaf: boolean, isAttribute: boolean) => !isAttribute && !isLeaf } : {}),
  });
  return toNode(parser.parse(text));
}

/** A JSON tree to plain JS for the builder: numbers keep their exact text. */
function fromNode(n: JsonNode): unknown {
  switch (n.t) {
    case 'null':
      return '';
    case 'boolean':
      return String(n.v);
    case 'number':
      return n.raw;
    case 'string':
      return n.v;
    case 'array':
      return n.items.map(fromNode);
    case 'object':
      return Object.fromEntries(n.entries.map(([k, v]) => [k, fromNode(v)]));
  }
}

const NAME = /^[A-Za-z_][\w.-]*$/;

function checkNames(n: JsonNode, path: string) {
  if (n.t === 'array') n.items.forEach((x) => checkNames(x, path));
  if (n.t !== 'object') return;
  for (const [k, v] of n.entries) {
    const name = k.startsWith('@') ? k.slice(1) : k;
    if (k !== '#text' && !NAME.test(name)) throw new ToolError(
        k.startsWith('@')
          ? path
            ? tm('tools.code.xml.badAttributeIn', '“{{name}}” (in {{path}}) cannot be an XML attribute name.', { name: k, path })
            : tm('tools.code.xml.badAttribute', '“{{name}}” cannot be an XML attribute name.', { name: k })
          : path
            ? tm('tools.code.xml.badElementIn', '“{{name}}” (in {{path}}) cannot be an XML element name.', { name: k, path })
            : tm('tools.code.xml.badElement', '“{{name}}” cannot be an XML element name.', { name: k }),
      );
    if (k.startsWith('@') && (v.t === 'object' || v.t === 'array')) throw new ToolError(tm('tools.code.xml.attributeMustSingle', 'Attribute “{{name}}” must be a single value, not a list or an object.', { name: k }));
    checkNames(v, path ? `${path}.${k}` : k);
  }
}

export function jsonToXml(json: JsonNode, declaration: boolean, rootName: string): string {
  checkNames(json, '');
  let value = fromNode(json);
  // XML has one root element: use the object's only key, or wrap everything.
  const single = json.t === 'object' && json.entries.length === 1 && !json.entries[0]![0].startsWith('@') && json.entries[0]![1].t !== 'array';
  if (!single) {
    if (!NAME.test(rootName)) throw new ToolError(tm('tools.code.xml.badElement', '“{{name}}” cannot be an XML element name.', { name: rootName }));
    value = { [rootName]: Array.isArray(value) ? { item: value } : value };
  }
  const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', format: true, indentBy: '  ', suppressEmptyNode: true });
  const xml = String(builder.build(value)).trim();
  return declaration ? `<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n` : `${xml}\n`;
}

/**
 * A header cell as an XML element name: runs of characters XML names cannot
 * hold become "_", a name that cannot start one gets a leading "_", and an
 * empty header is named after its column ("first name" → first_name,
 * "2024" → _2024, "" in the third column → column_3).
 */
export function xmlElementName(header: string, index: number): string {
  let name = header.trim().replace(/[^\w.-]+/g, '_');
  if (name === '' || name === '_') return `column_${index + 1}`;
  if (!/^[A-Za-z_]/.test(name) || /^xml/i.test(name)) name = `_${name}`;
  return name;
}

/** A table as XML: one row element per row, one child element per column, every value as text. */
export function tableToXml(table: { columns: string[]; rows: string[][] }, declaration: boolean, rootName: string, rowName: string): string {
  if (!NAME.test(rootName)) throw new ToolError(tm('tools.code.xml.badRoot', 'Root element: “{{name}}” cannot be an XML element name.', { name: rootName }));
  if (!NAME.test(rowName)) throw new ToolError(tm('tools.code.xml.badRow', 'Row element: “{{name}}” cannot be an XML element name.', { name: rowName }));
  const names = table.columns.map(xmlElementName);
  const rows: JsonNode[] = table.rows.map((r) => ({ t: 'object', entries: names.map((n, i): [string, JsonNode] => [n, { t: 'string', v: r[i] ?? '' }]) }));
  const body: JsonNode = rows.length === 0 ? { t: 'string', v: '' } : { t: 'object', entries: [[rowName, { t: 'array', items: rows }]] };
  return jsonToXml({ t: 'object', entries: [[rootName, body]] }, declaration, rootName);
}
