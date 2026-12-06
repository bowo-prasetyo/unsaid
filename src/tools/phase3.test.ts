import { describe, expect, it } from 'vitest';
import { fromDataUrl, fromText } from './adapters';
import { palette } from './impl/color';
import { base64ToImage, detectImage, imageInfo, imageToBase64 } from './impl/images';
import { queryJson } from './impl/jsonquery';
import { generatePassphrase, passwordHash } from './impl/security';
import { jsonToXml, tableToXml, xmlElementName, xmlToJson } from './impl/xml';
import { parseJson, stringifyJson } from './lib/json';
import { EFF_LARGE_WORDLIST } from './wordlists/eff-large';

const value = (items: { label: string; value: string }[], label: string) => items.find((i) => i.label === label)?.value;
const q = (json: string, path: string) => stringifyJson(queryJson(parseJson(json), path), { indent: '' });

describe('JSON query', () => {
  const doc = '{"store":{"books":[{"title":"Emma","price":8.95,"id":"b1"},{"title":"Dune","price":12.50,"id":"b2"}],"owner":{"name":"Ada","id":"o1"},"odd key":1}}';
  it.each([
    ['store.books[0].title', '"Emma"'],
    ['$.store.books[-1].price', '12.50'],
    ['store.books[*].title', '["Emma","Dune"]'],
    ['store.books[0:1].id', '["b1"]'],
    ['..id', '["b1","b2","o1"]'],
    ['store["odd key"]', '1'],
    ['store.owner.*', '["Ada","o1"]'],
    ['*.owner.name', '["Ada"]'],
  ])('%s', (path, expected) => expect(q(doc, path)).toBe(expected));

  it('says where a path stops', () => {
    expect(() => q(doc, 'store.books[5].title')).toThrow('Nothing at store.books[5]');
    expect(() => q(doc, 'store.books[x]')).toThrow('is not an index');
  });
});

describe('XML ⇄ JSON', () => {
  const xml = '<?xml version="1.0"?><catalog lang="en"><book id="b1"><title>Emma</title><price>08.95</price></book><book id="b2"><title>Dune &amp; more</title></book></catalog>';
  it('maps attributes, repeated elements and keeps values as text', () => {
    expect(stringifyJson(xmlToJson(xml, false), { indent: '' })).toBe('{"catalog":{"book":[{"title":"Emma","price":"08.95","@id":"b1"},{"title":"Dune & more","@id":"b2"}],"@lang":"en"}}');
    expect(stringifyJson(xmlToJson('<a><b>1</b></a>', true), { indent: '' })).toBe('{"a":[{"b":"1"}]}');
  });
  it('reports errors and refuses entity definitions', () => {
    expect(() => xmlToJson('<a><b></a>', false)).toThrow(/Invalid XML: .*line 1/);
    expect(() => xmlToJson('<!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>', false)).toThrow('does not expand');
  });
  it('builds XML that round-trips, keeping numbers exact', () => {
    const out = jsonToXml(parseJson('{"catalog":{"@lang":"en","book":[{"@id":"b1","price":12345678901234567890},{"@id":"b2","title":"A & B"}]}}'), false, 'root');
    expect(out).toBe('<catalog lang="en">\n  <book id="b1">\n    <price>12345678901234567890</price>\n  </book>\n  <book id="b2">\n    <title>A &amp; B</title>\n  </book>\n</catalog>\n');
    expect(jsonToXml(parseJson('[1,2]'), true, 'list')).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<list>\n  <item>1</item>\n  <item>2</item>\n</list>\n');
    expect(() => jsonToXml(parseJson('{"2nd":1}'), false, 'root')).toThrow('cannot be an XML element name');
  });
  it('writes a table as XML, adjusting headers that cannot be element names', () => {
    expect(['first name', '2024', '', 'a/b', 'xmlns', 'ok.v-2'].map(xmlElementName)).toEqual(['first_name', '_2024', 'column_3', 'a_b', '_xmlns', 'ok.v-2']);
    const table = { columns: ['id', 'note'], rows: [['00123', '<b>'], ['7', '']] };
    expect(tableToXml(table, false, 'books', 'book')).toBe('<books>\n  <book>\n    <id>00123</id>\n    <note>&lt;b&gt;</note>\n  </book>\n  <book>\n    <id>7</id>\n    <note/>\n  </book>\n</books>\n');
    expect(tableToXml({ columns: ['a'], rows: [] }, false, 'root', 'item')).toBe('<root/>\n');
    expect(() => tableToXml(table, false, 'root', 'a b')).toThrow('Row element: “a b” cannot be an XML element name.');
  });
});

describe('passphrase generator', () => {
  it('uses the EFF large list', () => {
    expect(EFF_LARGE_WORDLIST).toHaveLength(7776);
    expect(new Set(EFF_LARGE_WORDLIST).size).toBe(7776);
    expect([EFF_LARGE_WORDLIST[0], EFF_LARGE_WORDLIST[7775]]).toEqual(['abacus', 'zoom']);
  });
  it('joins random words as asked', async () => {
    let i = 0;
    const pick = (n: number) => (i++ * 1000) % n;
    expect(await generatePassphrase(3, '-', false, false, pick)).toBe(`${EFF_LARGE_WORDLIST[0]}-${EFF_LARGE_WORDLIST[1000]}-${EFF_LARGE_WORDLIST[2000]}`);
    const p = await generatePassphrase(5, ' ', true, true);
    expect(p.split(' ')).toHaveLength(5);
    expect(p).toMatch(/^([A-Z][a-z-]*\d? ?){5}$/);
    expect(p).toMatch(/\d/);
  });
});

describe('palette generator', () => {
  it('builds an 11-step scale from light to dark, all displayable', () => {
    const scale = palette('#0f6b5c', 'scale');
    expect(scale.map((s) => s.label)).toEqual(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']);
    for (const s of scale) expect(s.value).toMatch(/^#[0-9a-f]{6}$/);
    expect(scale[0]!.note).toContain('black\u00a0text');
    expect(scale[10]!.note).toContain('white\u00a0text');
  });
  it('keeps lightness across harmonies and turns the hue', () => {
    const tri = palette('oklch(0.6 0.1 30)', 'triadic');
    expect(tri.map((s) => s.label)).toEqual(['Base', '+120°', '+240°']);
    expect(tri.map((s) => s.note!.match(/oklch\(([\d.]+)/)![1])).toEqual(['0.6', '0.6', '0.6']);
  });
});

describe('images', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAHElEQVR4nGPgz475H395z38QEJOS/8+AzAFJAgBbdxQZagVWyQAAAABJRU5ErkJggg==';
  const bytes = (...b: number[]) => Uint8Array.from(b);

  it('reads PNG facts from the header', () => {
    const info = imageInfo(fromDataUrl(PNG));
    expect(value(info, 'Format')).toBe('PNG');
    expect(value(info, 'Dimensions')).toBe('4 × 2 px');
    expect(value(info, 'Aspect ratio')).toBe('2 : 1');
    expect(value(info, 'Colour')).toBe('RGB with alpha');
  });

  it('reads JPEG, GIF, WebP, BMP and SVG sizes', () => {
    // A minimal JPEG header: SOI, APP0 (skipped), SOF0 with 3×5 px, 3 components.
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 5, 0, 3, 3, 1, 0x22, 0);
    expect(detectImage(jpeg)).toMatchObject({ format: 'JPEG', width: 3, height: 5 });
    const gif = new Uint8Array([...new TextEncoder().encode('GIF89a'), 10, 0, 20, 0, 0, 0, 0, 0x3b]);
    expect(detectImage(gif)).toMatchObject({ width: 10, height: 20 });
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode('RIFF'), 0);
    webp.set(new TextEncoder().encode('WEBPVP8X'), 8);
    webp.set([99, 0, 0, 49, 0, 0], 24);
    expect(detectImage(webp)).toMatchObject({ format: 'WebP (extended)', width: 100, height: 50 });
    const bmp = new Uint8Array(30);
    bmp.set([0x42, 0x4d], 0);
    bmp.set([7, 0, 0, 0, 0xf9, 0xff, 0xff, 0xff], 18); // height -7: top-down
    expect(detectImage(bmp)).toMatchObject({ width: 7, height: 7 });
    const svg = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><script>x</script></svg>');
    expect(detectImage(svg)).toMatchObject({ format: 'SVG', width: 24, height: 16 });
    expect(value(imageInfo({ bytes: svg, type: 'image/png' }), 'Format')).toBe('SVG');
    expect(imageInfo({ bytes: svg, type: 'image/png' })[0]!.note).toBe('the file says image/png');
  });

  it('recognises SVG after any XML prolog', () => {
    const svgs = [
      // Adobe Illustrator: a DOCTYPE with an internal subset.
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator 24.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [\n\t<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">\n]>\n<svg version="1.1" viewBox="0 0 24 16"></svg>',
      `<?xml version="1.0"?>\n<!--${'x'.repeat(5000)}-->\n<svg viewBox="0 0 24 16"></svg>`,
      '<?xml version="1.0"?><?xml-stylesheet href="a.css"?><svg viewBox="0 0 24 16"></svg>',
      '﻿<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 24 16"></svg:svg>',
    ];
    for (const s of svgs) expect(detectImage(new TextEncoder().encode(s))).toMatchObject({ format: 'SVG', width: 24, height: 16 });
    for (const s of ['<?xml version="1.0"?><html><svg></svg></html>', '<!-- <svg> -->', '<svgx/>']) expect(detectImage(new TextEncoder().encode(s))).toBeNull();
  });

  it('rejects files that are not images', () => {
    expect(() => imageInfo({ bytes: new TextEncoder().encode('hello'), type: 'text/plain' })).toThrow('does not look like an image');
  });

  it('round-trips through Base64 and detects the type from the content', () => {
    const img = fromDataUrl(PNG);
    expect(imageToBase64(img, 'url')).toBe(PNG);
    expect(imageToBase64({ ...img, type: 'image/jpeg' }, 'css')).toBe(`background-image: url("${PNG}");`);
    const back = base64ToImage(PNG.split(',')[1]!.replace(/(.{20})/g, '$1\n'));
    expect(back).toMatchObject({ type: 'image/png', name: 'image.png' });
    expect(back.bytes).toEqual(img.bytes);
    expect(() => base64ToImage('not base64!')).toThrow('not valid Base64');
  });
});

describe('password hashing', () => {
  const o = { mode: 'hash', algorithm: 'argon2id', hash: '', memory: 1, iterations: 1, parallelism: 1, cost: 4 };
  it('makes Argon2id hashes that verify, with a new salt each time', async () => {
    const a = await passwordHash('hunter2', o);
    const b = await passwordHash('hunter2', o);
    expect(a).toMatch(/^\$argon2id\$v=19\$m=1024,t=1,p=1\$/);
    expect(a).not.toBe(b);
    expect(await passwordHash('hunter2', { ...o, mode: 'verify', hash: a })).toMatch(/^Match/);
    expect(await passwordHash('hunter3', { ...o, mode: 'verify', hash: a })).toMatch(/^No match/);
  });

  it('checks a published bcrypt test vector (crypt_blowfish)', async () => {
    expect(await passwordHash('U*U', { ...o, mode: 'verify', hash: '$2a$05$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW' })).toMatch(/^Match/);
  });

  it('refuses bcrypt passwords longer than 72 bytes and unknown hashes', async () => {
    expect(await passwordHash('x', { ...o, algorithm: 'bcrypt' })).toMatch(/^\$2[ab]\$04\$/);
    await expect(passwordHash('é'.repeat(37), { ...o, algorithm: 'bcrypt' })).rejects.toThrow('72 bytes');
    await expect(passwordHash('x', { ...o, mode: 'verify', hash: '5f4dcc3b5aa765d61d8327deb882cf99' })).rejects.toThrow('not an Argon2');
  });
});

describe('input adapters', () => {
  it('read tables from CSV and JSON from text', async () => {
    expect(await fromText('table', 'a;b\n1;2')).toEqual({ columns: ['a', 'b'], rows: [['1', '2']] });
    await expect(fromText('json', '{"a":')).rejects.toThrow('Invalid JSON');
    await expect(fromText('table', ' ')).rejects.toThrow('Paste a table');
  });
});
