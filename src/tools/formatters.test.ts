import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';
import { xmlFormatter, yamlValidator } from './developer';
import { formatXml, type XmlFormatOptions } from './impl/xmlformat';
import { formatYaml, sameIn11, type YamlFormatOptions } from './impl/yaml';

const xml = (text: string, options: Partial<XmlFormatOptions> = {}) => formatXml(text, { indent: '  ', removeComments: false, ...options });
const yaml = (text: string, options: Partial<YamlFormatOptions> = {}) => formatYaml(text, { indent: 2, indentLists: true, expandFlow: false, yaml11: false, ...options });

describe('XML formatter', () => {
  it('indents elements that hold only elements, and keeps the prolog and comments', () => {
    expect(xml('<?xml version="1.0"?><!-- top --><a><b>1</b>  <!-- c --><c><d/></c></a>')).toBe(
      '<?xml version="1.0"?>\n<!-- top -->\n<a>\n  <b>1</b>\n  <!-- c -->\n  <c>\n    <d/>\n  </c>\n</a>',
    );
    expect(xml('<a><b>1</b></a>', { indent: '\t' })).toBe('<a>\n\t<b>1</b>\n</a>');
  });

  it('keeps text, mixed content, CDATA and xml:space="preserve" exactly as written', () => {
    expect(xml('<r><t> Emma </t><p>a <b>b</b>\n  c</p><c><![CDATA[<x>]]> <i/></c><pre xml:space="preserve">\n <k> 1 </k>\n</pre><w>  </w></r>')).toBe(
      '<r>\n  <t> Emma </t>\n  <p>a <b>b</b>\n  c</p>\n  <c><![CDATA[<x>]]> <i/></c>\n  <pre xml:space="preserve">\n <k> 1 </k>\n</pre>\n  <w>  </w>\n</r>',
    );
  });

  it('keeps entity references, quotes and both kinds of empty element; tidies only the space between attributes', () => {
    expect(xml("<a  x='1'\n   y=\"&amp; &#160;\" ><e></e><s  /><t>&lt;&#x20;</t></a>")).toBe("<a x='1' y=\"&amp; &#160;\">\n  <e></e>\n  <s/>\n  <t>&lt;&#x20;</t>\n</a>");
  });

  it('keeps a DOCTYPE with an internal subset, and allows the entities it defines', () => {
    expect(xml('<!DOCTYPE n [<!ENTITY a "x>y">]>\n<n><b>&a;</b></n>')).toBe('<!DOCTYPE n [<!ENTITY a "x>y">]>\n<n>\n  <b>&a;</b>\n</n>');
  });

  it('minifies, and can remove comments', () => {
    expect(xml('<?xml version="1.0"?>\n<a>\n  <!-- c -->\n  <b> x </b>\n  <p>a <!-- in text --><i>b</i></p>\n</a>\n', { indent: '', removeComments: true })).toBe('<?xml version="1.0"?><a><b> x </b><p>a <i>b</i></p></a>');
    expect(xml('<a> <!-- only --> </a>', { removeComments: true })).toBe('<a></a>');
  });

  it('reads Windows line breaks and a byte order mark as XML readers do', () => {
    expect(xml('\uFEFF<a>\r\n<b>x\r\ny</b>\r\n</a>')).toBe('<a>\n  <b>x\ny</b>\n</a>');
  });

  it('formats its own output the same way again', () => {
    const once = xml(xmlFormatter.example!);
    expect(xml(once)).toBe(once);
  });

  it.each([
    ['', 'Enter some XML.'],
    ['<a><b></a>', /Invalid XML: .*closing tag.*\(line 1, column 7\)/],
    ['<a x=1/>', /Invalid XML: .*without value/],
    ['<x/><y/>', 'Invalid XML: XML has one root element, and <y> is a second one (line 1, column 5).'],
    ['<x/>text', 'Invalid XML: text outside the root element (line 1, column 5).'],
    ['<!-- just a comment -->', /Invalid XML/],
    ['<x>&nbsp;</x>', /“&nbsp;” is not defined: without a DOCTYPE.*\(line 1, column 4\)/],
    ['<x a="&foo;"/>', /“&foo;” is not defined/],
    ['<x>a ]]> b</x>', '“]]>” can only end a CDATA section'],
  ])('reports %j', (input, message) => {
    expect(() => xml(input)).toThrow(message);
  });

  it('runs as a tool with its settings', async () => {
    const out = await xmlFormatter.run('<a><b/></a>', { indent: '4', removeComments: false }, { signal: new AbortController().signal });
    expect(out).toBe('<a>\n    <b/>\n</a>');
    expect(xmlFormatter.verdict?.('<a/>')).toEqual({ ok: true, text: 'Well-formed XML.' });
  });
});

describe('YAML validator and formatter', () => {
  it('re-indents, keeping comments, document markers and every value as written', () => {
    expect(yaml('# top\nname:   x   # c\nport: 010\nf: 1.50\nhex: 0x1F\non: yes\nn: ~\nlist: [a, b]\nkey:\n- a\n- b\nblock: |\n    l1\n    l2\nq: \'it\'\'s\'\nanchor: &a {x: 1}\nref: *a\nempty:\n---\n- 1\n')).toBe(
      "# top\nname: x # c\nport: 010\nf: 1.50\nhex: 0x1F\non: yes\nn: ~\nlist: [a, b]\nkey:\n  - a\n  - b\nblock: |\n  l1\n  l2\nq: 'it''s'\nanchor: &a {x: 1}\nref: *a\nempty:\n---\n- 1\n",
    );
  });

  it('indents with 4 spaces, lists under a key or not, and expands { } and [ ] when asked', () => {
    expect(yaml('m:\n  k:\n  - 1\n', { indent: 4 })).toBe('m:\n    k:\n        - 1\n');
    expect(yaml('k:\n  - a\n', { indentLists: false })).toBe('k:\n- a\n');
    expect(yaml('m: {a: 1, b: [x, y]}\n', { expandFlow: true })).toBe('m:\n  a: 1\n  b:\n    - x\n    - y\n');
  });

  it('never folds long lines', () => {
    const long = `k: ${'word '.repeat(40).trim()}\n`;
    expect(yaml(long)).toBe(long);
  });

  it('keeps what every value means (checked by reading both with YAML 1.2)', () => {
    const text = yamlValidator.example!;
    const js = (t: string) => parseAllDocuments(t, { intAsBigInt: true }).map((d) => d.toJS());
    expect(js(yaml(text))).toEqual(js(text));
    expect(js(yaml(text, { yaml11: true, expandFlow: true, indent: 4 }))).toEqual(js(text));
  });

  it('accepts a file with only comments', () => {
    expect(yaml('# only\n#  comments  \n')).toBe('# only\n#  comments\n');
  });

  it.each([
    ['', 'Enter some YAML.'],
    ['   \n', 'Enter some YAML.'],
    ['a: 1\na: 2\n', 'Invalid YAML: Map keys must be unique (line 2, column 1).'],
    ['a: *nope\n', 'Invalid YAML: the alias *nope has no anchor &nope before it (line 1, column 4).'],
    ['a: [1, 2\n', /Invalid YAML: .*\(line 2, column 1\)/],
    ['a:\n\t- b\n', /Invalid YAML: .*line 2/],
  ])('reports %j', (input, message) => {
    expect(() => yaml(input)).toThrow(message);
  });

  it('makes values mean the same to YAML 1.1 parsers when asked', () => {
    expect(
      yaml('on: yes\nport: 010\noct: 0o17\nhex: 0x1F\nf: 1e3\ng: .5\nnum: 1_000\nd: 2026-01-01\nt: 1:30\nn: NO\ny: y\nok: hello\nq: "yes"\ns: !!str yes\nk: [on, off]\nbase: &b {x: 1}\nm:\n  <<: *b\n', { yaml11: true }),
    ).toBe('"on": "yes"\nport: 10\noct: 15\nhex: 0x1F\nf: 1.0e+3\ng: .5\nnum: "1_000"\nd: "2026-01-01"\nt: "1:30"\n"n": "NO"\n"y": "y"\nok: hello\nq: "yes"\ns: !!str yes\nk: ["on", "off"]\nbase: &b {x: 1}\nm:\n  <<: *b\n');
    // A document that declares YAML 1.1 already means what YAML 1.1 parsers read.
    expect(yaml('%YAML 1.1\n---\non: yes\n', { yaml11: true })).toBe('%YAML 1.1\n---\non: yes\n');
  });

  it.each([
    ['yes', { quote: true }],
    ['Off', { quote: true }],
    ['2026-01-01 10:00:00Z', { quote: true }],
    ['0b101', { quote: true }],
    ['-0o17', undefined],
    ['007', undefined],
    ['008', { plain: '8' }],
    ['-010', { plain: '-10' }],
    ['12345678901234567890', undefined],
    ['1E-2', { plain: '1.0e-2' }],
    ['5.', undefined],
    ['.inf', undefined],
    ['true', undefined],
    ['null', undefined],
    ['hello', undefined],
    ['<<', undefined],
  ])('so YAML 1.1 and 1.2 read %j alike: %j', (value, fix) => {
    expect(sameIn11(value)).toEqual(fix);
  });

  it('runs as a tool with its settings', async () => {
    const out = await yamlValidator.run('a:\n- 1\n', { indent: '4', indentLists: true, expandFlow: false, yaml11: false }, { signal: new AbortController().signal });
    expect(out).toBe('a:\n    - 1\n');
    expect(yamlValidator.verdict?.('a: 1\n')).toEqual({ ok: true, text: 'Valid YAML.' });
  });
});
