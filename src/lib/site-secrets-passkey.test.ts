import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

// The vault's real passkey actions against a software passkey, with only the
// login, database and cookie jar faked.
const db = vi.hoisted(() => ({ vault: { passwordHash: null as string | null, passkeys: [] as unknown[] } }));
const jar = vi.hoisted(() => new Map<string, string>());

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
}));
vi.mock('@/auth', () => ({ auth: async () => ({ user: { steamId: '1' } }) }));
vi.mock('@/lib/audit', () => ({ writeAuditLog: async () => {} }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: async () => ({ id: 'u1', username: 'Admin', role: 'admin', isBanned: false }) },
    adminVault: {
      findUnique: async () => db.vault,
      create: async () => db.vault,
      update: async ({ data }: { data: object }) => Object.assign(db.vault, data),
    },
  },
}));

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest();
const head = (major: number, n: number) =>
  n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
const cbor = (v: unknown): Buffer => {
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === 'string') return Buffer.concat([head(3, v.length), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  const entries = [...(v as Map<unknown, unknown>)];
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([k, x]) => [cbor(k), cbor(x)])]);
};

describe('admin vault passkey', () => {
  it('registers and then unlocks', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    process.env.AUTH_SECRET ||= 'test-secret-test-secret-test-secret';
    process.env.SITE_SECRETS_KEY ||= 'a'.repeat(64);
    const actions = await import('./site-secrets-actions');
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' });
    const id = randomBytes(16);
    const client = (type: string, challenge: string) =>
      Buffer.from(JSON.stringify({ type, challenge, origin: 'http://localhost:3000' }));
    const authData = (flags: number, counter: number, extra = Buffer.alloc(0)) =>
      Buffer.concat([sha('localhost'), Buffer.from([flags, 0, 0, 0, counter]), extra]);

    const create = await actions.startPasskeyRegistration();
    const cose = cbor(new Map<number, unknown>([
      [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, 'base64url')], [-3, Buffer.from(jwk.y!, 'base64url')],
    ]));
    const attested = authData(0x45, 0, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
    const registered = await actions.finishPasskeyRegistration(
      {
        id: id.toString('base64url'),
        rawId: id.toString('base64url'),
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: client('webauthn.create', create.challenge).toString('base64url'),
          attestationObject: cbor(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', attested]])).toString('base64url'),
          transports: ['internal'],
        },
      },
      'Test key'
    );
    expect(registered).toEqual({ ok: true });

    const get = await actions.startPasskeyLogin();
    expect(get.allowCredentials?.[0]?.id).toBe(id.toString('base64url'));
    const data = authData(0x05, 1);
    const clientData = client('webauthn.get', get.challenge);
    const unlocked = await actions.finishPasskeyLogin({
      id: id.toString('base64url'),
      rawId: id.toString('base64url'),
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        clientDataJSON: clientData.toString('base64url'),
        authenticatorData: data.toString('base64url'),
        signature: sign('sha256', Buffer.concat([data, sha(clientData)]), privateKey).toString('base64url'),
      },
    });
    expect(unlocked).toEqual({ ok: true });
  });
});
