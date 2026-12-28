#!/usr/bin/env bash
# Kilrun game server on your own Ubuntu machine (a NUC, for example).
# First install, update and change of address are all this same command:
#   sudo bash server/host/install.sh [--tunnel | --domain game.example.com]
# --tunnel   Cloudflare Tunnel: no open ports, your home address stays hidden.
# --domain   Caddy with its own certificate: needs ports 80 and 443 forwarded to this machine.
set -euo pipefail

WAY=""; DOMAIN=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tunnel) WAY=tunnel ;;
    --domain) WAY=caddy; DOMAIN="${2:-}"; shift ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
  shift
done

say()  { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "run this with sudo"
. /etc/os-release
[ "${ID:-}" = ubuntu ] || [ "${ID:-}" = debian ] || fail "this installer is for Ubuntu (this is ${PRETTY_NAME:-unknown})"
if [ "$WAY" = caddy ]; then
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || fail "--domain needs a name such as game.example.com"
fi

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
[ -f "$SRC/server/package-lock.json" ] && [ -d "$SRC/shared" ] || fail "server/ and shared/ must lie next to each other in $SRC"

HOME_DIR=/opt/kilrun
CONF=/etc/kilrun
ENV_FILE=$CONF/server.env
NEW="$HOME_DIR/releases/$(date +%Y%m%d-%H%M%S)"

say "System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg unattended-upgrades ufw

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 20 ]; then
  say "Node.js 22"
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  chmod a+r /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -q
  apt-get install -y -q nodejs
fi

say "User and settings"
id kilrun >/dev/null 2>&1 || useradd --system --home-dir "$HOME_DIR" --shell /usr/sbin/nologin kilrun
install -d -o kilrun -g kilrun "$HOME_DIR" "$HOME_DIR/releases"
install -d -m 0750 -o root -g kilrun "$CONF"
touch "$ENV_FILE"
chown root:kilrun "$ENV_FILE"; chmod 0640 "$ENV_FILE"

has() { grep -q "^$1=..*" "$ENV_FILE"; }
put() {
  local tmp; tmp="$(mktemp "$CONF/.env.XXXXXX")"
  { grep -v "^$1=" "$ENV_FILE" || true; printf '%s=%s\n' "$1" "$2"; } > "$tmp"
  chown root:kilrun "$tmp"; chmod 0640 "$tmp"; mv "$tmp" "$ENV_FILE"
}
# Settings sent along from your PC, if any.
SENT="$SRC/server/host/settings.env"
if [ -f "$SENT" ]; then
  while IFS='=' read -r key value; do
    case "$key" in WEB_APP_URL|GAME_SERVER_ADMIN_SECRET|GAME_JOIN_TOKEN_SECRET) [ -n "$value" ] && put "$key" "$value" ;; esac
  done < "$SENT"
  rm -f "$SENT"
fi
ask() { # key, question, secret?
  has "$1" && return 0
  [ -t 0 ] || fail "$1 is missing in $ENV_FILE"
  local answer=""
  if [ "${3:-}" = secret ]; then read -rsp "$2: " answer; echo; else read -rp "$2: " answer; fi
  if [ -z "$answer" ] && [ "${3:-}" = secret ]; then
    answer="$(openssl rand -hex 32)"
    echo "  Made a new one. See it with: sudo grep $1 $ENV_FILE   and set the same value in Vercel."
  fi
  put "$1" "$answer"
}
ask WEB_APP_URL "Address of the Kilrun website (https://...)"
ask GAME_SERVER_ADMIN_SECRET "GAME_SERVER_ADMIN_SECRET from Vercel (typing stays hidden; Enter = make a new one)" secret
ask GAME_JOIN_TOKEN_SECRET "GAME_JOIN_TOKEN_SECRET from Vercel (typing stays hidden; Enter = make a new one)" secret
SITE="$(sed -n 's/^WEB_APP_URL=//p' "$ENV_FILE")"
[[ "$SITE" =~ ^https?:// ]] || fail "WEB_APP_URL in $ENV_FILE must start with https://"
put CLIENT_ORIGIN "${SITE%/}"
put NODE_ENV production
put PORT 2567
# Only this machine reaches the port itself; players come in through the tunnel or Caddy.
put GAME_SERVER_HOST 127.0.0.1

say "Building the game server (a few minutes the first time)"
install -d -o kilrun -g kilrun "$NEW"
tar -C "$SRC" --exclude=node_modules --exclude=dist --exclude=.env -cf - server shared | tar -C "$NEW" -xf -
[ -f "$SRC/VERSION" ] && cp "$SRC/VERSION" "$NEW/server/VERSION"
chown -R kilrun:kilrun "$NEW"
as_kilrun() { runuser -u kilrun -- env HOME="$HOME_DIR" npm_config_update_notifier=false npm_config_fund=false "$@"; }
as_kilrun npm ci --prefix "$NEW/server" --no-audit
as_kilrun npm run build --prefix "$NEW/server"
as_kilrun npm prune --omit=dev --prefix "$NEW/server" --no-audit

say "Service"
cat > /etc/systemd/system/kilrun.service <<UNIT
[Unit]
Description=Kilrun game server
After=network-online.target
Wants=network-online.target

[Service]
User=kilrun
Group=kilrun
WorkingDirectory=$HOME_DIR/current/server
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) dist/server/src/index.js
Restart=always
RestartSec=2
TimeoutStopSec=20
LimitNOFILE=65536
# Matches come before anything else this machine does.
Nice=-5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload

OLD="$(readlink "$HOME_DIR/current" 2>/dev/null || true)"
healthy() { for _ in $(seq 30); do curl -fsS -m 2 http://127.0.0.1:2567/healthz >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
ln -sfn "$NEW" "$HOME_DIR/current"
systemctl enable -q kilrun
systemctl restart kilrun
if ! healthy; then
  journalctl -u kilrun -n 30 --no-pager || true
  if [ -n "$OLD" ] && [ -d "$OLD" ]; then
    ln -sfn "$OLD" "$HOME_DIR/current"
    systemctl restart kilrun
    fail "the new version did not start. The previous one is running again."
  fi
  fail "the server did not start; the reason is in the lines above"
fi
# Keep this version and the two before it.
find "$HOME_DIR/releases" -mindepth 1 -maxdepth 1 -type d | sort | head -n -3 | while read -r old; do
  [ "$old" = "$OLD" ] || rm -rf -- "$old"
done

cat > /usr/local/bin/kilrun <<'TOOL'
#!/usr/bin/env bash
# Everyday commands for the Kilrun game server.
set -euo pipefail
R=/opt/kilrun
case "${1:-status}" in
  status)  systemctl --no-pager --lines=0 status kilrun || true
           curl -fsS -m 3 http://127.0.0.1:2567/healthz && echo || echo "No answer from the game server"
           echo "Version: $(cat $R/current/server/VERSION 2>/dev/null || echo unknown)"
           free -h | sed -n 1,2p; uptime ;;
  logs)    exec journalctl -u kilrun -f -n 100 ;;
  restart) exec sudo systemctl restart kilrun ;;
  stop)    exec sudo systemctl stop kilrun ;;
  start)   exec sudo systemctl start kilrun ;;
  settings) sudo "${EDITOR:-nano}" /etc/kilrun/server.env; exec sudo systemctl restart kilrun ;;
  undo)    now="$(readlink $R/current)"
           prev="$(find $R/releases -mindepth 1 -maxdepth 1 -type d | sort | grep -B1 -Fx "$now" | head -1)"
           [ -n "$prev" ] && [ "$prev" != "$now" ] || { echo "There is no earlier version"; exit 1; }
           sudo ln -sfn "$prev" $R/current; sudo systemctl restart kilrun; echo "Back to $(basename "$prev")" ;;
  *) echo "kilrun status | logs | restart | stop | start | settings | undo"; exit 2 ;;
esac
TOOL
chmod 0755 /usr/local/bin/kilrun

say "Keeping the machine awake, updated and closed to strangers"
systemctl mask -q sleep.target suspend.target hibernate.target hybrid-sleep.target
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
# SSH first, so this can never lock you out.
ufw allow 22/tcp >/dev/null
for p in $(ss -tlnpH 2>/dev/null | awk '/sshd/ { n = split($4, a, ":"); print a[n] }' | sort -u); do ufw allow "$p/tcp" >/dev/null; done
[ "$WAY" = caddy ] && { ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null; }
ufw --force enable >/dev/null

if [ "$WAY" = caddy ]; then
  say "Caddy for $DOMAIN"
  apt-get install -y -q caddy
  # Someone else's Caddyfile is kept next to ours.
  if [ -s /etc/caddy/Caddyfile ] && ! grep -q "kilrun game server" /etc/caddy/Caddyfile; then cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-kilrun"; fi
  printf '# kilrun game server\n%s {\n\treverse_proxy 127.0.0.1:2567\n}\n' "$DOMAIN" > /etc/caddy/Caddyfile
  systemctl enable -q caddy
  systemctl restart caddy
elif [ "$WAY" = tunnel ]; then
  say "Cloudflare Tunnel"
  if ! command -v cloudflared >/dev/null; then
    install -d -m 0755 /usr/share/keyrings
    curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
    echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" > /etc/apt/sources.list.d/cloudflared.list
    apt-get update -q
    apt-get install -y -q cloudflared
  fi
  if systemctl is-active -q cloudflared; then
    echo "The tunnel is already running."
  else
    [ -t 0 ] || fail "run this again in a terminal to type the tunnel token"
    read -rsp "Tunnel token from the Cloudflare page (typing stays hidden): " TOKEN; echo
    [ -n "$TOKEN" ] || fail "no token typed"
    cloudflared service install "$TOKEN"
  fi
fi

say "Done"
kilrun status || true
echo
case "$WAY" in
  caddy)  echo "Now open Admin > Servers on the website and add  wss://$DOMAIN" ;;
  tunnel) echo "Now open Admin > Servers on the website and add  wss://<the name you gave the tunnel>" ;;
  *)      echo "The server runs, but only on this machine. Run this again with --tunnel or --domain to let players in." ;;
esac
