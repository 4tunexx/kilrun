/**
 * Build the Kilrun desktop game installer.
 * Platform URL comes from KILRUN_PLATFORM_URL / NEXT_PUBLIC_SITE_URL (same as the
 * Engine build); localhost is never baked into a shareable installer.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const eq = t.indexOf('=');
    const key = t.slice(0, eq).trim();
    let value = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[key] == null) process.env[key] = value;
  }
}
const strip = (u) => String(u || '').trim().replace(/\/$/, '');
const configured = strip(process.env.KILRUN_PLATFORM_URL || process.env.NEXT_PUBLIC_SITE_URL || '');
const platformUrl = configured && !/localhost|127\.0\.0\.1/i.test(configured) ? configured : 'https://kilrun.vercel.app';

const capPath = path.join(root, 'game-desktop/src-tauri/capabilities/default.json');
const capOriginal = fs.readFileSync(capPath, 'utf8');
const cap = JSON.parse(capOriginal);
const urls = new Set(cap.remote?.urls ?? []);
urls.add(`${new URL(platformUrl).origin}/*`);
cap.remote = { urls: [...urls] };
fs.writeFileSync(capPath, `${JSON.stringify(cap, null, 2)}\n`);
const restore = () => { try { fs.writeFileSync(capPath, capOriginal); } catch {} };
process.on('exit', restore);

const tauriDir = path.join(root, 'game-desktop/src-tauri');
const env = { ...process.env, KILRUN_PLATFORM_URL: platformUrl };
const cargoBin = path.join(process.env.USERPROFILE || process.env.HOME || '', '.cargo', 'bin');
env.Path = `${cargoBin};${env.Path || env.PATH || ''}`;

const run = (cmd, cwd = root) => {
  const r = spawnSync(cmd, { cwd, env, stdio: 'inherit', shell: true });
  if (r.status) process.exit(r.status);
};

fs.copyFileSync(path.join(root, 'public/K2.png'), path.join(root, 'game-desktop/ui/K2.png'));
const vcvars = [
  process.env.KILRUN_VCVARS,
  'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat',
  'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat',
  'C:\\Program Files\\Microsoft Visual Studio\\2022\\Professional\\VC\\Auxiliary\\Build\\vcvars64.bat',
].filter(Boolean).find((p) => fs.existsSync(p));
const pre = vcvars ? `"${vcvars}" && ` : '';
try {
  // The version check compares with @tauri-apps/api, which only the Engine uses; this app's window is a plain page.
  run(`${pre}npx tauri build --config tauri.conf.json --no-bundle --no-sign --ignore-version-mismatches`, tauriDir);
  const exe = path.join(tauriDir, 'target/release/kilrun-game.exe');
  run(`${pre}npx tauri bundle --config tauri.conf.json --bundles nsis --no-sign`, tauriDir);
  const nsis = path.join(tauriDir, 'target/release/bundle/nsis');
  const setup = fs.readdirSync(nsis).filter((n) => n.toLowerCase().endsWith('-setup.exe'))
    .map((n) => path.join(nsis, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!setup) { console.error('No installer produced'); process.exit(1); }
  const dist = path.join(root, 'game-desktop/dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.copyFileSync(setup, path.join(dist, 'Kilrun Setup.exe'));
  fs.copyFileSync(exe, path.join(dist, 'Kilrun.exe'));
  const desktop = path.join(process.env.USERPROFILE || process.env.HOME || '', 'Desktop');
  if (fs.existsSync(desktop)) fs.copyFileSync(setup, path.join(desktop, 'Kilrun Setup.exe'));
  console.log('Kilrun game installer ready:', path.join(dist, 'Kilrun Setup.exe'));
  console.log('Platform:', platformUrl);
} finally { restore(); }
