// Builds the Pulsar client and copies it to public/downloads so the hub can serve it.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const run = spawnSync('cargo', ['build', '--release', '--manifest-path', join(here, 'Cargo.toml')], { stdio: 'inherit', shell: true });
if (run.status !== 0) process.exit(run.status ?? 1);

const exe = join(here, 'target', 'release', process.platform === 'win32' ? 'kilrun-pulsar.exe' : 'kilrun-pulsar');
const outDir = join(here, '..', 'public', 'downloads');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'Kilrun-Pulsar.exe');
copyFileSync(exe, out);
// The zip is what players download: the exe plus a short how-to.
if (process.platform === 'win32') {
  const zip = join(outDir, 'Kilrun-Pulsar.zip');
  const ps = spawnSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Force -Path '${out}','${join(here, 'README.txt')}' -DestinationPath '${zip}'`], { stdio: 'inherit' });
  if (ps.status !== 0) process.exit(ps.status ?? 1);
  console.log(`Zip ready: ${zip} (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB)`);
}
console.log(`Pulsar ready: ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
console.log('Deploy it with the site, or host it and set PULSAR_DOWNLOAD_URL.');
