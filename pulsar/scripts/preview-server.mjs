// Design preview: serves pulsar/ui in a browser with a fake Tauri backend.
// http://localhost:4177/?status=protected|flagged|unlinked|offline|outdated|starting
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const types = { '.html': 'text/html', '.png': 'image/png', '.js': 'text/javascript' };

const mock = `<script>
(() => {
  const q = new URLSearchParams(location.search);
  const status = q.get('status') || 'protected';
  const view = {
    version: '0.2.0', status, findings: status === 'flagged' ? ['cheatengine', 'x64dbg'] : [],
    profile: status === 'unlinked' ? null : { username: 'Airis', avatarUrl: '', kp: 1480, rank: 'Platinum', rankColor: '#7dd3fc' },
    lastScanMs: Date.now() - 6000, scans: 42, intervalMs: 15000, autostart: true,
    error: status === 'offline' ? 'Cannot reach Kilrun. Check your internet.' : '', hub: 'https://kilrun.vercel.app',
  };
  let cb = () => {};
  window.__TAURI__ = {
    core: { invoke: async (cmd) => { console.log('invoke', cmd); return cmd === 'get_state' ? view : cmd === 'set_start_with_windows' ? false : undefined; } },
    event: { listen: async (_n, f) => { cb = f; return () => {}; } },
  };
})();
</script>`;

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(ui, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(ui) || !fs.existsSync(file)) { res.writeHead(404).end('Not found'); return; }
  let body = fs.readFileSync(file);
  if (file.endsWith('index.html')) body = Buffer.from(body.toString().replace('<script>\n(() => {\n  const { invoke }', mock + '\n<script>\n(() => {\n  const { invoke }'));
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }).end(body);
}).listen(4177, () => console.log('Pulsar UI preview on http://localhost:4177'));
