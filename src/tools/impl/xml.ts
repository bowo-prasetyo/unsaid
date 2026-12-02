/** XML ⇄ JSON with fast-xml-parser, loaded only when these tools run. */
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
  if (text.trim() === '') throw new ToolError('Enter some XML.');
  // Entity definitions can expand exponentially ("billion laughs"); this tool does not support them.
  if (/<!ENTITY/i.test(text)) throw new ToolError('This XML defines its own entities (<!ENTITY …>), which this tool does not expand.');
  const valid = XMLValidator.validate(text);
  if (valid !== true) throw new ToolError(`Invalid XML: ${valid.err.msg} (line ${valid.err.line}, column ${valid.err.col}).`);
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
    if (k !== '#text' && !NAME.test(name)) throw new ToolError(`“${k}”${path ? ` (in ${path})` : ''} cannot be an XML ${k.startsWith('@') ? 'attribute' : 'element'} name.`);
    if (k.startsWith('@') && (v.t === 'object' || v.t === 'array')) throw new ToolError(`Attribute “${k}” must be a single value, not a list or an object.`);
    checkNames(v, path ? `${path}.${k}` : k);
  }
}

export function jsonToXml(json: JsonNode, declaration: boolean, rootName: string): string {
  checkNames(json, '');
  let value = fromNode(json);
  // XML has one root element: use the object's only key, or wrap everything.
  const single = json.t === 'object' && json.entries.length === 1 && !json.entries[0]![0].startsWith('@') && json.entries[0]![1].t !== 'array';
  if (!single) {
    if (!NAME.test(rootName)) throw new ToolError(`“${rootName}” cannot be an XML element name.`);
    value = { [rootName]: Array.isArray(value) ? { item: value } : value };
  }
  const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', format: true, indentBy: '  ', suppressEmptyNode: true });
  const xml = String(builder.build(value)).trim();
  return declaration ? `<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n` : `${xml}\n`;
}
