/**
 * The XML formatter: checks that XML is well-formed, then re-indents or
 * minifies it without changing what it means (docs/SPEC.md §7.2).
 *
 * It has its own tokenizer rather than a parse and rebuild, because a parse
 * and rebuild loses comments, CDATA sections, processing instructions, the
 * DOCTYPE, entity references and the order of text mixed with elements.
 * Here every token keeps its source text, and the only whitespace changed is
 * whitespace no XML reader gives meaning to:
 *
 * - whitespace between the declaration, DOCTYPE, comments and root element;
 * - whitespace-only text in an element that holds only elements, comments
 *   and processing instructions (element-only content);
 * - whitespace between attributes inside a tag.
 *
 * An element with any other text in it (text, CDATA, or text mixed with
 * elements), or with xml:space="preserve", is written exactly as it was.
 */
import { tm } from '../../i18n/messages';
import { XMLValidator } from 'fast-xml-parser';
import { ToolError } from '../../core/types';
import { lineColumn } from '../lib/json';

type Token =
  | { k: 'text'; raw: string; at: number }
  | { k: 'cdata' | 'comment' | 'pi' | 'doctype'; raw: string; at: number }
  | { k: 'open'; raw: string; name: string; attrs: string[]; selfClosing: boolean; at: number }
  | { k: 'close'; raw: string; name: string; at: number };

interface Element {
  k: 'element';
  open: Extract<Token, { k: 'open' }>;
  close?: Extract<Token, { k: 'close' }>;
  children: Node[];
}
type Node = Element | Exclude<Token, { k: 'open' | 'close' }>;

const PREDEFINED = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);

function invalid(text: string, problem: string, at: number): ToolError {
  const { line, column } = lineColumn(text, at);
  return new ToolError(tm('tools.code.xml.invalidXmlLine', 'Invalid XML: {{problem}} (line {{line}}, column {{column}}).', { problem, line, column }));
}

/** Reads the tokens of XML the validator has already passed, so every construct here is complete. */
function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const upTo = (end: string, from: number) => {
    const j = text.indexOf(end, from);
    return j < 0 ? text.length : j + end.length;
  };
  while (i < text.length) {
    const at = i;
    if (text[i] !== '<') {
      const j = text.indexOf('<', i);
      i = j < 0 ? text.length : j;
      tokens.push({ k: 'text', raw: text.slice(at, i), at });
    } else if (text.startsWith('<!--', i)) {
      i = upTo('-->', i + 4);
      tokens.push({ k: 'comment', raw: text.slice(at, i), at });
    } else if (text.startsWith('<![CDATA[', i)) {
      i = upTo(']]>', i + 9);
      tokens.push({ k: 'cdata', raw: text.slice(at, i), at });
    } else if (text.startsWith('<?', i)) {
      i = upTo('?>', i + 2);
      tokens.push({ k: 'pi', raw: text.slice(at, i), at });
    } else if (text.startsWith('<!', i)) {
      // <!DOCTYPE …>, with an optional internal subset in [ … ] that may hold quoted '>'.
      let depth = 0;
      let quote = '';
      for (i += 2; i < text.length; i++) {
        const c = text[i];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '[') depth++;
        else if (c === ']') depth--;
        else if (c === '>' && depth <= 0) break;
      }
      i++;
      tokens.push({ k: 'doctype', raw: text.slice(at, i), at });
    } else if (text[i + 1] === '/') {
      i = upTo('>', i);
      tokens.push({ k: 'close', raw: text.slice(at, i), name: text.slice(at + 2, i - 1).trim(), at });
    } else {
      i++;
      const nameStart = i;
      while (i < text.length && !/[\s/>]/.test(text[i]!)) i++;
      const name = text.slice(nameStart, i);
      const attrs: string[] = [];
      let selfClosing = false;
      while (i < text.length) {
        while (/\s/.test(text[i]!)) i++;
        if (text[i] === '>') {
          i++;
          break;
        }
        if (text[i] === '/') {
          selfClosing = true;
          i = upTo('>', i);
          break;
        }
        const attrStart = i;
        while (i < text.length && !/[\s=]/.test(text[i]!)) i++;
        const attrName = text.slice(attrStart, i);
        while (/\s/.test(text[i]!)) i++;
        i++; // =
        while (/\s/.test(text[i]!)) i++;
        const quote = text[i]!;
        const valueEnd = text.indexOf(quote, i + 1);
        const end = valueEnd < 0 ? text.length : valueEnd + 1;
        attrs.push(`${attrName}=${text.slice(i, end)}`);
        i = end;
      }
      tokens.push({ k: 'open', raw: text.slice(at, i), name, attrs, selfClosing, at });
    }
  }
  return tokens;
}

/** The tokens as a tree: the top-level nodes (prolog, root element, anything after it). */
function build(tokens: Token[]): Node[] {
  const top: Node[] = [];
  const stack: Element[] = [];
  for (const token of tokens) {
    const into = stack.length ? stack[stack.length - 1]!.children : top;
    if (token.k === 'open') {
      const element: Element = { k: 'element', open: token, children: [] };
      into.push(element);
      if (!token.selfClosing) stack.push(element);
    } else if (token.k === 'close') {
      const element = stack.pop();
      if (element) element.close = token;
    } else into.push(token);
  }
  return top;
}

/**
 * The checks fast-xml-parser's validator leaves out: one root element, no
 * text outside it, "]]>" only as the end of a CDATA section, and, without a
 * DOCTYPE to define them, only XML's five named entities.
 */
function check(text: string, top: Node[]) {
  const hasDoctype = top.some((n) => n.k === 'doctype');
  let root: Element | undefined;
  for (const node of top) {
    if (node.k === 'element') {
      if (root) throw invalid(text, tm('tools.code.xml.secondRoot', 'XML has one root element, and <{{name}}> is a second one', { name: node.open.name }), node.open.at);
      root = node;
    } else if ((node.k === 'text' || node.k === 'cdata') && node.raw.trim() !== '') {
      throw invalid(text, tm('tools.code.xml.outsideRoot', 'text outside the root element'), node.at + (node.raw.length - node.raw.trimStart().length));
    }
  }
  if (!root) throw new ToolError(tm('tools.code.xml.noRoot', 'Invalid XML: there is no root element.'));
  const entities = (raw: string, at: number) => {
    if (hasDoctype) return;
    for (const m of raw.matchAll(/&([^#;\s&"'<]+);/g)) {
      if (!PREDEFINED.has(m[1]!)) {
        throw invalid(text, tm('tools.code.xml.undefinedEntity', '“&{{name}};” is not defined: without a DOCTYPE, XML has only &amp; &lt; &gt; &quot; &apos; and numeric references such as &#160;', { name: m[1] }), at + m.index);
      }
    }
  };
  const walk = (nodes: Node[]) => {
    for (const node of nodes) {
      if (node.k === 'element') {
        entities(node.open.raw, node.open.at);
        walk(node.children);
      } else if (node.k === 'text') {
        const end = node.raw.indexOf(']]>');
        if (end >= 0) throw invalid(text, tm('tools.code.xml.cdataEnd', '“]]>” can only end a CDATA section; write “]]&gt;” in text'), node.at + end);
        entities(node.raw, node.at);
      }
    }
  };
  entities(root.open.raw, root.open.at);
  walk(root.children);
}

export interface XmlFormatOptions {
  /** The indentation for each level, or '' to minify. */
  indent: string;
  removeComments: boolean;
}

/** Whether an element's content is element-only, so its whitespace-only text can be re-indented. */
function elementOnly(element: Element): boolean {
  if (/(^|\s)xml:space\s*=\s*["']preserve["']/.test(element.open.attrs.join(' '))) return false;
  let structure = false;
  for (const child of element.children) {
    if (child.k === 'cdata') return false;
    if (child.k === 'text') {
      if (child.raw.trim() !== '') return false;
    } else structure = true;
  }
  return structure;
}

/** An element exactly as written, except for comments when they are being removed. */
function verbatim(node: Node, options: XmlFormatOptions): string {
  if (node.k !== 'element') return options.removeComments && node.k === 'comment' ? '' : node.raw;
  if (node.open.selfClosing) return node.open.raw;
  return node.open.raw + node.children.map((c) => verbatim(c, options)).join('') + (node.close?.raw ?? '');
}

/** A start tag with one space between its name and each attribute. */
function tag(open: Extract<Token, { k: 'open' }>): string {
  const attrs = open.attrs.map((a) => ` ${a}`).join('');
  return `<${open.name}${attrs}${open.selfClosing ? '/>' : '>'}`;
}

function write(element: Element, level: number, options: XmlFormatOptions): string {
  const { indent } = options;
  const pad = indent.repeat(level);
  if (element.open.selfClosing) return pad + tag(element.open);
  const close = element.close?.raw ?? `</${element.open.name}>`;
  if (!elementOnly(element)) return pad + tag(element.open) + element.children.map((c) => verbatim(c, options)).join('') + close;
  const nl = indent ? '\n' : '';
  const inner = element.children
    .filter((c) => c.k !== 'text' && !(options.removeComments && c.k === 'comment'))
    .map((c) => (c.k === 'element' ? write(c, level + 1, options) : indent.repeat(level + 1) + c.raw));
  // Removing every comment can leave an element empty: keep it as a start and end tag, as it was written.
  if (inner.length === 0) return pad + tag(element.open) + close;
  return pad + tag(element.open) + nl + inner.join(nl) + nl + pad + close;
}

export function formatXml(input: string, options: XmlFormatOptions): string {
  // A byte order mark is not part of the document, and XML readers turn every line break into "\n" (XML 1.0 §2.11).
  const text = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (text.trim() === '') throw new ToolError(tm('tools.code.xml.enterSomeXml', 'Enter some XML.'));
  const tokens = tokenize(text);
  // The validator misreads some internal DTD subsets (a quoted '>' in an entity value), and this tool does not read DTDs: it checks the rest, with the DOCTYPE blanked out so positions stay the same.
  let checked = text;
  for (const t of tokens) if (t.k === 'doctype') checked = checked.slice(0, t.at) + t.raw.replace(/[^\n]/g, ' ') + checked.slice(t.at + t.raw.length);
  const valid = XMLValidator.validate(checked, { allowBooleanAttributes: false });
  if (valid !== true) {
    throw new ToolError(tm('tools.code.xml.invalidXmlLine', 'Invalid XML: {{problem}} (line {{line}}, column {{column}}).', { problem: valid.err.msg, line: valid.err.line, column: valid.err.col }));
  }
  const top = build(tokens);
  check(text, top);
  const nl = options.indent ? '\n' : '';
  return top
    .filter((n) => n.k !== 'text' && !(options.removeComments && n.k === 'comment'))
    .map((n) => (n.k === 'element' ? write(n, 0, options) : n.raw))
    .join(nl);
}
