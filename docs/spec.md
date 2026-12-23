# UI Machine v2: spec

> Status: **draft, waiting for the user's approval.** No code before approval.
> Source of the decisions: `docs/NEXT-VERSION-PROMPT.md` (sections 4, 4b, 4c) plus the decisions in section 9 below (2026-12-20).

## 1. Goal

Any developer on the Android team uses UI Machine on **their own repo**, with **their own rules**: Figma frames in, verified UI code out, as a **pull request** on the provider where the repo lives (GitHub or Bitbucket).

The core knows nothing about Android. Jetpack Compose is the **first adapter**.

## 2. User experience

### First time

```
Login with GitHub or Bitbucket → connect the other one (optional)
→ Add project: one merged, searchable list of repos, tagged [GitHub] / [Bitbucket]
→ Project secrets page (repo admins only, skipped if the build needs none)
→ Done. Teammates with repo access see the project ready.
```

No setup files are required in the repo (zero config, section 6).

### Every time

```
[ New screen ] → project, module (detected list)
→ Code goes to: (•) new branch from [base ▾]   ( ) my existing branch [▾]   (live lists)
→ paste ONE Figma page link → frames shown as pictures
→ pick frames, name each state (one is the default)
→ notes → [ Build ]
→ progress page (place in queue, steps, live logs)
→ pull request (email from GitHub/Bitbucket)
```

- **Several frames = one screen with several states.** One composable with a state parameter, one preview per state. Each state is checked against its own frame.
- **State names come from the user.** Prefilled only from clear frame names; `Frame 4821` stays empty and required. If frames look like different screens, the site asks whether to build them separately.
- **Home**: `[+ New screen]`, "My screens" (status + PR link), "My projects".
- **Progress page**: steps on top (got design, project builds, Claude writing try n/8, final check, PR ready), full live logs below (collapsible). On failure, the logs open at the error line. Buttons: **Cancel** (while queued or running) and **Run again** (after it ends).

### Stop vs continue (inside a job)

| Level | When |
|---|---|
| 🛑 Stop, with a clear reason | `.ui-machine/` exists but is **invalid**; Figma link inaccessible or has no node-id; two open Figma files share the name; module not found; project does not build before any change; build needs secrets the project has not added; change needs forbidden files; two rules contradict |
| ⚠️ Continue and flag ("Decisions to review" in the report) | Figma value not in the map; theme not found (plain theme used); close-but-not-identical component reused; rule and Figma disagree (**the rule wins**) |
| ✅ Continue | Everything is clear |

Never a silent choice.

## 3. Language and stack

| Part | Choice | Why |
|---|---|---|
| Website, API, core, workers | **TypeScript** (Node 22) | One language for site and back end; strong typing; Design Twin's scripts are already JS |
| Compose render harness | **Kotlin** | Compose can only be drawn and measured from inside the Android project (Robolectric test) |
| Web framework | **Next.js** (website + API routes) | One app, built-in auth helpers, server-sent events |
| Database | **PostgreSQL** | Users, projects, requests, logs; refresh loses nothing |
| Queue | **pg-boss** (inside the same PostgreSQL) | No extra service; its ~2 s check is the only polling left |
| Tests | Vitest (TS), JUnit (Kotlin harness) | Standard for each language |

Speed note: the POC was slow because of **polling** and the **Gradle build**, not the language. v2 removes polling (the website starts jobs directly) and keeps Gradle caches warm.

## 4. Architecture

```
            Browser
               │ HTTPS (Caddy)
        ┌──────▼───────┐        ┌──────────────┐
        │  Next.js     │◄──────►│ PostgreSQL   │  users, projects, jobs,
        │  site + API  │        │ + pg-boss    │  logs, encrypted secrets
        └──────┬───────┘        └──────▲───────┘
               │ enqueue               │ take job, write logs/status
        ┌──────▼───────────────────────┴──┐
        │ Worker (N in parallel, config)   │
        │  1. clone with requester's token │
        │  2. pull design (design source)  │
        │  3. start job containers ────────┼──► per job, deleted at the end:
        │  4. open PR on the right provider│      • agent box  (Claude, code, NO secrets)
        └──────┬───────────────────────────┘      • build box  (adapter image + secrets)
               │ list frames / thumbnails / export
        ┌──────▼───────┐
        │ Figma box    │  Figma desktop + Design Twin, one per person, only while needed
        └──────────────┘
```

### Main interfaces (the seams)

| Interface | Does | First implementation |
|---|---|---|
| `GitProvider` | login, list repos, list branches, clone URL with token, open PR, check admin rights | GitHub, Bitbucket |
| `DesignSource` | list frames of a page, thumbnails, export frames | Design Twin in the Figma box |
| `Adapter` | detect stack, list modules, build, render + measure, coding rules for Claude, Docker image, secrets format | `android-compose` (+ a fake adapter for core tests) |
| `SecretsBox` | save, use at build time, never read back | encrypted table in PostgreSQL (vault later) |
| `ClaudeAuth` | how the agent box logs in to Claude | each person's own subscription, signed in on the Accounts page ([design](design-personal-claude.md)) |

Every adapter returns the **same measurement format** (Design Twin's `measured.json`), so comparison and report never change.

### One job, step by step

1. Worker takes the job; it gets a fresh folder.
2. Clones the repo with the **requester's own provider token** (short-lived, only in the worker, never in a job container).
3. Pulls the design for every chosen frame.
4. Build box: **first build** (project healthy before any change). A "not allowed" download error → stop with "ask your team lead to add build secrets".
5. Agent box: Claude writes the code. Its only way to build is the `render` command, which asks the build box to build, draw and measure, and returns the differences. Up to 8 tries.
6. Build box: final measurement without Claude.
7. Worker commits and pushes to a **new branch** `ui-machine/<screen>-<id>`, opens a PR into the chosen base or the user's existing branch, and puts the report in the PR description.
8. Both job containers are deleted. Logs and report stay in the database.

### Parallel work and resources

- Workers: configurable, start with **2**. Each job has its own folder and containers.
- Gradle: one shared **read-only** dependency cache + a small writable cache per worker.
- Per-branch lock: two jobs for the same target branch run one after the other.
- One Figma box at a time (about 2.5 GB of memory each); `UIM_FIGMA_AT_ONCE` allows more. Other jobs wait in line.
- **Low disk**: the queue pauses below a set free-space limit and shows why on the site.
- **Claude usage limit**: only that person's jobs wait until the reset; jobs are not failed. One running job per person.
- Job time limit: 90 minutes, then it stops with a clear reason.

## 5. Security

| Rule | How |
|---|---|
| Secrets encrypted | AES-256-GCM; the key comes from an environment variable, stored apart from the database |
| Write-only | Saved once, never shown again, not even to who saved them; history keeps who/when, never values |
| Only repo admins add secrets | Checked against the provider's permission API at save time |
| Ask for a dedicated token | The paste page asks for a **read-only token just for UI Machine**, not a CI or personal token |
| Claude never sees secrets | Secrets go only to the **build box** as environment variables; the agent box has none, and has no git credentials |
| A job sees only its project's secrets | Build box gets only that project's values, and is deleted after the job |
| Masked logs | Every secret value (and common encodings of it) is replaced by `••••` **before** a log line is stored or streamed |
| Never in Git | `local.properties` is never written to the work folder; Gradle reads secrets from env vars (Mobil Care already supports this) |
| No personal SSH keys | Repo access uses each user's own login token |
| Forbidden files | Agent cannot edit Gradle files, config, signing; the worker checks the diff again before pushing and stops if any is touched |
| Report pictures | Stored on an orphan branch `ui-machine/reports` in the same repo, so only people with repo access can see them (section 9) |
| Site login | GitHub/Bitbucket OAuth only, no own passwords; sessions in secure, http-only cookies |
| Agent network | Agent box may reach only Anthropic's API (outbound allow-list) |

## 6. Per-project configuration (zero config)

A repo with nothing added must work. Detection order:

| What | Detected from | Override in `.ui-machine/` |
|---|---|---|
| Stack | Design Twin's detector (Compose in Gradle) | `config.yaml → stack` |
| Modules | Gradle settings | `config.yaml → defaultModule` |
| Build/test variant | Gradle tasks (first debug unit-test task, e.g. `testStgDebugUnitTest`) | `config.yaml → testTask` |
| App theme | Claude finds the app's theme wrapper in the code | `config.yaml → theme` |
| Locale / direction | Figma texts (Arabic → RTL) | `config.yaml → locale` |
| Figma value → app name map | A script reads the names from the app's code, per job, for this screen's values only (`design/render/app-names.md`), and lists the shared composables (`app-components.md`) | `design-map.md` (rarely needed; a list kept by hand gets old) |
| Coding rules | Repo's own `CLAUDE.md`, and the skills in `.claude/skills` whose description is about the stack (their full text goes into Claude's instructions; the others are named) | `rules.md` (extra rules), `config.yaml → skills` |
| Code the team does not want | - | `config.yaml → avoid` (checked by a script after every render) |
| Forbidden paths | Default: `**/*.gradle*`, `gradle/**`, `config/**`, `signing/**` | `config.yaml → forbidden` (can only add) |

Folder format (all files optional):

```
.ui-machine/
  config.yaml      # validated against a JSON schema; invalid → stop
  rules.md         # extra rules for Claude, plain Markdown
  design-map.md    # Figma value → app name; only for what the code cannot tell
```

```yaml
# .ui-machine/config.yaml (example)
stack: android-compose
defaultModule: common
testTask: testStgDebugUnitTest
theme: com.trianglz.core_compose.presentation.compose_ui.BaseTheme
locale: ar
forbidden: ["app/google-services.json"]
skills: [our-ui-rules]   # optional: skills in .claude/skills Claude must always get
avoid:                   # optional: text that must not be in new code, and what to use
  - { text: 'painterResource(', use: 'use ImageFromRes' }
```

## 7. The Compose adapter

- **Image**: Android SDK, JDK 21, Gradle, Bun (Design Twin scripts).
- **Render harness** (Kotlin, Robolectric): added from outside through a Gradle init script; no repo file changes. It draws the composable at the Figma frame size, walks the semantics tree, and writes size, place and colour of every tagged node.
- **The harness has no project imports.** The POC imported Mobil Care's theme classes directly; v2 splits it in two:
  - `DesignTwinHarness.kt`: generic, shipped with the adapter.
  - `ProjectTheme.kt`: generated **per job** in `design/render/` (never committed). It wraps the content in the project's theme, from `config.yaml → theme` or found by Claude. Not found → plain `MaterialTheme`, flagged under "Decisions to review".
- Multi-state: one render per state; each compared with its own frame.
- **Where a rule lives** (so the instructions stay short and no rule is lost):

| Kind of rule | Place |
|---|---|
| Clear yes or no (raw colour, very long file, forced direction, a team's `avoid` list) | A script: `code-check.ts`. Its findings come back with every `render`, and what is left goes in the PR |
| A fact in the app's code (names of values, shared composables) | Read from the code per job: `app-names.ts`, `app-components.ts` |
| Needs judgement | One of the four principles in `rules/compose.md` |
| Needed only sometimes (a text taller than in Figma) | A tip printed by `render` when it happens |
| About one team | That team's repo: `.claude/skills`, `.ui-machine/` |

## 8. Report and pull request

- PR title: `UI: <screen name>`. Description: result per state, side-by-side pictures, script measurements (not Claude's word), "Decisions to review", "Differences left", "What the developer must wire".
- No `ui-report/` folder in the code branch.
- Cost per job (from Claude Code's result) stored per project and user, shown on the job page.

## 9. Decisions made in this step (2026-12-20)

| Topic | Decision | Why |
|---|---|---|
| Rules location | Optional `.ui-machine/` with `config.yaml` + `rules.md` + `design-map.md` | Zero config by default; YAML with a schema catches mistakes early |
| Kotlin harness | Generic harness + per-job generated theme file | Removes the Mobil Care lock-in; harness stays inside the adapter only |
| Where code is pushed | Always a **new** branch, PR into the chosen target | Never overwrite or race with a developer's own pushes |
| Secrets vs Claude | Separate **build box** and **agent box** per job | Claude's `render` must build, but the build needs secrets; splitting them keeps secrets away from Claude |
| Git access | Requester's own OAuth token, used only by the worker | No personal SSH keys; users act only on repos they can access |
| Trigger | Website starts jobs directly; no repo polling, no webhooks needed | Simpler, and works on a PC with no public address |
| Report pictures | Orphan branch `ui-machine/reports` in the same repo | Same access as the repo; no public image links |
| Cancel / rerun / timeout | Cancel button, Run again button, 90-minute limit | Long jobs must not block the queue |
| Retention | Job logs and reports kept 90 days | Enough to debug, keeps the disk small |
| Testing | Core tests use a fake adapter, fake design source, fake provider; one real end-to-end run on the Mobil Care test copy per phase | Proves the seams are clean and the real path works |

## 10. Build phases

1. **Core engine** (no website): the POC job rewritten in TypeScript, multi-repo, multi-frame, generic harness, build box / agent box split. Run from a command line.
2. **Queue + workers + secrets box + masked logs.**
3. **Website + login** (GitHub/Bitbucket, connect the other) + merged project list + live branches.
4. **Frame picker** with pictures + state names (shared Figma account).
5. **Progress page** (steps + live logs) + PR with report on the right provider.
6. **Server-ready packaging**: images, one `compose.yaml`, env settings, Caddy HTTPS, daily DB backup, Cloudflare Tunnel for PC use, deploy guide.
7. Optional, last: Slack DM. (Personal "Connect Figma": done, [design](design-personal-figma.md).)

Each phase: short plan → user OK → build with tests → really run it → code review → show the result.

## 11. Open risks (the user should know)

| Risk | Effect | What we do |
|---|---|---|
| Each person's Claude **subscription** used through our site | Anthropic's rules allow signing in to the unmodified Claude Code, but do not settle this exact case | Ask Anthropic before opening it to the team ([two questions](design-personal-claude.md)) |
| Personal **Figma** logins are kept on the machine that runs the site | Its admin could reach them | Fine while each developer runs their own copy. On a shared server: decide again (a Figma plugin keeps the login out) |
| **Design Twin** is third-party | License for a shared team service unknown; we depend on its updates | User to check the license; it sits behind `DesignSource`, so it can be replaced |
| Design Twin cannot read the file key | Files matched by name | Two open files with the same name → stop with a clear message |
| "Can view" access may not be enough for the plugin | Teams would need to give more access | Test first in phase 4 |
| `figma-docker-test:v2` base image has no recipe | Cannot rebuild it on a server | Find or recreate its source before phase 6 |
| Gradle memory (4–9 GB per job) | Limits how many jobs run at once | Start with 2 workers; tune on the server |
| A full screen is not tested yet (only one small card) | Time and quality unknown | First end-to-end test in phase 1 uses a full screen |
