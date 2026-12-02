import { describe, expect, it } from 'vitest';
import { parseRoute } from './router';

describe('router', () => {
  it('parses routes under a base path', () => {
    expect(parseRoute('/tools/', '/tools/')).toEqual({ page: 'home' });
    expect(parseRoute('/tools', '/tools/')).toEqual({ page: 'home' });
    expect(parseRoute('/tools/index.html', '/tools/')).toEqual({ page: 'home' });
    expect(parseRoute('/tools/workflow', '/tools/')).toEqual({ page: 'workflow' });
    expect(parseRoute('/tools/licences', '/tools/')).toEqual({ page: 'licences' });
    expect(parseRoute('/tools/library', '/tools/')).toEqual({ page: 'library' });
    expect(parseRoute('/tools/licenses', '/tools/')).toEqual({ page: 'licences' });
    expect(parseRoute('/tools/json-formatter', '/tools/')).toEqual({ page: 'tool', slug: 'json-formatter' });
    expect(parseRoute('/tools/json-formatter.html', '/tools/')).toEqual({ page: 'tool', slug: 'json-formatter' });
    expect(parseRoute('/other/json-formatter', '/tools/')).toEqual({ page: 'not-found' });
    expect(parseRoute('/tools/a/b', '/tools/')).toEqual({ page: 'not-found' });
  });
});
