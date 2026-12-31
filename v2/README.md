# UI Machine v2: notes for developers

> **Only want to use it?** Follow the setup guide: [Windows](README-setup.md), [Mac](README-setup-mac.md) or [Linux](README-setup-linux.md).
> This page explains how the code works inside.

Figma frames in, verified UI code out, as a pull request. Spec: [`../docs/spec.md`](../docs/spec.md).

People use the website. Behind it: a database that is also the queue, and a worker that runs several jobs at once.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | The job, step by step, and the interfaces. Knows nothing about Android |
| `packages/adapter-compose` | Everything Jetpack Compose: module detection, the generic Kotlin render harness, the build side |
| `packages/adapter-fake` | A tiny adapter for core tests. Proves the core needs no Android |
| `packages/build-server` | The build box's only door: build, draw, measure. Masks every answer |
| `packages/docker-boxes` | Starts the two containers of a job (build box, agent box) on a private network |
| `packages/design-twin` | Writes the frames a job needs: as the plugin sent them |
| `packages/figma-plugin` | The plugin people can add to their own Figma, in place of signing in here |
| `packages/providers` | GitHub and Bitbucket: repos, branches, pull requests |
| `packages/auth` | Logging in, sessions, and who may see which project |
| `packages/store` | PostgreSQL: projects, encrypted values (AES-256-GCM, write-only), jobs = the queue, logs |
| `apps/web` | The website: accounts, projects, new screen, progress, result |
| `apps/worker` | Takes jobs from the queue, N at a time: heartbeats, cancel, time limit, usage-limit pause, restart |
| `images/` | Dockerfiles: web, worker, build-compose, agent, egress (allow-list proxy) |
| `vendor/design-twin` | The script that compares a drawn screen with its design. Not our code |

## One job

```
worker ── clone ──► write the design's frames ───► build box: first build
                                                  │
        agent box (Claude, no secrets) ── render ─┘  up to 8 tries
                                                  │
worker ◄─ final check without Claude, clean-up ───┘ ──► new branch + pictures + PR
```

- The build box holds the project's secrets as environment variables and builds on **its own copy** of the
  repo, so build outputs never reach Claude.
- The agent box has no secrets, no git login, and reaches only Anthropic (through the `egress` proxy).
- Claude runs on the **requester's own** subscription. They sign in once on the Accounts page; Claude Code itself
  keeps the login in a Docker volume of that person (`uim-claude-<random id>`), mounted only into their own jobs.
  One running job per person. A usage limit pauses only that person. Design: [`../docs/design-personal-claude.md`](../docs/design-personal-claude.md).
- The design is read with the **requester's own** Figma. They paste a frame's link, and the job opens it in
  a Figma box with their own login (or the plugin in their Figma app reads it before the job starts). Design: [`../docs/design-personal-figma.md`](../docs/design-personal-figma.md).
- Both boxes are deleted at the end of the job.

## Run it on this PC

`setup.ps1` (or `setup.sh` on Linux) asks for what it needs, writes `.env` and the private files in `UIM_HOME`, builds the
images and starts everything. Keep `UIM_HOME/secrets-key` safe: without it the stored project values cannot be read.
After a code change: `docker compose --profile images build`, then `docker compose up -d`.

Settings in `.env`: `UIM_SLOTS` (jobs at once, 2), `UIM_MIN_FREE_GB` (no new job under this, 20),
`UIM_JOB_MINUTES` (time limit, 90), `UIM_CLAUDE_MODEL` (which Claude writes the UI: `opus` unless you set another; set but empty: the login's default). Stopping the worker puts running jobs back in the queue.

## Put it on a server

> **Important: add the server's link to the Bitbucket app first.** Without it, Bitbucket will not send people back to the
> site after they press **Accept**, and nobody can log in.

1. Open the Bitbucket workspace that holds the app: **Workspace settings** > **OAuth clients** > the app > **Edit** >
   **Authorization**.
2. Press **Add another callback URL**, put this in it with your own server name, and press **Save**. Keep the `localhost`
   one: it is for your PC.

   ```
   https://your-server/auth/bitbucket/callback
   ```

3. In the server's `.env`, set the same address, with nothing after the name, then run `docker compose up -d`:

   ```
   UIM_PUBLIC_URL=https://your-server
   ```

Both must be the same: `https`, name, and port if there is one. If the server's address changes, change both.

- The website listens on `127.0.0.1:3000` only. The server needs something in front of it that answers on `https`
  and passes requests to that port (Caddy or nginx, for example).
- If GitHub login is on, add `https://your-server/auth/github/callback` to the GitHub app too.
- Do not delete the app or the workspace that holds it: the login of everybody goes through it. People who log in do not
  need to be members of that workspace. They see the repos of their own account.
- **Not ready for the open internet yet:** anybody with a Bitbucket or GitHub account can log in. Limit who can reach the
  site (a VPN, for example) until the login itself is limited to the team.

## Develop

```
npm install
npm run check      # typecheck + lint + tests
```
