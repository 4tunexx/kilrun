// Builds the Pulsar app and packs the zip players download (public/downloads).
//   npm run pulsar:build            (needs Rust + MSVC build tools, same as the game client)
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run('node', [join(here, 'scripts', 'make-icon.mjs')]);
// `custom-protocol` makes the exe load the bundled UI instead of a dev server.
run('cargo', ['build', '--release', '--features', 'custom-protocol', '--manifest-path', join(here, 'src-tauri', 'Cargo.toml')]);

const exe = join(here, 'src-tauri', 'target', 'release', process.platform === 'win32' ? 'kilrun-pulsar.exe' : 'kilrun-pulsar');
const outDir = join(here, '..', 'public', 'downloads');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'Kilrun-Pulsar.exe');
copyFileSync(exe, out);
// Signs only when a certificate is configured (see scripts/sign-windows.mjs); otherwise leaves it unsigned.
run('node', [join(here, '..', 'scripts', 'sign-windows.mjs'), `"${out}"`]);

// A published checksum lets anyone verify the download wasn't swapped (useful even before the exe is signed).
const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
writeFileSync(`${out}.sha256`, `${sha}  Kilrun-Pulsar.exe\n`);
console.log(`SHA-256: ${sha}`);

if (process.platform === 'win32') {
  const zip = join(outDir, 'Kilrun-Pulsar.zip');
  const ps = spawnSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Force -Path '${out}','${join(here, 'README.txt')}' -DestinationPath '${zip}'`], { stdio: 'inherit' });
  if (ps.status !== 0) process.exit(ps.status ?? 1);
  console.log(`Zip ready: ${zip} (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB)`);
}
console.log(`Pulsar ready: ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
