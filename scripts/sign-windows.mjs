// Authenticode-signs Windows binaries so SmartScreen shows a publisher instead of "unknown".
//   node scripts/sign-windows.mjs <file.exe|.msi> [more files…]
//
// Needs a code-signing certificate (bought from a CA; an EV certificate clears SmartScreen at once, a
// normal OV one builds reputation over time). Configure ONE of:
//   KILRUN_SIGN_PFX=C:\path\cert.pfx   KILRUN_SIGN_PFX_PASSWORD=…   (file certificate)
//   KILRUN_SIGN_THUMBPRINT=…                                          (certificate in the Windows store / hardware token)
// Optional: KILRUN_SIGN_TIMESTAMP (default http://timestamp.digicert.com), SIGNTOOL (path to signtool.exe).
// With nothing configured it prints a notice and exits 0, so unsigned dev builds keep working.
// Set KILRUN_SIGN_REQUIRED=1 in release CI to make a missing certificate a hard failure instead.
import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function signArgs(file, env = process.env) {
  const stamp = env.KILRUN_SIGN_TIMESTAMP || 'http://timestamp.digicert.com';
  const base = ['sign', '/fd', 'SHA256', '/tr', stamp, '/td', 'SHA256'];
  if (env.KILRUN_SIGN_PFX) {
    const a = [...base, '/f', env.KILRUN_SIGN_PFX];
    if (env.KILRUN_SIGN_PFX_PASSWORD) a.push('/p', env.KILRUN_SIGN_PFX_PASSWORD);
    return [...a, file];
  }
  if (env.KILRUN_SIGN_THUMBPRINT) return [...base, '/sha1', env.KILRUN_SIGN_THUMBPRINT, file];
  return null;
}

export function findSigntool(env = process.env) {
  if (env.SIGNTOOL && existsSync(env.SIGNTOOL)) return env.SIGNTOOL;
  const kits = join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (!existsSync(kits)) return null;
  const versions = readdirSync(kits).filter((v) => /^10\./.test(v)).sort().reverse();
  for (const v of versions) {
    const p = join(kits, v, 'x64', 'signtool.exe');
    if (existsSync(p)) return p;
  }
  return null;
}

export function signFiles(files, env = process.env) {
  const configured = !!(env.KILRUN_SIGN_PFX || env.KILRUN_SIGN_THUMBPRINT);
  if (!configured) {
    const msg = 'No signing certificate configured (KILRUN_SIGN_PFX or KILRUN_SIGN_THUMBPRINT): leaving files UNSIGNED.';
    if (env.KILRUN_SIGN_REQUIRED === '1') {
      console.error(msg + ' KILRUN_SIGN_REQUIRED=1, failing.');
      return 1;
    }
    console.log(msg);
    return 0;
  }
  const tool = findSigntool(env);
  if (!tool) {
    console.error('signtool.exe not found. Install the Windows SDK or set SIGNTOOL to its path.');
    return 1;
  }
  for (const f of files) {
    if (!existsSync(f)) {
      console.error(`Missing file: ${f}`);
      return 1;
    }
    const r = spawnSync(tool, signArgs(f, env), { stdio: 'inherit' });
    if (r.status !== 0) return r.status ?? 1;
    const v = spawnSync(tool, ['verify', '/pa', f], { stdio: 'inherit' });
    if (v.status !== 0) return v.status ?? 1;
    console.log(`Signed and verified: ${f}`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('Usage: node scripts/sign-windows.mjs <file> [more files]');
    process.exit(2);
  }
  process.exit(signFiles(files));
}
