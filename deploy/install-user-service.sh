#!/bin/sh
# Run the muster local API (127.0.0.1:4318) all the time as a user systemd service.
# Run it from a terminal as yourself, not with sudo: deploy/install-user-service.sh
# See the "Run it all the time" section of README.md.
set -eu

die() { echo "$1" >&2; exit 1; }
[ "$(id -u)" != 0 ] || die "Run this as your own user, not with sudo. The service runs as the user who installs it."
repo=$(cd "$(dirname "$0")/.." && pwd)
node=$(command -v node) || die "node is not on PATH. Install Node.js 24 or newer, open a new terminal, and run this again."
command -v pnpm >/dev/null || die "pnpm is not on PATH. Run corepack enable, open a new terminal, and run this again."
command -v systemctl >/dev/null || die "systemctl is not on PATH. This script needs systemd (Linux, or WSL with systemd=true in /etc/wsl.conf)."

# A user service does not get the terminal's PATH. Keep the folders muster needs:
# node, and on WSL powershell.exe for Windows Task Scheduler.
path="$(dirname "$node")"
ps=$(command -v powershell.exe 2>/dev/null || true)
[ -n "$ps" ] && path="$path:$(dirname "$ps")"
path="$path:/usr/local/bin:/usr/bin:/bin"

cd "$repo"
pnpm install --frozen-lockfile
pnpm build

unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$unit_dir"
cat >"$unit_dir/muster.service" <<UNIT
# Written by $repo/deploy/install-user-service.sh on $(date +%F). Run it again to rewrite this file.
[Unit]
Description=muster local API (127.0.0.1:4318)

[Service]
WorkingDirectory=$repo
Environment=NODE_ENV=production
Environment=PATH=$path
ExecStart=$repo/node_modules/.bin/tsx src/server/index.ts
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now muster.service
systemctl --user restart muster.service

echo "Installed $unit_dir/muster.service."
[ -n "$ps" ] || echo "  powershell.exe was not found, so Windows Task Scheduler jobs will not be listed. This is expected outside WSL."
# Without lingering the user manager stops when your last session closes, and muster stops with it.
if [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null || echo no)" != yes ]; then
	if loginctl enable-linger "$(id -un)" 2>/dev/null; then
		echo "  Turned on lingering, so muster keeps running after you close every terminal."
	else
		echo "  Lingering is off, so muster stops when you close every terminal. Turn it on once from a terminal that can ask for your password:"
		echo "    sudo loginctl enable-linger $(id -un)"
	fi
fi
printf '%s\n' "Check: curl -s -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:4318/api/overview (expect 200 after a few seconds)"
