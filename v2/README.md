# UI Machine v2

Figma frames in, verified UI code out, as a pull request. Spec: [`../docs/spec.md`](../docs/spec.md).
The POC in the folders above is kept as reference and is not used by v2.

**Phase 1 (this folder today):** the core engine, run from a command line. No website, queue or database yet.

## Layout

| Folder | What it is |
|---|---|
| `packages/core` | The job, step by step, and the interfaces. Knows nothing about Android |
| `packages/adapter-compose` | Everything Jetpack Compose: module detection, the generic Kotlin render harness, the build side |
| `packages/adapter-fake` | A tiny adapter for core tests. Proves the core needs no Android |
| `packages/build-server` | The build box's only door: build, draw, measure. Masks every answer |
| `packages/docker-boxes` | Starts the two containers of a job (build box, agent box) on a private network |
| `packages/design-twin` | Gets frames from the Figma box |
| `packages/git-local` | Phase 1 only: a bare repo on disk; PRs are written as Markdown files |
| `apps/cli` | `ui-machine run ...` |
| `images/` | Dockerfiles: figma, egress (allow-list proxy), agent, build-compose, worker |

## One job

```
worker ── clone ──► Figma box (export frames) ──► build box: first build
                                                  │
        agent box (Claude, no secrets) ── render ─┘  up to 8 tries
                                                  │
worker ◄─ final check without Claude ─────────────┘ ──► new branch + pictures + PR
```

- The build box holds the project's secrets as environment variables and builds on **its own copy** of the
  repo, so build outputs never reach Claude.
- The agent box has no secrets, no git login, and reaches only Anthropic (through the `egress` proxy).
- Both boxes are deleted at the end of the job.

## Run it on this PC

1. Start Docker Desktop. Copy `.env.example` to `.env` and fill it in (paths only, never values).
2. Build the images: `docker compose --profile images --profile cli build`
3. Start the Figma box and the proxy: `docker compose up -d figma egress`
4. Run a job:

```
docker compose run --rm worker run --repo /repos/repo.git --base release-18 --module common \
  --figma "https://www.figma.com/design/<key>/<name>?node-id=1-2" \
  --frame 1:2=Won* --frame 1:3=Lost --name "Challenge Card"
```

`*` marks the default state. The result is a branch `ui-machine/<screen>-<id>` in the repo, pictures on the
branch `ui-machine/reports`, and the PR text in the job folder (volume `uim-jobs`).

## Develop

```
npm install
npm run check      # typecheck + lint + tests
```
