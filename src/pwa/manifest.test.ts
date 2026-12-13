import { describe, expect, it } from 'vitest';
import { buildInlineManifest } from './manifestFallback';

describe('inline manifest fallback', () => {
  it('uses absolute URLs so it also works from a blob: URL', () => {
    const m = buildInlineManifest('https://example.rf.gd/app/index.html') as {
      start_url: string; scope: string; icons: { src: string }[]; display: string;
    };
    expect(m.start_url).toBe('https://example.rf.gd/app/');
    expect(m.scope).toBe('https://example.rf.gd/app/');
    expect(m.icons.map((i) => i.src)).toEqual([
      'https://example.rf.gd/app/icons/icon-192.png',
      'https://example.rf.gd/app/icons/icon-512.png',
      'https://example.rf.gd/app/icons/maskable-512.png',
    ]);
    expect(m.display).toBe('standalone');
  });
});
