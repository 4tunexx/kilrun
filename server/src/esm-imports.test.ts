import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const sources = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.d.ts'))
    .map((f) => path.join(dir, f));

describe('game server imports', () => {
  // The server runs compiled ES modules: Node will not guess a file extension,
  // so a missing ".js" type-checks and builds, then crashes the server on start.
  it('name the file extension on every relative import', () => {
    const bare: string[] = [];
    for (const file of [...sources('server/src'), ...sources('shared')]) {
      const text = readFileSync(path.join(root, file), 'utf8');
      for (const m of text.matchAll(/(?:from|import\()\s*'(\.{1,2}\/[^']*)'/g)) {
        if (!/\.(js|mjs|json)$/.test(m[1]!)) bare.push(`${file}: ${m[1]}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
