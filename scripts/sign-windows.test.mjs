import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signArgs, signFiles } from './sign-windows.mjs';

test('builds a PFX command with a timestamp', () => {
  assert.deepEqual(signArgs('a.exe', { KILRUN_SIGN_PFX: 'c.pfx', KILRUN_SIGN_PFX_PASSWORD: 'pw' }), [
    'sign', '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256', '/f', 'c.pfx', '/p', 'pw', 'a.exe',
  ]);
});
test('builds a store-certificate command', () => {
  assert.deepEqual(signArgs('a.exe', { KILRUN_SIGN_THUMBPRINT: 'ABC', KILRUN_SIGN_TIMESTAMP: 'http://t' }), [
    'sign', '/fd', 'SHA256', '/tr', 'http://t', '/td', 'SHA256', '/sha1', 'ABC', 'a.exe',
  ]);
});
test('returns null with nothing configured', () => assert.equal(signArgs('a.exe', {}), null));
test('skips unsigned dev builds but fails when signing is required', () => {
  assert.equal(signFiles(['a.exe'], {}), 0);
  assert.equal(signFiles(['a.exe'], { KILRUN_SIGN_REQUIRED: '1' }), 1);
});
test('fails clearly when configured but signtool is missing', () => {
  assert.equal(signFiles(['a.exe'], { KILRUN_SIGN_PFX: 'c.pfx', SIGNTOOL: 'Z:\\nope.exe', 'ProgramFiles(x86)': 'Z:\\nope' }), 1);
});
