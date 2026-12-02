import { describe, expect, it } from 'vitest';
import { convertCase, countText, splitWords } from './impl/text';

describe('word counter', () => {
  it('counts words, characters and lines', () => {
    const c = countText('Hello, world. How are you?\nFine!');
    expect(c.words).toBe(6);
    expect(c.sentences).toBe(3);
    expect(c.lines).toBe(2);
  });

  it('counts an emoji with a skin tone as one character', () => {
    expect(countText('👋🏽').characters).toBe(1);
    expect(countText('é').characters).toBe(1); // e + combining accent
  });

  it('counts paragraphs separated by blank lines', () => {
    expect(countText('One.\n\nTwo.\n\n\nThree.').paragraphs).toBe(3);
  });

  it('reports zero for empty text', () => {
    expect(countText('')).toEqual({ words: 0, characters: 0, charactersNoSpaces: 0, lines: 0, sentences: 0, paragraphs: 0 });
  });
});

describe('case converter', () => {
  it('splits camelCase and acronyms', () => {
    expect(splitWords('parseHTTPResponse')).toEqual(['parse', 'HTTP', 'Response']);
    expect(splitWords('user_first-name 2fa')).toEqual(['user', 'first', 'name', '2', 'fa']);
  });

  it.each([
    ['camel', 'parseHttpResponse'],
    ['pascal', 'ParseHttpResponse'],
    ['snake', 'parse_http_response'],
    ['constant', 'PARSE_HTTP_RESPONSE'],
    ['kebab', 'parse-http-response'],
  ])('converts to %s', (mode, expected) => {
    expect(convertCase('parseHTTPResponse', mode)).toBe(expected);
  });

  it('converts identifier styles line by line', () => {
    expect(convertCase('first name\nlast name', 'snake')).toBe('first_name\nlast_name');
  });

  it('title and sentence case', () => {
    expect(convertCase("the QUICK fox's den", 'title')).toBe("The Quick Fox's Den");
    expect(convertCase('HELLO. how ARE you? fine', 'sentence')).toBe('Hello. How are you? Fine');
  });
});
