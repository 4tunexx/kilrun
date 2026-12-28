import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collect, parseArgs, settingsToSend } from './deploy-nuc.mjs';

test('reads the machine and the way in', () => {
  assert.deepEqual(parseArgs(['airis@192.168.1.50', '--domain', 'game.example.com']), { target: 'airis@192.168.1.50', pack: '', install: ['--domain', 'game.example.com'] });
  assert.throws(() => parseArgs([]));
  assert.throws(() => parseArgs(['a@b; rm -rf /']));
  assert.throws(() => parseArgs(['-oProxyCommand=x@y']));
  assert.throws(() => parseArgs(['a@b', '--domain', '$(whoami)']));
});

test('sends only settings that fit a live server', () => {
  const secret = 'x'.repeat(40);
  assert.deepEqual(settingsToSend(`NEXT_PUBLIC_SITE_URL=https://k.example\nGAME_SERVER_ADMIN_SECRET="${secret}"\nGAME_JOIN_TOKEN_SECRET=dev\nAUTH_SECRET=${secret}`), [
    'WEB_APP_URL=https://k.example',
    `GAME_SERVER_ADMIN_SECRET=${secret}`,
  ]);
  assert.deepEqual(settingsToSend('NEXT_PUBLIC_SITE_URL=http://localhost:3000'), []);
});

test('the package has what the build needs and no private files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilrun-nuc-test-'));
  try {
    collect(dir, { withSettings: false });
    for (const f of ['server/package-lock.json', 'server/tsconfig.json', 'server/src/index.ts', 'shared/sim-core.ts', 'VERSION']) assert.ok(fs.existsSync(path.join(dir, f)), f);
    for (const f of ['server/.env', 'server/node_modules', 'server/dist', 'server/host/settings.env']) assert.ok(!fs.existsSync(path.join(dir, f)), f);
    assert.ok(!fs.readFileSync(path.join(dir, 'server/host/install.sh'), 'utf8').includes('\r'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
