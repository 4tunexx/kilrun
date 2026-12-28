/**
 * Put the game server on your own Ubuntu machine, or update it. From your PC, in the project folder:
 *   npm run nuc -- you@192.168.1.50 --tunnel
 *   npm run nuc -- you@192.168.1.50 --domain game.example.com
 *   npm run nuc -- you@192.168.1.50            (update only)
 *   npm run nuc -- --pack kilrun-server.tgz    (only make the package, to carry it over on a USB stick)
 * Uses ssh and tar, which Windows 10 and 11 already have.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function parseArgs(argv) {
  const out = { target: '', pack: '', install: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tunnel') out.install.push('--tunnel');
    else if (a === '--domain') {
      const name = argv[++i] ?? '';
      if (!/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(name)) throw new Error('--domain needs a name such as game.example.com');
      out.install.push('--domain', name);
    } else if (a === '--pack') out.pack = argv[++i] || 'kilrun-server.tgz';
    else if (!a.startsWith('-') && !out.target) out.target = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  // Goes on a command line of the other machine.
  if (out.target && !/^[A-Za-z0-9_][\w.-]*@[A-Za-z0-9][A-Za-z0-9.:-]*$/.test(out.target)) throw new Error('Write the machine as name@address, for example airis@192.168.1.50');
  if (!out.target && !out.pack) throw new Error('Which machine? For example: npm run nuc -- airis@192.168.1.50 --tunnel');
  return out;
}

const WANTED = ['WEB_APP_URL', 'GAME_SERVER_ADMIN_SECRET', 'GAME_JOIN_TOKEN_SECRET'];

/** Settings worth sending along. Anything missing here, the installer asks for on the machine. */
export function settingsToSend(envText) {
  const env = {};
  for (const line of envText.split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  env.WEB_APP_URL ||= env.NEXT_PUBLIC_SITE_URL || '';
  if (!/^https:\/\//.test(env.WEB_APP_URL)) delete env.WEB_APP_URL;
  return WANTED.filter((k) => env[k] && (k === 'WEB_APP_URL' || env[k].length >= 24)).map((k) => `${k}=${env[k]}`);
}

const skip = (name) => /^(node_modules|dist|\.env.*)$/.test(name) || /\.test\.ts$/.test(name);

/** Copies what the server needs into `dir`, with Linux line endings in the scripts. */
export function collect(dir, { withSettings }) {
  for (const part of ['server', 'shared']) {
    fs.cpSync(path.join(root, part), path.join(dir, part), { recursive: true, filter: (from) => !skip(path.basename(from)) });
  }
  const script = path.join(dir, 'server/host/install.sh');
  fs.writeFileSync(script, fs.readFileSync(script, 'utf8').replace(/\r\n/g, '\n'));
  let commit = '';
  try {
    commit = ` ${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()}`;
  } catch {
    // Not a git checkout.
  }
  fs.writeFileSync(path.join(dir, 'VERSION'), `${new Date().toISOString().slice(0, 16).replace('T', ' ')}${commit}\n`);
  const envPath = path.join(root, '.env');
  const lines = withSettings && fs.existsSync(envPath) ? settingsToSend(fs.readFileSync(envPath, 'utf8')) : [];
  if (lines.length) fs.writeFileSync(path.join(dir, 'server/host/settings.env'), `${lines.join('\n')}\n`, { mode: 0o600 });
  return lines.map((l) => l.split('=')[0]);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.error?.code === 'ENOENT') throw new Error(`${cmd} is not installed on this PC`);
  if (r.status !== 0) throw new Error(`${cmd} stopped with an error (see above)`);
}

function main() {
  const { target, pack, install } = parseArgs(process.argv.slice(2));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kilrun-nuc-'));
  try {
    const files = path.join(work, 'files');
    fs.mkdirSync(files);
    // A package that is carried around never holds secrets.
    const sent = collect(files, { withSettings: Boolean(target) });
    const archive = pack ? path.resolve(pack) : path.join(work, 'kilrun-server.tgz');
    const made = spawnSync('tar', ['-czf', path.basename(archive), '-C', files, '.'], { cwd: path.dirname(archive), stdio: 'inherit' });
    if (made.status !== 0) throw new Error('Could not make the package');
    console.log(`Package: ${(fs.statSync(archive).size / 1024).toFixed(0)} KB${sent.length ? `, with ${sent.join(', ')}` : ''}`);
    if (!target) return console.log(`Saved as ${archive}`);
    console.log(`Sending to ${target} (it may ask for the password of that machine)`);
    run('scp', ['-q', archive, `${target}:kilrun-server.tgz`]);
    const dir = 'kilrun-setup';
    run('ssh', [
      '-t',
      target,
      `chmod 600 kilrun-server.tgz && rm -rf ${dir} && mkdir -m 700 ${dir} && tar -xzf kilrun-server.tgz -C ${dir} && rm kilrun-server.tgz && sudo bash ${dir}/server/host/install.sh ${install.join(' ')}; code=$?; rm -rf ${dir}; exit $code`,
    ]);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (err) {
    console.error(`\n${err.message}`);
    process.exit(1);
  }
}
