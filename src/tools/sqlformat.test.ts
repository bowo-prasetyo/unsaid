import { describe, expect, it } from 'vitest';
import { postgresql, mysql, sql } from 'sql-formatter';
import { firstDifference, formatSql, readerFor, SQL_DIALECTS, type SqlFormatOptions } from './impl/sqlformat';
import { sqlFormatter } from './developer';

const format = (text: string, options: Partial<SqlFormatOptions> = {}) => formatSql(text, { dialect: 'sql', indent: '  ', keywordCase: 'preserve', ...options });

describe('SQL formatter', () => {
  it('formats the example', async () => {
    const out = await sqlFormatter.run(sqlFormatter.example!, { dialect: 'sql', indent: '2', keywordCase: 'upper' }, { signal: new AbortController().signal });
    expect(out).toBe(
      [
        'SELECT',
        '  o.id,',
        '  c.name AS "Customer",',
        '  sum(i.qty * i.price) total',
        'FROM',
        '  orders o',
        '  JOIN customers c ON c.id = o.customer_id',
        '  LEFT JOIN items i ON i.order_id = o.id',
        'WHERE',
        "  o.status IN ('paid', 'shipped')",
        "  AND o.created_at >= '2026-01-01' -- this year",
        'GROUP BY',
        '  o.id,',
        '  c.name',
        'HAVING',
        '  sum(i.qty) > 1',
        'ORDER BY',
        '  total DESC',
        'LIMIT',
        '  10;',
        '',
      ].join('\n'),
    );
  });

  it('keeps strings, quoted names, comments and function names exactly', async () => {
    const out = await format("select MyFunc(a), 'two  spaces', \"Mixed Case\" from t /* keep\n      this */ where b='x'", { keywordCase: 'upper' });
    expect(out).toContain('MyFunc');
    expect(out).toContain("'two  spaces'");
    expect(out).toContain('"Mixed Case"');
    expect(out).toContain('/* keep');
    expect(out).toMatch(/^SELECT\n/);
    expect(await format('SELECT a FROM t', { keywordCase: 'lower' })).toBe('select\n  a\nfrom\n  t\n');
    expect(await format('select a from t')).toBe('select\n  a\nfrom\n  t\n');
  });

  it('indents with 4 spaces or tabs', async () => {
    expect(await format('select a from t', { indent: '    ' })).toBe('select\n    a\nfrom\n    t\n');
    expect(await format('select a from t', { indent: '\t' })).toBe('select\n\ta\nfrom\n\tt\n');
  });

  it.each<[string, string, string]>([
    ['postgresql', "select $tag$it's $$ here$tag$, e'a\\'b', x::int, j->>'k', j#>'{a,b}' from t where a ~* 'x' -- note", "$tag$it's $$ here$tag$"],
    ['mysql', "select `order`, 'it\\'s', @v := 1 # note\nfrom t where a <=> b", "'it\\'s'"],
    ['mariadb', "select `a`, \"x\\\"y\" from t", '"x\\"y"'],
    ['sqlite', 'select [a b], "c", :name, ?1 from t', '[a b]'],
    ['transactsql', "select top 10 [order id], N'x' from dbo.t where @p = 1", "N'x'"],
    ['plsql', "select q'[it's]', :1 from dual", "q'[it's]'"],
    ['bigquery', "select '''a\nb''', r'\\d', `p.d.t` from x # c", "'''a\nb'''"],
    ['snowflake', "select $$a  b$$, t:a.b::string from x // c", '$$a  b$$'],
    ['redshift', "select a from t where b = 'x'", "'x'"],
    ['duckdb', "select [1, 2], {'a': 1}, list_value(1) from t", "{'a': 1}"],
    ['spark', "select `a`, '${x}' from t", "'${x}'"],
    ['trino', "select u&'\\0041', a from t", "u&'\\0041'"],
  ])('%s: formats and keeps %s', async (dialect, query, kept) => {
    const out = await format(query, { dialect });
    expect(out).toContain(kept);
  });

  it('has a loader for every dialect it offers', () => {
    const offered = sqlFormatter.params.find((p) => p.key === 'dialect')!;
    expect((offered as unknown as { options: { value: string }[] }).options.map((o) => o.value).sort()).toEqual(Object.keys(SQL_DIALECTS).sort());
  });

  it('refuses a result that would change the SQL, such as an operator the dialect does not know split apart', async () => {
    // sql-formatter writes j->>'k' as j - > > 'k' in SQL Server, which has no ->> operator.
    await expect(format("select j->>'k' from t", { dialect: 'transactsql' })).rejects.toThrow(
      'Formatting would have changed more than whitespace at line 1, column 10, so the SQL is left as it is. Try another dialect.',
    );
    expect(await format("select j->>'k' from t", { dialect: 'postgresql' })).toContain("j ->> 'k'");
  });

  it('says where it could not read the SQL', async () => {
    await expect(format("select 'abc from t")).rejects.toThrow('Could not format this SQL: it does not expect "\'abc from" at line 1, column 8. Check the dialect, or for a missing quote.');
    await expect(format('select (a from t')).rejects.toThrow(/^Could not format this SQL: it seems to end too early, at line 1, column 17\./);
    expect(await format('  \n ')).toBe('');
  });
});

describe('the whitespace-only check', () => {
  const pg = readerFor(postgresql);
  const my = readerFor(mysql);
  const std = readerFor(sql);
  it('accepts changes in whitespace, including inside comments', () => {
    expect(firstDifference('select a,b from t where x>=1', 'select\n  a,\n  b\nfrom\n  t\nwhere\n  x >= 1', std, false)).toBe(-1);
    expect(firstDifference('a /* x\n    y */ b', 'a /* x\n  y */ b', std, false)).toBe(-1);
    expect(firstDifference('a=-1', 'a = -1', std, false)).toBe(-1);
    expect(firstDifference('SELECT a', 'select a', std, true)).toBe(-1);
  });
  it('finds any other change', () => {
    expect(firstDifference('select a from t', 'select a from u', std, false)).toBe(14);
    expect(firstDifference('SELECT a', 'select a', std, false)).toBe(0);
    expect(firstDifference("x = 'a  b'", "x = 'a b'", std, false)).toBe(4);
    expect(firstDifference("x = 'A'", "x = 'a'", std, true)).toBe(4);
    expect(firstDifference('a >= 1', 'a > = 1', std, false)).toBe(3);
    expect(firstDifference('a - -1', 'a --1', std, false)).toBe(2);
    expect(firstDifference('a b', 'ab', std, false)).toBe(0);
    expect(firstDifference('a -- c\nb', 'a b -- c', std, false)).toBe(2);
    expect(firstDifference('a', 'a b', std, false)).toBe(1);
    expect(firstDifference("x::int", "x: :int", pg, false)).toBe(2);
  });
  it('reads quotes and comments the way the dialect does', () => {
    // In MySQL a backslash escapes a quote and # starts a comment; in PostgreSQL neither does.
    expect(firstDifference("'a\\' b' # c", "'a\\' b'  # c", my, false)).toBe(-1);
    expect(firstDifference("$$a  b$$", "$$a b$$", pg, false)).toBe(0);
    expect(firstDifference('/* a /* b */ c */ d', '/* a /* b */ c */  d', pg, false)).toBe(-1);
  });
});
