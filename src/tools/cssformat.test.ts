import { describe, expect, it } from 'vitest';
import { formatCss, sameCss, tokenize, type CssFormatOptions } from './impl/cssformat';
import { cssFormatter } from './developer';

const pretty = (text: string, options: Partial<CssFormatOptions> = {}) => formatCss(text, { indent: '  ', removeComments: false, selectorsPerLine: true, ...options });
const minify = (text: string, options: Partial<CssFormatOptions> = {}) => pretty(text, { indent: '', ...options });

describe('CSS formatter', () => {
  it('formats the example', async () => {
    const out = await cssFormatter.run(cssFormatter.example!, { indent: '2', selectorsPerLine: true, removeComments: false }, { signal: new AbortController().signal });
    expect(out).toBe(
      [
        '/* Layout */',
        ':root {',
        '  --gap: 8px;',
        '  --brand: #0a7;',
        '}',
        '',
        '.card,',
        '.panel > h2 + p {',
        '  display: grid;',
        '  gap: var(--gap) calc(var(--gap)*2);',
        '  grid-template-areas: "head head"',
        '    "side main";',
        '  color: var(--brand) !important;',
        '}',
        '',
        '@media screen and (min-width: 600px) {',
        '  .card:hover {',
        '    color: rgb(0 0 0 / 50%);',
        '  }',
        '',
        '  .card .title::after {',
        '    content: "; {";',
        '  }',
        '}',
        '',
        '.nav {',
        '  display: flex;',
        '  & a {',
        '    color: inherit;',
        '  }',
        '  > li {',
        '    margin: 0;',
        '  }',
        '}',
      ].join('\n'),
    );
    const min = await cssFormatter.run(cssFormatter.example!, { indent: 'minify', selectorsPerLine: true, removeComments: true }, { signal: new AbortController().signal });
    expect(min).toBe(
      ':root{--gap:8px;--brand:#0a7}.card,.panel>h2+p{display:grid;gap:var(--gap) calc(var(--gap)*2);grid-template-areas:"head head" "side main";color:var(--brand)!important}@media screen and (min-width:600px){.card:hover{color:rgb(0 0 0 / 50%)}.card .title::after{content:"; {"}}.nav{display:flex;& a{color:inherit}>li{margin:0}}',
    );
  });

  it('gives the same result formatted twice, or minified first', () => {
    for (const indent of ['  ', '    ', '\t']) {
      const once = pretty(cssFormatter.example!, { indent });
      expect(pretty(once, { indent })).toBe(once);
      expect(pretty(minify(cssFormatter.example!), { indent })).toBe(once.replace(/\n {2,}"side/, ' "side').replace(/"head head"\n\t+"side/, '"head head" "side'));
    }
    const min = minify(cssFormatter.example!);
    expect(minify(min)).toBe(min);
    expect(minify(pretty(cssFormatter.example!))).toBe(min);
  });

  it('keeps every space that means something', () => {
    expect(pretty('a .b{x:y}')).toBe('a .b {\n  x: y;\n}');
    expect(pretty('a.b{x:y}')).toBe('a.b {\n  x: y;\n}');
    expect(minify('a :hover , a:hover{}')).toBe('a :hover,a:hover{}');
    expect(minify('a{width:calc(100% - 2rem);margin:0 auto}')).toBe('a{width:calc(100% - 2rem);margin:0 auto}');
    expect(minify('@media screen and (min-width : 1px) and (max-width:2px){}')).toBe('@media screen and (min-width:1px) and (max-width:2px){}');
    // "and(" would be a function, so the space before ( stays.
    expect(minify('@media screen and (color){}')).toBe('@media screen and (color){}');
    expect(minify('a{grid-area:1 / 2 / 3}')).toBe('a{grid-area:1 / 2 / 3}');
    expect(minify('div  >  p  ~  span  +  b , i{}')).toBe('div>p~span+b,i{}');
    // Inside :is( ) a > is kept as written.
    expect(minify('li:is( a > b ){}')).toBe('li:is(a > b){}');
  });

  it('never runs two tokens together', () => {
    expect(minify('@media (x){}')).toBe('@media(x){}');
    expect(minify('@import url(a.css) screen;')).toBe('@import url(a.css) screen;');
    expect(minify('@layer base , theme;')).toBe('@layer base,theme;');
    expect(minify('a{margin:-1px -2px}')).toBe('a{margin:-1px -2px}');
  });

  it('keeps strings, url( ), escapes and unicode ranges as written', () => {
    const css = '.a\\:hover{content:"a ; b } { /* not a comment */";background:url(data:image/png;base64,AA==)}@font-face{unicode-range:U+0-7F,U+4??}';
    expect(minify(css)).toBe(css);
    expect(pretty(css)).toBe(
      ['.a\\:hover {', '  content: "a ; b } { /* not a comment */";', '  background: url(data:image/png;base64,AA==);', '}', '', '@font-face {', '  unicode-range: U+0-7F, U+4??;', '}'].join('\n'),
    );
  });

  it('keeps a custom property’s value as written, apart from the spaces around its colon', () => {
    expect(pretty('a{--x:  a ,b   c;--y:{ p:q }}')).toBe('a {\n  --x: a ,b c;\n  --y: { p:q };\n}');
  });

  it('keeps comments, on their own line or after a declaration', () => {
    const css = '/* head */\na{color:red; /* why */\n/* next */\nmargin:0}\n/* footer */';
    expect(pretty(css)).toBe('/* head */\na {\n  color: red; /* why */\n  /* next */\n  margin: 0;\n}\n\n/* footer */');
    expect(minify(css)).toBe('/* head */a{color:red;/* why *//* next */margin:0}/* footer */');
    expect(pretty(css, { removeComments: true })).toBe('a {\n  color: red;\n  margin: 0;\n}');
  });

  it('keeps a comment that is all that keeps two tokens apart', () => {
    expect(minify('a{margin:1/**/2}', { removeComments: true })).toBe('a{margin:1/**/2}');
    expect(minify('a{margin:1 /**/ 2}', { removeComments: true })).toBe('a{margin:1 2}');
    expect(minify('a/**/.b{}', { removeComments: true })).toBe('a.b{}');
  });

  it('keeps blank lines inside a block, at most one', () => {
    expect(pretty('a{\n  color:red;\n\n\n\n  margin:0\n}')).toBe('a {\n  color: red;\n\n  margin: 0;\n}');
  });

  it('writes an empty block on one line and drops empty statements', () => {
    expect(pretty('a{};;b{;;}')).toBe('a {}\n\nb {}');
    expect(minify('a{color:red;;}')).toBe('a{color:red}');
  });

  it('can keep a selector list on one line', () => {
    expect(pretty('h1,h2 , h3{x:y}', { selectorsPerLine: false })).toBe('h1, h2, h3 {\n  x: y;\n}');
    expect(pretty('h1,h2{x:y}', { indent: '\t' })).toBe('h1,\nh2 {\n\tx: y;\n}');
  });

  it('formats nested rules, @supports, @keyframes and statements', () => {
    expect(pretty('@charset "utf-8";@import "a.css";@supports (display:grid) and (not (display:inline-grid)){@keyframes spin{from{rotate:0deg}to{rotate:1turn}}}')).toBe(
      [
        '@charset "utf-8";',
        '@import "a.css";',
        '',
        '@supports (display: grid) and (not (display: inline-grid)) {',
        '  @keyframes spin {',
        '    from {',
        '      rotate: 0deg;',
        '    }',
        '',
        '    to {',
        '      rotate: 1turn;',
        '    }',
        '  }',
        '}',
      ].join('\n'),
    );
    expect(pretty('.a{color:red;&:hover{color:blue}.b &{x:y}}')).toBe('.a {\n  color: red;\n  &:hover {\n    color: blue;\n  }\n  .b & {\n    x: y;\n  }\n}');
  });

  it('reads line breaks the way CSS does', () => {
    expect(pretty('﻿a{\r\ncolor:red\r}')).toBe('a {\n  color: red;\n}');
  });

  it('says where the CSS is broken', () => {
    const at = (css: string) => {
      try {
        pretty(css);
      } catch (e) {
        return (e as Error).message;
      }
      return 'no error';
    };
    expect(at('a{color:red')).toBe('Invalid CSS: “{” is never closed (line 1, column 2).');
    expect(at('a{}\n}')).toBe('Invalid CSS: unexpected “}” (line 2, column 1).');
    expect(at('a{color:rgb(1,2;}')).toBe('Invalid CSS: “rgb(” is never closed (line 1, column 9).');
    expect(at('a{b:c)}')).toBe('Invalid CSS: unexpected “)” (line 1, column 6).');
    expect(at('a[x{}')).toBe('Invalid CSS: “[” is never closed (line 1, column 2).');
    expect(at('a{}\n/* open')).toBe('Invalid CSS: a comment is never closed with */ (line 2, column 1).');
    expect(at('a{content:"x}')).toBe('Invalid CSS: a string is never closed (line 1, column 11).');
    expect(at('a{content:"x\n"}')).toContain('a string runs over the end of a line');
    expect(at('a{b:url(a b)}')).toContain('an unquoted url( ) can’t have a space');
    expect(at('a{b:url(a')).toBe('Invalid CSS: url( is never closed with ) (line 1, column 5).');
    expect(at('   ')).toBe('Enter some CSS.');
  });

  it('refuses a result whose tokens or meaningful spaces differ', () => {
    expect(sameCss('a .b{}', 'a .b {}', false)).toBe(true);
    expect(sameCss('a .b{}', 'a.b{}', false)).toBe(false);
    expect(sameCss('a{x:1px}', 'a{x:1 px}', false)).toBe(false);
    expect(sameCss('a{x:y}', 'a{x:y;}', false)).toBe(true);
    expect(sameCss('a{x:y}/* c */', 'a{x:y}', false)).toBe(false);
    expect(sameCss('a{x:y}/* c */', 'a{x:y}', true)).toBe(true);
    expect(sameCss('a{x:y}', 'a{x:y', false)).toBe(false);
  });

  it('reads tokens as CSS Syntax Level 3 does', () => {
    const kinds = (css: string) => tokenize(css).map((t) => `${t.kind}:${t.text}`);
    expect(kinds('1e3 1e 1.5em 50% -.5 +2 #f00 @x --y url( a ) url("b") <!-- -->')).toEqual([
      'number:1e3', 'ws: ', 'dimension:1e', 'ws: ', 'dimension:1.5em', 'ws: ', 'percentage:50%', 'ws: ', 'number:-.5', 'ws: ', 'number:+2', 'ws: ', 'hash:#f00', 'ws: ', 'at:@x', 'ws: ', 'ident:--y', 'ws: ', 'url:url( a )', 'ws: ', 'function:url(', 'string:"b"', 'delim:)', 'ws: ', 'cdo:<!--', 'ws: ', 'cdc:-->',
    ]);
  });
});
