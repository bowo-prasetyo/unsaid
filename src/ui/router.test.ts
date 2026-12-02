import { describe, expect, it } from 'vitest';
import { parseRoute } from './router';

describe('router', () => {
  it('parses routes under a base path', () => {
    expect(parseRoute('/unsaid/', '/unsaid/')).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid', '/unsaid/')).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid/index.html', '/unsaid/')).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid/workflow', '/unsaid/')).toEqual({ page: 'workflow' });
    expect(parseRoute('/unsaid/licences', '/unsaid/')).toEqual({ page: 'licences' });
    expect(parseRoute('/unsaid/library', '/unsaid/')).toEqual({ page: 'library' });
    expect(parseRoute('/unsaid/licenses', '/unsaid/')).toEqual({ page: 'licences' });
    expect(parseRoute('/unsaid/json-formatter', '/unsaid/')).toEqual({ page: 'tool', slug: 'json-formatter' });
    expect(parseRoute('/unsaid/json-formatter.html', '/unsaid/')).toEqual({ page: 'tool', slug: 'json-formatter' });
    expect(parseRoute('/other/json-formatter', '/unsaid/')).toEqual({ page: 'not-found' });
    expect(parseRoute('/unsaid/a/b', '/unsaid/')).toEqual({ page: 'not-found' });
  });
});
