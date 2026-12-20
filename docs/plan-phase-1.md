# Phase 1 plan: core engine (no website)

> Status: **done 2026-12-20.** Spec: `docs/spec.md` (approved 2026-12-20).

## Result of the real run (2026-12-20)

- Screen: "Loyalty Main Card", 3 states (Blue default, Gold, Silver), Figma 57339:18059, 57384:12259, 57384:12298.
- Repo: test copy `repo.git`, base `release-18`, module `common`. Zero config: stack detected, theme found by Claude.
- **18 minutes end to end** (first build 3.5 min warm, 17 min cold), Claude cost $0.86.
- Pushed `ui-machine/loyalty-main-card-dn2rzm` (6 files, no forbidden file) and pictures on `ui-machine/reports`.
- Measured: 0 high, 6 medium per state, all text widths of 1-2.5 px from the missing Figma font. Pictures match by eye.
- Claude listed every own choice under "Decisions to review" (no silent choice).
- Found by the real run, fixed: old Node in the Figma image (server runs on Bun), git ownership on Windows mounts,
  Java 21 for drawing, Windows paths for the Gradle cache, unclear stop reasons, a duplicate init process.
- Carried to phase 2: masking hides common words when a "secret" is a plain username (`MOBILAWY_USERNAME`
  appears in folder names). Decision: the secrets page gets a "not secret" kind for usernames.
- Open question for the user: the machine's Figma file is "Mobil Care | Final UI (Copy)". Is it current?

## Goal

The POC's job, rewritten cleanly in TypeScript, already **multi-repo** and **multi-frame (states)**, with the **generic Kotlin harness** and the **build box / agent box split**. Started from a command line. No website, no queue, no database yet.

## What gets built

Everything goes in a new `v2/` folder. The POC files are not touched.

```
v2/
  package.json            npm workspaces, TypeScript strict, Vitest, ESLint + Prettier
  packages/
    core/                 job runner + the interfaces (GitProvider, DesignSource,
                          Adapter, SecretsBox, ClaudeAuth) + report + PR text
    adapter-fake/         tiny adapter used only by core tests
    adapter-compose/      detect stack/modules/test task, generic Kotlin harness,
                          per-job ProjectTheme.kt, Gradle init script, Dockerfile
    design-twin/          DesignSource: talks to the Figma box over HTTP
    git-local/            GitProvider for a local bare repo (the test copy, repo.git)
  images/
    figma/                Figma box: the POC image + a small HTTP server
                          (no more folder polling)
    agent/                agent box: Claude Code + the `render` command, no secrets
  apps/
    cli/                  ui-machine run --repo <path> --figma <link>
                          --frame <node>=<state> ... --module <m> --base <branch>
```

## Job steps (same as the spec)

1. Fresh job folder; clone the repo.
2. Read optional `.ui-machine/` (schema check, invalid → stop).
3. Export every chosen frame from the Figma box.
4. Build box: first build. Secrets come from a local file given to the CLI (the real secrets box is phase 2), only as environment variables, only in the build box.
5. Agent box: Claude writes one composable with a state parameter + one preview per state. Its `render` command asks the build box to build, draw and measure. Up to 8 tries.
6. Build box: final measurement of **each state**, without Claude.
7. Forbidden-files check on the diff → push to a new branch `ui-machine/<screen>-<id>`; pictures to the `ui-machine/reports` branch; PR text written to the job folder (opening real PRs on GitHub/Bitbucket is phase 3/5).
8. Delete both job containers.

## Out of phase 1 (later phases)

Queue and parallel workers, encrypted secrets, log masking, database, website, GitHub/Bitbucket, frame thumbnails.

## Tests and proof it works

| Check | How |
|---|---|
| Core logic | Vitest unit tests with the fake adapter, fake design source and local git (no Docker, no Claude) |
| Kotlin harness | JUnit test that renders a tiny sample composable with a plain theme |
| Claude has no secrets | Test: the agent box's environment and files contain no secret value |
| Real run | One end-to-end run on the Mobil Care test copy (`repo.git`) with a **full screen that has 2+ states** |
| POC untouched | `git diff` shows no change outside `v2/` and `docs/` |

## What I need from you (only at the real run)

- **Docker Desktop running** (it is off right now).
- The Figma box logged in, as in the POC.
- **One Figma link** to a full screen with 2 or more states (I will ask when we get there).

## Tools chosen

| Choice | Why |
|---|---|
| npm workspaces (not pnpm) | Already on the PC with Node 22; one less tool to install |
| `dockerode` to start containers | Typed Docker API; no shell quoting bugs |
| `zod` for config and message validation | One schema gives both the check and the TypeScript types |
| Agent ↔ build box over a private Docker network (HTTP) | Simple, testable, and the agent never gets the build box's environment |
