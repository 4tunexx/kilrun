'use client';

/**
 * Admin -> Servers: which machine runs the matches, moving players to another one,
 * and a guide for running the game server at home on a small Ubuntu PC (a NUC).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, Copy, HardDrive, Loader2, Plus, RefreshCw, Server, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { checkGameServer, saveGameServers, type GameServerCheck, type GameServersView } from '@/lib/game-server-actions';
import { getGameServers } from '@/lib/reads';
import { cleanServerUrl, serverUrlOf, type GameServersConfig } from '@/lib/game-servers-config';

const duration = (s: number) => (s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86400)} days`);

function Command({ children }: { children: string }) {
  const { toast } = useToast();
  return (
    <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-2">
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-xs text-emerald-200">{children}</code>
      <button
        type="button"
        aria-label="Copy command"
        className="shrink-0 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
        onClick={() =>
          void navigator.clipboard.writeText(children).then(
            () => toast({ title: 'Copied' }),
            () => toast({ title: 'Could not copy', variant: 'destructive' })
          )
        }
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function CheckResult({ check }: { check: GameServerCheck }) {
  const { info } = check;
  return (
    <div className="space-y-2 text-xs">
      {info && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300 sm:grid-cols-4">
          {[
            ['Answer time', `${check.pingMs} ms`],
            ['Running for', duration(info.uptimeSeconds)],
            ['Matches / players', `${info.matches} / ${info.players}`],
            ['Version', info.version || 'not marked'],
            ['Processor', `${info.machine} (${info.cores} threads)`],
            ['Processor load', `${Math.round(info.loadPerCore * 100)}%`],
            ['Memory', `${(info.memoryUsedMb / 1024).toFixed(1)} of ${(info.memoryTotalMb / 1024).toFixed(1)} GB`],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {check.problems.map((p) => (
        <p key={p} className="flex items-start gap-1.5 text-amber-200">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {p}
        </p>
      ))}
      {!check.problems.length && (
        <p className="flex items-center gap-1.5 text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" /> Ready for players
        </p>
      )}
    </div>
  );
}

export function ServerList({ view, setView }: { view: GameServersView; setView: (v: GameServersView) => void }) {
  const { toast } = useToast();
  const { config, siteUrl } = view;
  const [checks, setChecks] = useState<Record<string, GameServerCheck | 'busy'>>({});
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const check = useCallback(async (id: string, address: string) => {
    setChecks((c) => ({ ...c, [id]: 'busy' }));
    const result = await checkGameServer(address).catch(
      (e): GameServerCheck => ({ answers: false, pingMs: null, secretOk: false, info: null, problems: [e instanceof Error ? e.message : 'Check failed'] })
    );
    setChecks((c) => ({ ...c, [id]: result }));
  }, []);

  const activeUrl = serverUrlOf(config, config.activeId, siteUrl);
  useEffect(() => {
    if (activeUrl) void check(config.activeId, activeUrl);
  }, [activeUrl, config.activeId, check]);

  const save = async (next: GameServersConfig, done: string) => {
    setSaving(true);
    try {
      const result = await saveGameServers(next);
      if (!result.ok) return void toast({ title: result.error, variant: 'destructive' });
      setView(result.view);
      toast({ title: done });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Could not save', variant: 'destructive' });
    } finally {
      setSaving(false);
      setConfirming(null);
    }
  };

  const add = () => {
    const clean = cleanServerUrl(url);
    if (!clean) return void toast({ title: 'The address must look like wss://game.example.com', variant: 'destructive' });
    const id = `s${Date.now().toString(36)}`;
    void save({ ...config, servers: [...config.servers, { id, name: name.trim() || 'My NUC', url: clean, note: '' }] }, 'Server added').then(() => check(id, clean));
    setName('');
    setUrl('');
  };

  const rows = [{ id: '', name: "The site's own server", url: siteUrl }, ...config.servers];
  return (
    <Card className="border-emerald-500/30 bg-slate-900/50">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Server className="h-4 w-4 text-emerald-300" /> Game servers
        </CardTitle>
        <p className="text-xs text-slate-400">Matches run on the server marked “Players go here”. Moving players needs no new build: the website, the game app and the engine ask for the address before every match. Matches already running finish where they are.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((s) => {
          const active = s.id === config.activeId;
          const result = checks[s.id];
          return (
            <div key={s.id || 'site'} className={`space-y-3 rounded-xl border p-3 ${active ? 'border-emerald-400/50 bg-emerald-500/5' : 'border-white/10'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{s.name}</p>
                  <p className="break-all font-mono text-xs text-slate-400">{s.url || 'No address set'}</p>
                </div>
                {active && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-200">Players go here</span>}
                <Button size="sm" variant="outline" disabled={!s.url || result === 'busy'} onClick={() => void check(s.id, s.url)}>
                  {result === 'busy' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />} Check
                </Button>
                {!active && s.url && (
                  <Button size="sm" disabled={saving} onClick={() => (confirming === s.id ? void save({ ...config, activeId: s.id }, `Players now go to ${s.name}`) : setConfirming(s.id))}>
                    {confirming === s.id ? 'Yes, move all new matches' : 'Send players here'}
                  </Button>
                )}
                {!active && s.id && (
                  <Button size="sm" variant="ghost" aria-label={`Remove ${s.name}`} disabled={saving} onClick={() => void save({ ...config, servers: config.servers.filter((x) => x.id !== s.id) }, 'Removed from the list')}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              {result && result !== 'busy' && <CheckResult check={result} />}
            </div>
          );
        })}

        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-white/15 p-3">
          <label className="w-40 text-xs text-slate-400">
            Name
            <Input value={name} maxLength={60} placeholder="My NUC" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="min-w-56 flex-1 text-xs text-slate-400">
            Address
            <Input value={url} placeholder="wss://game.example.com" onChange={(e) => setUrl(e.target.value)} />
          </label>
          <Button disabled={!url.trim() || saving} onClick={add}>
            <Plus className="mr-1.5 h-4 w-4" /> Add server
          </Button>
        </div>

        <label className="block text-xs text-slate-400">
          If that server stops answering, send players to
          <select
            className="mt-1 block w-full rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
            value={config.backupId}
            disabled={saving}
            onChange={(e) => void save({ ...config, backupId: e.target.value }, 'Backup saved')}
          >
            <option value="none">Nowhere: they see that the server is away</option>
            {rows.filter((s) => s.id !== config.activeId && s.url).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      </CardContent>
    </Card>
  );
}

const DONE_KEY = 'kilrun.nuc-guide.v1';

export function ServerGuide() {
  const [done, setDone] = useState<string[]>([]);
  const [user, setUser] = useState('');
  const [host, setHost] = useState('');
  const [domain, setDomain] = useState('');
  const [way, setWay] = useState<'tunnel' | 'domain'>('tunnel');

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(DONE_KEY) || '[]') as unknown;
      if (Array.isArray(raw)) setDone(raw.filter((x): x is string => typeof x === 'string'));
    } catch {
      // Ticks are a convenience only.
    }
  }, []);
  const tick = (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    setDone(next);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(next));
    } catch {
      // Same.
    }
  };

  const at = `${user.trim() || 'NAME'}@${host.trim() || 'NUC-ADDRESS'}`;
  const game = domain.trim().replace(/^\w+:\/\//, '') || 'game.example.com';
  const install = `npm run nuc -- ${at} ${way === 'tunnel' ? '--tunnel' : `--domain ${game}`}`;

  const steps: { id: string; title: string; where: string; body: ReactNode }[] = [
    {
      id: 'ubuntu',
      title: 'Put Ubuntu Server on the NUC',
      where: 'At the NUC',
      body: (
        <>
          <p>Download “Ubuntu Server LTS” from ubuntu.com and write it to a USB stick with balenaEtcher or Rufus. Start the NUC from the stick (tap F10 on most NUCs) and follow the installer. This wipes the NUC’s disk.</p>
          <p>Tick <b>Install OpenSSH server</b> when it asks: that is how your PC reaches the NUC. Remember the user name and password you choose.</p>
          <p>In the NUC’s BIOS (F2 at start) set “After power failure” to <b>Power on</b>, so it comes back by itself after a power cut.</p>
        </>
      ),
    },
    {
      id: 'network',
      title: 'Connect it and note its address',
      where: 'At the NUC and in your router',
      body: (
        <>
          <p>Use a network cable, not Wi-Fi: Wi-Fi hiccups are felt by every player at once. On the NUC, this shows its address (the 192.168… or 10… number):</p>
          <Command>hostname -I</Command>
          <p>In your router, reserve that address for the NUC (often called “DHCP reservation”), so it never changes. Then fill in the boxes above.</p>
        </>
      ),
    },
    {
      id: 'way',
      title: way === 'tunnel' ? 'Make a Cloudflare Tunnel' : 'Open the way in on your router',
      where: way === 'tunnel' ? 'On the Cloudflare website' : 'At your domain provider and in your router',
      body:
        way === 'tunnel' ? (
          <>
            <p>You need a domain name that is managed at Cloudflare (a free account is enough). In the Cloudflare dashboard open Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared, and name it “kilrun”.</p>
            <p>Add a public hostname: <b>{game}</b>, type <b>HTTP</b>, address <b>localhost:2567</b>.</p>
            <p>Cloudflare shows a long token. Keep the page open: the installer asks for it in the next step. Treat it like a password.</p>
          </>
        ) : (
          <>
            <p>At your domain provider, add an A record for <b>{game}</b> that points to your home internet address. In the router, forward ports <b>80</b> and <b>443</b> to the NUC. Never forward 2567 or 22.</p>
            <p>Most home addresses change now and then; use your router’s dynamic DNS feature for that. If your provider shares one address between homes (CGNAT), this way cannot work: use the tunnel.</p>
          </>
        ),
    },
    {
      id: 'secrets',
      title: 'Have the two passwords ready',
      where: 'In Vercel → Settings → Environment Variables',
      body: (
        <>
          <p>The website and the game server prove who they are with <code>GAME_SERVER_ADMIN_SECRET</code> and <code>GAME_JOIN_TOKEN_SECRET</code>. Both must be exactly the same on both sides.</p>
          <p>If Vercel no longer shows the old values, make new ones: press Enter when the installer asks, read them on the NUC with <code>kilrun settings</code>, put them in Vercel and redeploy. The old server stops accepting players until it gets the new values too, so do that at a quiet hour.</p>
        </>
      ),
    },
    {
      id: 'install',
      title: 'Install, with one command',
      where: 'On your PC, in the Kilrun project folder',
      body: (
        <>
          <p>This packs the game server, copies it to the NUC, builds it there, starts it and closes everything else off. It takes a few minutes and asks for the NUC password.</p>
          <Command>{install}</Command>
          <p>No SSH? Make a package, carry it over on a USB stick and unpack it on the NUC:</p>
          <Command>npm run nuc -- --pack kilrun-server.tgz</Command>
          <Command>{`mkdir kilrun-setup && tar -xzf kilrun-server.tgz -C kilrun-setup && sudo bash kilrun-setup/server/host/install.sh ${way === 'tunnel' ? '--tunnel' : `--domain ${game}`}`}</Command>
        </>
      ),
    },
    {
      id: 'add',
      title: 'Add it here and check it',
      where: 'At the top of this page',
      body: (
        <>
          <p>Add <b>wss://{game}</b> to the list and press Check. Everything has to be green: it answers, the passwords match, and it reaches the website.</p>
        </>
      ),
    },
    {
      id: 'move',
      title: 'Move the players',
      where: 'At the top of this page',
      body: (
        <>
          <p>Pick the old server as the backup, then press “Send players here”. If something is wrong the page refuses and nobody is moved. Play a match yourself from another network (your phone’s internet is a good test).</p>
          <p>Going back is the same button on the old server. Keep the old one running for a week before you cancel it.</p>
        </>
      ),
    },
  ];

  return (
    <Card className="border-sky-500/30 bg-slate-900/50">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <HardDrive className="h-4 w-4 text-sky-300" /> Your own server at home (NUC with Ubuntu)
        </CardTitle>
        <p className="text-xs text-slate-400">Only the match server moves. The website stays on Vercel and accounts, shop and maps stay in the database. {done.length} of {steps.length} steps done.</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-slate-400">Your user name on the NUC<Input value={user} placeholder="airis" onChange={(e) => setUser(e.target.value)} /></label>
          <label className="text-xs text-slate-400">NUC address at home<Input value={host} placeholder="192.168.1.50" onChange={(e) => setHost(e.target.value)} /></label>
          <label className="text-xs text-slate-400">Name for players<Input value={domain} placeholder="game.example.com" onChange={(e) => setDomain(e.target.value)} /></label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {([
            ['tunnel', 'Cloudflare Tunnel (easiest)', 'No router settings, your home address stays hidden, works everywhere. Adds a little delay on the way through Cloudflare.'],
            ['domain', 'Direct, with open ports', 'The shortest way for players near you. Needs router settings, and anyone can see your home internet address.'],
          ] as const).map(([id, title, text]) => (
            <button key={id} type="button" aria-pressed={way === id} onClick={() => setWay(id)} className={`rounded-xl border p-3 text-left ${way === id ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/10 hover:bg-white/5'}`}>
              <span className="block font-semibold">{title}</span>
              <span className="block text-xs text-slate-400">{text}</span>
            </button>
          ))}
        </div>

        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.id} className="rounded-xl border border-white/10">
              <details>
                <summary className="flex cursor-pointer items-center gap-3 p-3">
                  <input type="checkbox" aria-label={`Done: ${s.title}`} checked={done.includes(s.id)} onChange={() => tick(s.id)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 accent-emerald-400" />
                  <span className={`flex-1 font-semibold ${done.includes(s.id) ? 'text-slate-500 line-through' : ''}`}>{i + 1}. {s.title}</span>
                  <span className="hidden text-xs text-slate-400 sm:block">{s.where}</span>
                </summary>
                <div className="space-y-2 border-t border-white/10 p-3 text-slate-300">{s.body}</div>
              </details>
            </li>
          ))}
        </ol>

        <details className="rounded-xl border border-white/10 p-3">
          <summary className="cursor-pointer font-semibold">Everyday care</summary>
          <div className="mt-3 space-y-2 text-slate-300">
            <p>Connect from your PC:</p>
            <Command>{`ssh ${at}`}</Command>
            <p>Then, on the NUC: how it is doing, what it is saying right now, start it again, go back one version.</p>
            <Command>kilrun status</Command>
            <Command>kilrun logs</Command>
            <Command>kilrun restart</Command>
            <Command>kilrun undo</Command>
            <p>After every new Kilrun version, update the NUC from your PC. If the new version does not start, the old one comes back by itself. Running matches are cut off, so pick a quiet hour.</p>
            <Command>{`npm run nuc -- ${at}`}</Command>
            <p>Ubuntu installs its own security updates. Restart the machine about once a month:</p>
            <Command>sudo reboot</Command>
          </div>
        </details>

        <details className="rounded-xl border border-white/10 p-3">
          <summary className="cursor-pointer font-semibold">Who does what, and where things are</summary>
          <dl className="mt-3 grid gap-x-4 gap-y-2 text-slate-300 sm:grid-cols-[12rem_1fr]">
            {[
              ['Vercel', 'The website, the admin panel and the shop'],
              ['MongoDB', 'Accounts, skins, maps, settings. Nothing of this is on the NUC, so a broken NUC loses no data'],
              ['The NUC', 'Runs the matches and reports the results to the website'],
              ['Cloudflare or your router', 'Lets players in to the NUC'],
              ['You', 'Updates after a new version, and the power and internet at home'],
              ['/etc/kilrun/server.env', 'Settings and passwords on the NUC (kilrun settings)'],
              ['/opt/kilrun', 'The program; the last three versions are kept'],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-xs text-sky-200">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </details>

        <details className="rounded-xl border border-white/10 p-3">
          <summary className="cursor-pointer font-semibold">When something is wrong</summary>
          <dl className="mt-3 space-y-3 text-slate-300">
            {[
              ['Check says “No answer”', 'Run kilrun status on the NUC. If it is running, the way in is the problem: look at the tunnel in Cloudflare (it must say Healthy), or at the port forwarding.'],
              ['Check says a password is different', 'Run kilrun settings, correct it, save. A change in Vercel only counts after a redeploy.'],
              ['Players join, then nothing is saved', 'WEB_APP_URL on the NUC is wrong. It must be the website address with https:// in front.'],
              ['Matches stutter', 'Look at the processor load above. Close other programs on the NUC, use a cable, and check that nobody is filling your upload at home.'],
              ['People at home cannot join, others can', 'Some routers cannot reach their own outside address. The tunnel does not have this problem.'],
            ].map(([q, a]) => (
              <div key={q}>
                <dt className="font-semibold text-amber-200">{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>
        </details>

        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-400">
          <li>Upload speed matters more than download. Test it on the NUC’s cable before you move players.</li>
          <li>Give the NUC a strong password and never send anyone the two secrets or the tunnel token.</li>
          <li>A small battery backup (UPS) for the NUC and the router saves matches from short power cuts.</li>
          <li>Start with a private test evening and watch the load here while people play.</li>
        </ul>
      </CardContent>
    </Card>
  );
}

export function AdminServersPanel() {
  const [view, setView] = useState<GameServersView | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getGameServers().then(setView, (e) => setError(e instanceof Error ? e.message : 'Could not load the servers'));
  }, []);
  return (
    <div className="space-y-6">
      {view ? <ServerList view={view} setView={setView} /> : error ? <p className="text-sm text-red-300">{error}</p> : <HubLoadingState label="Loading servers…" />}
      <ServerGuide />
    </div>
  );
}
