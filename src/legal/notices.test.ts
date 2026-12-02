import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listedPackages, NOTICES_PATH, notices, summaryJson, SUMMARY_PATH } from '../../scripts/make-third-party-notices.mjs';

const root = new URL('../../', import.meta.url);
const committed = (p: string) => readFileSync(new URL(p, root), 'utf8');
const pkg = JSON.parse(committed('package.json')) as { dependencies: Record<string, string> };

describe('third-party notices', () => {
  it('are up to date with the installed packages (run node scripts/make-third-party-notices.mjs)', () => {
    expect(committed(NOTICES_PATH) === notices(), `${NOTICES_PATH} is out of date`).toBe(true);
    expect(committed(SUMMARY_PATH)).toBe(summaryJson());
  });

  it('list every runtime dependency', () => {
    const listed = new Set(listedPackages());
    for (const dep of Object.keys(pkg.dependencies)) expect(listed.has(dep), dep).toBe(true);
  });

  it('include the full licence texts', () => {
    expect(notices()).toContain('Permission is hereby granted, free of charge');
  });
});
