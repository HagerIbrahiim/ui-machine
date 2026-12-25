# UI Machine v2: notes for developers

> **Only want to use it?** Follow the setup guide: [Windows](README-setup.md) or [Linux](README-setup-linux.md).
> This page explains how the code works inside.

Figma frames in, verified UI code out, as a pull request. Spec: [`../docs/spec.md`](../docs/spec.md).

People use the website. Behind it: a database that is also the queue, and a worker that runs several jobs at once.
The command line is for testing on a local repo.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | The job, step by step, and the interfaces. Knows nothing about Android |
| `packages/adapter-compose` | Everything Jetpack Compose: module detection, the generic Kotlin render harness, the build side |
| `packages/adapter-fake` | A tiny adapter for core tests. Proves the core needs no Android |
| `packages/build-server` | The build box's only door: build, draw, measure. Masks every answer |
| `packages/docker-boxes` | Starts the two containers of a job (build box, agent box) on a private network |
| `packages/design-twin` | Writes the frames a job needs: from the plugin, or from the machine's Figma box |
| `packages/figma-plugin` | The plugin people add to their own Figma. It reads the links they paste |
| `packages/git-local` | For command line jobs: a bare repo on disk; PRs are written as Markdown files |
| `packages/providers` | GitHub and Bitbucket: repos, branches, pull requests |
| `packages/auth` | Logging in, sessions, and who may see which project |
| `packages/store` | PostgreSQL: projects, encrypted values (AES-256-GCM, write-only), jobs = the queue, logs |
| `apps/web` | The website: accounts, projects, new screen, progress, result |
| `apps/worker` | Takes jobs from the queue, N at a time: heartbeats, cancel, time limit, usage-limit pause, restart |
| `apps/cli` | `ui-machine enqueue / status / logs / cancel / secrets ...` (and `run`: one job at once, without the queue) |
| `images/` | Dockerfiles: web, worker, build-compose, agent, egress (allow-list proxy), figma |
| `vendor/design-twin` | The script that compares a drawn screen with its design. Not our code |

## One job

```
worker ── clone ──► write the design's frames ───► build box: first build
                                                  │
        agent box (Claude, no secrets) ── render ─┘  up to 8 tries
                                                  │
worker ◄─ final check without Claude ─────────────┘ ──► new branch + pictures + PR
```

- The build box holds the project's secrets as environment variables and builds on **its own copy** of the
  repo, so build outputs never reach Claude.
- The agent box has no secrets, no git login, and reaches only Anthropic (through the `egress` proxy).
- Claude runs on the **requester's own** subscription. They sign in once on the Accounts page; Claude Code itself
  keeps the login in a Docker volume of that person (`uim-claude-<random id>`), mounted only into their own jobs.
  One running job per person. A usage limit pauses only that person. Design: [`../docs/design-personal-claude.md`](../docs/design-personal-claude.md).
- The design is read with the **requester's own** Figma. They paste a frame's link, and the plugin in
  their Figma app reads it before the job starts. No Figma login is kept here. Design: [`../docs/design-personal-figma.md`](../docs/design-personal-figma.md).
- Command line jobs use the machine's own Figma box: `docker compose --profile figma up -d figma`, with `FIGMA_FILE_URL`
  in `.env`. Its screen is <http://localhost:6080/vnc.html> (password `figma`, or `FIGMA_SCREEN_PASSWORD`).
- `claude-token` in `UIM_HOME` (from `claude setup-token`) is only for command line jobs, and may be empty.
- Both boxes are deleted at the end of the job.

## Run it on this PC

1. Start Docker Desktop. Copy `.env.example` to `.env` and fill it in (paths and settings only, never values).
2. Make the two private files once, in the `UIM_HOME` folder, readable only by you (PowerShell):

```powershell
$d = "$env:USERPROFILE\.uim"; $r = [Security.Cryptography.RandomNumberGenerator]::Create()
foreach ($n in 'db-password','secrets-key') { $b = New-Object byte[] 32; $r.GetBytes($b); $v = [Convert]::ToBase64String($b)
  if ($n -eq 'secrets-key') { $v = "k1:$v" } else { $v = $v -replace '[+/=]','x' }
  [IO.File]::WriteAllText("$d\$n", $v); icacls "$d\$n" /inheritance:r /grant:r "${env:USERNAME}:F" | Out-Null }
```

   Keep `secrets-key` safe: without it the stored project values cannot be read.
3. Build the images: `docker compose --profile images build`, then start everything: `docker compose up -d`
4. Give the project its build values (typed, never shown) and queue a job:

```
docker compose run --rm -it cli secrets set /repos/repo.git AUTH_TOKEN
docker compose run --rm -it cli secrets set /repos/repo.git LIBS_USER --not-secret
docker compose run --rm cli enqueue --repo /repos/repo.git --base release-18 --module common \
  --figma "https://www.figma.com/design/<key>/<name>" --frame 1:2=Won* --frame 1:3=Lost --name "Challenge Card"
docker compose run --rm cli logs <job id> --follow
```

`*` marks the default state. A value marked `--not-secret` (a username) is used but not hidden in logs, so
common words in the code stay readable. The result is a branch `ui-machine/<screen>-<id>` in the repo,
pictures on the branch `ui-machine/reports`, and the PR text in the job folder (volume `uim-jobs`).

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
