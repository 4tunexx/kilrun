import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pack, unpack } from './wire';

const slow = vi.hoisted(() => ({ release: () => {} }));
vi.mock('./registry', () => ({
  readers: {
    plus: async (a: number, b: number) => a + b,
    when: async (d: Date) => ({ at: d, next: null }),
    nothing: async () => undefined,
    secret: async () => {
      throw new Error('password is hunter2');
    },
    slow: () => new Promise((done) => (slow.release = () => done('late'))),
  },
}));

import { POST } from '@/lib/api-routes/game/reads';
import { askServer } from './client';

const ask = (body: unknown, origin: string | null = 'http://hub.test') =>
  POST(
    new NextRequest('http://hub.test/api/game/reads', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { host: 'hub.test', ...(origin ? { origin } : {}) },
    })
  );

afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('keeps dates as dates', () => {
    const value = { a: [new Date(5)], b: { c: null, d: 'x' } };
    expect(unpack(JSON.parse(JSON.stringify(pack(value))))).toEqual(value);
  });

  it('answers everything asked at once in a single request, each on its own', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      return ask(init.body);
    });
    const late = askServer('slow', []);
    const failed = askServer('secret', []).catch((e: Error) => e.message);
    const bad = askServer('constructor', []).catch((e: Error) => e.message);
    expect(await askServer('plus', [2, 3])).toBe(5);
    expect(await askServer('when', [new Date(7)])).toEqual({ at: new Date(7), next: null });
    expect(await failed).not.toContain('hunter2');
    expect(await bad).toContain('Could not load');
    slow.release();
    expect(await late).toBe('late');
    expect(sent.map((s) => (s as unknown[]).length)).toEqual([4, 1]);
    expect(await askServer('nothing', [])).toBeUndefined();
  });

  it('fails when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    await expect(askServer('plus', [1, 1])).rejects.toThrow('offline');
  });

  it('only listens to our own pages', async () => {
    expect((await ask([], 'http://evil.test')).status).toBe(403);
    expect((await ask([], null)).status).toBe(403);
    expect((await ask('{}')).status).toBe(400);
    expect((await ask(Array(41).fill({ name: 'plus', args: [] }))).status).toBe(400);
  });
});
