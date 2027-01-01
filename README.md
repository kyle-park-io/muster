**English** | [한국어](README.ko.md)

# Muster

A dashboard for viewing and controlling the jobs that run repeatedly on your local computer.
It detects whether you are on Windows, WSL, macOS or Linux and shows the current environment.
When run on WSL, it lists both Windows Task Scheduler and the systemd and cron inside WSL.
Environment and source filters are separate, so the same agent can be told apart by
environment, as in `Windows · Codex` and `WSL · Codex`.

## Current support

| Source | View | Enable and disable | Run now | Logs |
| --- | --- | --- | --- | --- |
| Windows Task Scheduler | Supported | User-owned tasks | User-owned tasks | Coming soon |
| User systemd timer | Supported | Supported | Supported | Supported |
| System systemd timer | Supported | View only | View only | Supported |
| User systemd service that stays on | Supported | Supported | Not applicable | Supported |
| User crontab | Supported | Supported | Supported | No separate standard log |
| Codex automations | Detected from local files on Windows and the current environment | View only | View only | Coming soon |
| Claude scheduled tasks | Detected from the install state on Windows and the current environment | View only | View only | Coming soon |

Control at system scope needs administrator privileges, so it is read-only for now. Muster
reads the local storage formats of Codex and Claude only where a public control contract has
been confirmed.

## Getting started

To see the screen with example data and no real scheduler, run `script/server` and open
`http://127.0.0.1:4331`. `script/server --empty` shows every source with nothing registered, and
`script/server --failing` shows every source unreadable. Example mode never calls systemctl, crontab or
powershell.exe: turning a job on or off, or running it, changes only `.work/examples/store.json`.

Node.js 24 or later is recommended.

```bash
pnpm install
pnpm dev
```

Open `http://127.0.0.1:4317` in your browser. The local API runs at
`http://127.0.0.1:4318`.

To build and run for production:

```bash
pnpm build
pnpm start
```

### Run it all the time

`pnpm start` stops when you close the terminal. To keep the local API running so that other
tools can read it (kyle-dev-portal reads it every 15 minutes), install it as a user systemd service:

```bash
deploy/install-user-service.sh
```

The script installs the dependencies, builds the client, writes `~/.config/systemd/user/muster.service`
with the `node` and `powershell.exe` folders it found on your `PATH`, and starts it. It also turns on
lingering (`loginctl enable-linger`) so the service keeps running after your last session closes; if that
needs your password, it prints the `sudo` command to run. Run the script again after `git pull`.
To remove it: `systemctl --user disable --now muster.service` and delete the unit file.

## Layout

This table covers every folder under `src/` and the top-level files that are not plain config.
Paths are counted from the repo root.

| Path | Description |
|---|---|
| [`src/`](src/) | All source code |
| &nbsp;&nbsp;&nbsp;&nbsp;[`client/`](src/client/) | The browser dashboard (React). App.tsx is the root, main.tsx mounts it |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`components/`](src/client/components/) | Screen parts: Header, Summary, SourceStrip, ScheduleTable, Timeline, DetailPanel, ConfirmDialog, BrandMark. ConfirmDialog, DetailPanel, ScheduleTable, SourceStrip and Summary have tests |
| &nbsp;&nbsp;&nbsp;&nbsp;[`server/`](src/server/) | The local API (Fastify) on 127.0.0.1 that lists and controls jobs |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`adapters/`](src/server/adapters/) | One adapter per source: systemd, cron, Windows Task Scheduler, Codex and Claude schedules. Their shared interface is types.ts |
| &nbsp;&nbsp;&nbsp;&nbsp;[`shared/`](src/shared/) | Request and response types used by both client and server (types.ts) |
| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;[`examples/`](src/server/examples/) | Example mode for `script/server`: the example store (store.ts), the fake runner that answers instead of systemctl, crontab and powershell.exe (runner.ts), and the test that checks every screen state |
| [`deploy/`](deploy/) | `install-user-service.sh`, which runs the local API as a user systemd service |
| [`public/`](public/) | Favicon, app icons and web manifest, copied from kyle-design-systems `brand/kyle-mark/icons/` (its decision 0013). Vite copies them to the root of `dist/client/` |
| [`script/`](script/) | `setup` builds and writes the example store into `.work/examples/`, `server` then runs Muster on it at 127.0.0.1:4331 |
| [`index.html`](index.html) | Page shell that Vite loads and mounts the client into |
| [`vite.config.ts`](vite.config.ts) | Vite setup. Dev server on port 4317, /api proxied to the local API on 4318, client build into dist/client |

Files named `*.test.ts` and `*.test.tsx` sit next to the code they test and run with `pnpm test`.

## Safeguards

- The server binds only to `127.0.0.1`.
- APIs that change state accept only JSON requests and a local Origin.
- `enable --now`, `disable --now` and `start` run only on user systemd timers.
- `enable --now` and `disable --now` also run on services that stay on: units a person installed under
  `~/.config/systemd/`, not started by a timer and not `oneshot`. Muster refuses every other service, and it
  does not turn off `muster.service`, because that would also remove the way to turn it back on.
- For a service, Muster reads the address from the unit's `Description` (for example `(127.0.0.1:4318)`) and
  only opens a TCP connection to that port. It does not request a page.
- On Windows, only ordinary tasks owned by the current user are controlled.
- Microsoft and system Windows tasks are view only.
- When a cron entry is disabled, the original line is preserved under a Muster marker that encodes it.
- Every state change goes through a confirmation dialog that shows the target and the actual job.
- System systemd timers and agent schedules are view only for now.

## Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The frontend uses React, Vite, TypeScript and Tailwind CSS. The local API is built with
Fastify and per-source adapters. Body text is set in Pretendard Variable, and commands and
times in Geist Mono.

## License

This repository is public for reading. All rights reserved by Kyle Park.
