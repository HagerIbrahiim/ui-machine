# UI Machine v2: handoff prompt

> **For the user:** open a new Claude Code session in `D:\trianglz\ui-machine` and send:
> `Read docs/NEXT-VERSION-PROMPT.md, section 0, and start the New screen page.`
> Everything we agreed on is in this file. You do not need to explain it again.

---

## 0. Where we are now (2026-12-21): start here

Steps A and phases 1–3 are done (`docs/spec.md`, `docs/plan-phase-*.md`; branch `v2/phase-3`, last commit
`2aebeb5`, never pushed). The user has a session with colleagues in a few days: anyone should be able to log in,
add their own repo and build a screen end to end. Agreed order:

| # | Work | State |
|---|---|---|
| 1 | Accuracy (text heights, app theme) | **done**, commit `abebd1f`: Loyalty card 0 high / 5 medium, see "Accuracy progress" in 4b |
| 2 | **New screen page**: Figma link + state names + frame ids, **no frame pictures** (pictures = later) | **next, this chat** |
| 3 | Progress page (steps + live logs) + PR opened on Bitbucket/GitHub | after 2 |
| 4 | Cloudflare Tunnel so colleagues reach the site from the PC | after 3 |
| 5 | Rehearsal with a colleague's account and repo | last |

**Accuracy is finished and committed** (`abebd1f`). Still open there, for later: corner radius is not measured,
and results vary a little from run to run (consider "best of two"). Other chats may be working in this folder:
commit only your own files, never stash, reset or switch branch.

**New screen page, what it must do** (spec phase 4, reduced): a signed-in user picks one of their projects and a
live branch (base), pastes a Figma link, adds one or more frames as `node id = state name` (one marked default),
a screen name and the module; submit enqueues the same job the CLI enqueues (see the `enqueue` command in
`v2/apps/cli/src/main.ts`, and the queue in `v2/packages/store`). Only users who can read the repo may submit.
Show the job id and link to a simple job page (the full progress page is step 3).

**Facts the next chat needs (no secret values here):**
- Run: `cd v2; docker compose up -d` (db, worker, figma, egress, web on http://localhost:3000). CLI inside the
  worker: `node --import tsx apps/cli/src/main.ts …` (`--experimental-strip-types` does not work).
- `v2/.env` (git-ignored) holds `GITHUB_CLIENT_ID`, `GITHUB_APP_SLUG=ui-machine-local`, `BITBUCKET_CLIENT_ID`,
  `UIM_GRADLE_RO_CACHE`, `TEST_REPO=../repo.git` (local test copy of Mobil Care, `/repos/repo.git` in the worker).
- Secrets live only in `C:\Users\11\.uim` (GitHub client secret, Bitbucket client secret, GitHub App key). Never
  open or copy them.
- GitHub App `UI Machine (local)` is installed on the user's personal account only (the trianglz org needs an
  owner's approval; the user declined for now). Bitbucket OAuth consumer lives in workspace `hager-uim` and
  **does** see the user's trianglz repos (Mobil Care), no trianglz admin needed.
- Test project: `trianglz/mobil_care` (project 5). Test card: Loyalty Main Card, Figma
  `https://www.figma.com/design/oPROzE1hUlX2u9EtH7WYQI/Mobil-Care`, frames `57339:18059=Blue*`,
  `57384:12259=Gold`, `57384:12298=Silver`, module `common`.
- Base branch for Mobil Care jobs: **`ui/compose-upgrade`** (pushed to Bitbucket and copied into the local
  `repo.git`; `27448a5` = real `release-18` `9583c63` plus Compose BOM 2026.05.00, needed for
  `LineHeightStyle.Mode.Tight`). Without it text comes out taller than Figma; the Mobil Care team decides
  whether to merge that upgrade into their release branch.
- If Docker Desktop will not start: a stuck `%LOCALAPPDATA%\Docker\run` folder; rename it and start Docker.
- PRs go to `ui/*` branches, never `master`. Ask the user before the first real push or PR on Mobil Care.

---

## 1. Who you are working with

- The user is **not a backend engineer**. You are their technical validator: choose the best approach, justify it, and write the code to the best practices of the language you pick.
- Talk to them in **simple Egyptian Arabic**, short sentences, headings, bullets, tables. Explain any technical term in one plain sentence.
- **Push back** when something they say has a better alternative. Be honest about trade-offs ("best, but takes longer" vs "easier, faster").
- Do not rush. One topic at a time. When you ask questions, ask **one at a time**, with your recommendation first.

## 2. What exists today (the POC)

The POC was removed on 2026-12-25; commit `cca5a64` still has all its files, with `docs/old-version-README.md` to
explain them. What v2 needs of it (Design Twin) is in `v2/vendor/design-twin`. Short version:

- A developer pushes a `ui/*` branch with `ui-request.json` (one Figma link). The machine builds the screen in **Jetpack Compose**, measures it against Figma, fixes up to 8 times, and pushes code + a `ui-report/` folder back to the same branch.
- Written in **Bash + Python + Kotlin**, in **2 Docker containers** (`figma/`, `builder/`), started by `compose.yaml`.
- `builder/plugin/` is the third-party **Design Twin** plugin (we did not write it). It exports Figma designs and compares measurements.
- It achieved its POC goal: push in, code out, nobody in the middle (first trial: 16 Dec 2026, one small card, 13 minutes).

### How the POC really ran

Everything ran on **one PC** (the user's):

- A colleague pushed to **Bitbucket**. `bridge/sync.sh` on the PC polled Bitbucket every 15 s with **the PC's own SSH access**, copied `ui/*` branches into `bridge.git`, and pushed results back.
- `local.properties`, the Claude token and the Gradle cache were read from folders on the PC (`SECRETS_DIR`, `CLAUDE_TOKEN_FILE`, `GRADLE_CACHE` in `.env`).
- **ngrok** (`tunnel/`) exposed only the **Figma screen** (port 6080), so someone could log in to Figma remotely. It did not run the machine.

### Known problems

| Problem | Where |
|---|---|
| **Hard-coded to one project**: one Figma file, one repo, Mobil Care colours in `design-map.md`, default module `common` | `.env`, `builder/design-map.md`, `builder/job.sh` |
| **The Kotlin harness imports Mobil Care's own theme classes** (`MobilCareLightColors`, `MobilCareDimensImpl`, `MobilCareComposeUIComponentsImpl`), so it only compiles inside Mobil Care. The harness must stay Kotlin (it runs inside the Android project as a Robolectric test to draw and measure Compose), but the theme must come from per-project config | `builder/harness/DesignTwinHarness.kt` |
| **Polling everywhere**: every 15 s for pushes, every 3 s for design pulls, waits up to 20 min for a design | `builder/watch.sh`, `figma/pull-loop.sh`, `builder/job.sh` |
| **One job at a time**, all jobs share one work folder `/work/repo` | `builder/watch.sh`, `builder/job.sh` |
| **One Figma link per request** | `ui-request.json` |
| **Logs do not hide secrets** | everywhere |
| **Plain-text password** for the ngrok address inside the project folder | `tunnel/policy.yml` (rotate it if this folder is ever shared) |
| Report folder `ui-report/` lands in the code and must be deleted before merge | `builder/job.sh` |
| Disk usage: drive C dropped to 4 GB during a run | see README |

`local.properties` in Mobil Care holds tokens to download **private company libraries** (`authToken`, `mobilawyUsername`, `mobilawyToken`) plus E2E keys. Without them the build fails. `settings.gradle` reads them from **environment variables first**, then the file.

## 3. The goal

Turn the POC into a tool **any developer on the Android team** can use on **their own repo**, with **their own rules**, keeping the same core job: Figma frames in, verified Compose code out as a pull request.

## 4. Already decided with the user (do not re-open unless you find a real problem)

### User experience

**Entry point: a website.**

#### Accounts and login

**One UI Machine account per developer, with several connected accounts** (like Vercel or Netlify).

- Log in with **either** GitHub or Bitbucket. No email/password of our own, so there is no site password to leak.
- Then connect the other one from a "Connect your accounts" page, or later from settings. Logging in with either one opens the same account.
- A developer with only Bitbucket (or only GitHub) just uses that one. Nothing forces them to connect the other.
- Users see only repos they can access in the connected providers.

```
┌─ Connect your accounts ─────────────────────┐
│  GitHub      ✅ Connected  (ahmed-dev)        │
│  Bitbucket   [ Connect ]                     │
│  Figma       [ Connect ]   ← later phase     │
│  Slack       [ Connect ]   ← later phase     │
│                         [ Continue → ]       │
└──────────────────────────────────────────────┘
```

- **Add project** shows **one merged list** of repos from all connected providers, each tagged `[GitHub]` / `[Bitbucket]`, with search. A project added once by anyone appears ready for teammates with repo access.
- **Home** shows screens and projects from both providers together, each tagged.
- **The pull request opens where the repo lives** (Bitbucket PR for Bitbucket repos, GitHub PR for GitHub repos).

#### Figma and Slack come later (optional, last phase)

- **Slack** is truly optional: without it, users follow progress on the site and get the PR email from GitHub/Bitbucket.
- **Figma**: *someone's* Figma access is always required, because the machine has to read the design. Start with a **shared machine Figma account** (as in the POC): each team invites it once to their Figma files as a viewer, and users connect nothing. Later, add **"Connect Figma"** per user, so each developer can use any file they can see without the invite step.
- Build everything else first, then add personal Figma connection and Slack.

```
FIRST TIME (once)
  Login with GitHub or Bitbucket → connect the other one (optional)
  → "Add your first project" → pick a repo from the merged list
  → site checks the repo for the project's setup/rules files
       found → ok;  missing → [ Create them for me ] opens a PR with templates
  → Project secrets: paste local.properties content (skipped if not needed)
       stored encrypted, nobody can see it again, not even who pasted it
  → (later phase) connect Figma and Slack

EVERY TIME AFTER
  Open site (still logged in) → [ New screen ]
  → pick project, module
  → Code goes to: (•) New branch from [base ▾]   ( ) My existing branch [▾]
       branch lists are fetched live from Bitbucket/GitHub every time
  → paste ONE Figma page link → site shows all frames as PICTURES
  → click the frames you want → give each a state name (one marked default)
  → Notes → [ Build ]
  → progress page (can close the site, the job keeps running)
  → PR email from GitHub/Bitbucket
  → (later phase) private Slack DM: Done ✅ / Stopped ❌ + Figma-vs-app picture + PR link
```

- **Multiple frames = one screen with all its states.** States can be anything (won, lost, expanded, selected…), not only loading/empty/error. Output: one composable with a state parameter + one preview per state. Verification and the report cover **each state** against its frame.
- State names come **from the user**, never guessed. Prefill from clear frame names; empty and required when the name is unclear (e.g. `Frame 4821`). If the frames look like different screens, ask whether to build them separately.
- **Users see only the repos they can access** in Bitbucket/GitHub. No new permission system. A project added once by anyone is visible to teammates who have repo access.
- **Home page** is simple: `[+ New screen]`, "My screens" (status + PR link), "My projects". Not a heavy dashboard.
- **Database is needed**: users, projects, requests, status, logs. Refresh loses nothing.
- **Progress page**: steps on top (like a delivery tracker: got design ✅, builds ✅, Claude writing ⏳ try 3/8, final check, PR ready), **full live logs below** (collapsible). On failure, logs open at the error line. Users are developers, so hide nothing.
- **Result**: a **pull request**, with the report and side-by-side pictures in the PR description, so no `ui-report/` folder in the code.
- **Notification**: private Slack DM to the requester only, not a channel.

### When Claude (inside a job) stops vs continues

| Level | When | Examples |
|---|---|---|
| 🛑 **Stop** with a clear reason | Cannot produce something correct | rules file missing or invalid; Figma link inaccessible / no node-id; module does not exist; project does not build before any change; change needs forbidden files (Gradle, config, signing); two rules contradict each other |
| ⚠️ **Continue and flag** in a "Decisions to review" section of the report | Claude made a choice itself | Figma colour/font not in the rules; existing component close but not identical; rule and Figma disagree (**the rule wins**) |
| ✅ Continue | Everything is clear | — |

Never make a silent choice (the first trial used a semi-transparent app blue instead of Figma's exact colour, unreported).

### Scale and platform

- **Queue + a configurable number of parallel workers** (start with 2–3). Each job fully isolated (own folder, own secrets). Parallel does not hurt quality; resources do (Gradle needs 4–9 GB RAM). Users see their place in the queue.
- **Per-project configuration and rules**, read by Claude from the user's repo. Exact location/format is still open (proposal: a `.ui-machine/` folder with config, rules, design map). This replaces the hard-coded `design-map.md`.
- **Framework-agnostic core, Compose is the first adapter** (decided 2026-12-20, replaces "Compose only"). The core (website, queue, workers, Figma pull, comparison, report, PR) knows nothing about Android. Everything stack-specific lives in an **adapter**: how to build, how to render and measure, Claude's coding rules for that stack, its Docker image, its secrets format. Each project names its adapter in its config (e.g. `stack: android-compose`). Every adapter returns the **same measurement format**, so comparison and report never change. Only the Compose adapter is built in v2. Proof the seam is clean: the core's tests run with a small fake adapter. No XML projects exist.
- Runs on a PC for now, but **must be server-ready** from day one.

### Security (top priority for the user, never skip it)

- Secrets stored **encrypted** on the server, per project. Never shown after saving.
- Secrets **never** committed to Git (the POC already excluded `local.properties`, keep that).
- Secrets **masked in all logs** (users watch logs live).
- Claude inside a job must not print, copy or send secrets.
- A job sees **only its own project's** secrets.
- No personal accounts inside the machine: repo access through each user's login or a dedicated machine account, never one person's SSH key.

## 4b. Known later-phase work (not in v2, but designed for)

Keep this list current. Anything pushed out of v2 goes here, so it is never lost.

| Item | Why later |
|---|---|
| Adapters for other stacks (React/web, SwiftUI, Flutter) | No team is waiting for them; each one is a new build + render + measure path |
| Per-user "Connect Figma" | Shared machine Figma account is enough to start |
| Slack DM when a screen is done | PR email from GitHub/Bitbucket covers it at first |
| `preview/` APK for viewing on a phone | Compose-specific; decide later whether it becomes an adapter feature |
| Personal Figma, preferred way: our own Figma plugin with a "Send to UI Machine" button, run in the user's own Figma | Free, no API limits, any file the user sees; needs a plugin built and installed once per user |
| Read project secrets from a vault (AWS/Google Secret Manager, 1Password, HashiCorp Vault) instead of the paste page | Chosen by the user as phase 2; the "secrets box" interface makes it a swap |
| Run jobs inside the team's own CI (Bitbucket Pipelines / GitHub Actions) so CI secrets are used directly | Costs pipeline minutes, memory/time limits, two systems to maintain |
| Figma REST API as a second design source | Free seats get ~20 Tier-1 reads/month; only worth it with a paid Dev/Full seat |
| **OPEN POINT, must be done before hand-off: accuracy back to POC level.** v2 runs of the Loyalty card had 6 and 13 medium differences (heights off by 10–20 px); the POC's Reward Redemption Dialog had 6, all 1–2 px. Cause (found 2026-12-20): going generic dropped 3 Mobil Care-specific things: (1) the POC harness drew with the app's real `BaseTheme`; in v2 Claude must fill `ProjectTheme.kt` and failed both runs, thinking compiled-library classes can't be imported, so text line heights were wrong; (2) the hand-written `design-map.md` (Figma value → app name); (3) project rules (Material 2 only, RTL, the gap rule). Fix: tell Claude where to find the theme (the Activity's `setContent`) and that library classes import fine; flag the PR loudly when `ProjectTheme` is still plain; allow `theme` in `.ui-machine/config.yaml`; build the colour map automatically from the project's theme files; then rerun the same card and compare numbers. Also: results vary run to run, so consider "best of N" or a stricter retry rule | User's decision (2026-12-20): leave it to the end, since it is mostly prompt and rules, not architecture |

### Accuracy progress (2026-12-21)

Cause confirmed: Claude's box has no compiled libraries (they download only in the build box, which holds the
secrets), so Claude searched for `core_compose`, did not find it, and never tried to import `BaseTheme`.
Changed in `adapter-compose` (generic, nothing project-specific): step-by-step theme rule (`setContent` → DI
module → build the same object; "you will not see library files, write the import and let the build check");
`design/render/app-colors.md`, every colour the repo names, by value; a `> [!WARNING]` at the top of the PR when
`ProjectTheme.kt` is still plain (new optional `Adapter.warnings`).

Same Loyalty card, same frames, local test copy only:

| Job | Theme | High | Medium | Height / y errors |
|---|---|---|---|---|
| `zla6vm` (before) | plain | 0 | 13 | 5 |
| `czm04m` | hand-made MaterialTheme | 0 | 6 | 0 |
| `hm8ywj` | **real `BaseTheme`, set up like the Hilt module** | 0 | 12 | 0 |

**But the pictures of `hm8ywj` show clipped letters** ("Mobilawy", "2365"): Claude pinned text boxes to Figma's
height, so the boxes measure right while the letters are cut. The measure checks boxes, not letters.

**Line-height test (2026-12-21, build box, no secrets):** one 16sp text in Mobil Care's `english_regular`, five
ways. Every box is 30.2 dp tall: no lineHeight, lineHeight 20, +Trim.Both, +Trim.None, +Proportional. Letters are
15.6 dp and sit inside. So with Compose BOM 2025.06.01 `lineHeight` cannot make a line shorter than the font's
own height (the app's fonts are 1.9× their size: `hhea` ascent+descent). POC round 2 saw the same on a real phone;
POC round 1 fixed it only by raising Compose for `LineHeightStyle.Mode.Tight`. Fixing it in the app (newer
Compose, or font files) is the Mobil Care team's call. For the machine: add a check that letters stay inside
their box (else high), and tell Claude that a height helper must centre the letters, never cut them.

**Same test with Compose BOM 2026.05.00 + `Mode.Tight` + `Trim.Both`: the box is 20.0** (letters 15.6, inside).
So the user approved and we pushed **`ui/compose-upgrade`** to Bitbucket `trianglz/mobil_care` (`27448a5`, from real
`release-18` `9583c63`, one line: `compose_bom_version` 2025.06.01 → 2026.05.00; whole app compiles, 12 modules,
0 errors, 141 warnings, 99 of them deprecations). Also copied into the local `repo.git`.
Machine changes: harness writes `textHeight` (full laid-out text height); `textFitDeltas` makes "textCut" a
**high** difference when it is >1 dp taller than its visible box; the text rule now says `lineHeight` +
`LineHeightStyle(Center, Trim.Both, Mode.Tight)`, never force a text's height.

Run `aede91` (base `ui/compose-upgrade`): **0 high, 5 medium per state, no cut letters, heights right**, Claude
used `Mode.Tight` (and `Mode.Fixed` where Figma's line is taller than the font). **But it fell back to
`MaterialTheme` again** ("BaseTheme lives in a library I can't read"), so the font in the picture is the fallback,
not the app's. Claude follows the theme rule in some runs (`hm8ywj`) and not in others. **Open:** make the theme
deterministic, e.g. the render step refuses a `ProjectTheme` that does not use what the Activities pass to
`setContent`, with a message that library classes compile. Also not measured: corner radius (the banner's
rounded top corners came out square).

**Theme made strict (2026-12-21):** `src/app-theme.ts` finds what the Activities pass to `setContent { … }`
(any repo; for Mobil Care it finds `baseTheme.Base_Theme`, type `…core_compose…BaseTheme`). Claude's renders
(not the first build) refuse to measure until `ProjectTheme.kt` uses it, and the refusal shows the class's public
API read with `javap` from the Gradle cache. Escape: the line `// ui-machine: no app theme: <why>` (PR warning).
Also fixed a machine bug: an old `build/test-results` XML was read as the new failure, so Claude got the same
stale error on every try (run `12ef30` stopped after 8 renders). Results are now deleted before each draw.

**Run `f82b11` (base `ui/compose-upgrade`): the best so far.** Real `BaseTheme` built like `MobilCareModule`,
the app's font, `Mode.Tight`, rounded top corners, no cut letters; **0 high, 5 medium per state** (text widths
from Figma's missing EMprint font). Pictures in the side-session notes folder, `screens/s1..s3-f82b11.png`.

The height problem is gone. All medium differences left are text widths and x shifts of 1–4 px from Figma's
missing EMprint font. Still open: (1) Claude says the Robolectric render ignores `lineHeight`, so it fixes text
heights by hand; check this in the harness, it may be the real root of the old height errors; (2) results vary
run to run (6 vs 12); consider "best of N".

## 4c. Decided in Step A (2026-12-20)

- **Language:** TypeScript for website, API, core and workers. Kotlin only inside the Compose adapter's render harness.
- **Architecture:** monorepo; Next.js (website + API); PostgreSQL; pg-boss queue in the same database (its ~2 s check for new jobs is the only polling left); configurable workers; a fresh container per job, deleted at the end, with only that project's secrets as environment variables (no `local.properties` file in the work folder); live logs by Server-Sent Events, masked before storing; shared read-only Gradle cache plus a small writable one per worker. Later: Redis queue, a vault for secrets, Kubernetes, only if needed.
- **Design source:** Design Twin in the Figma container, behind a "design source" interface (list frames, thumbnails, export frame), called directly (no folder polling). One shared machine Figma account; each team shares its files with it once. Build and test first: (1) opening any pasted file automatically, (2) whether "can view" access is enough for the plugin. Files are matched by name (the plugin cannot read the file key); two files with the same name → stop with a clear message.
- **Zero config:** a project with nothing added must work. The machine detects the stack (Design Twin), modules and build/test task (Gradle), theme and names (Claude reads the code; Design Twin can bootstrap the map), rules (the repo's own `CLAUDE.md` / `.claude/skills`). `.ui-machine/` is **optional**, only to override defaults. This changes the stop rule: a **missing** rules file is fine; only an **invalid** one stops the job. No theme found → plain theme, listed under "Decisions to review".
- **Project secrets (v2):** a paste page on the website (name + value, once per project, repo admins only), never in config files. Bitbucket/GitHub CI secrets cannot be read by outside programs, so they cannot be reused directly. Protections: ask teams for a **separate read-only token just for UI Machine** (not the CI or a personal token); encrypted, write-only; encryption key stored apart from the database; **only the build step gets the secrets, Claude's process never does**; masked in logs; change history (who/when, never the value); gone with the job's container. Missing secrets are detected from the first build's "not allowed" error → stop with "ask your team lead to add build secrets". Storage sits behind a "secrets box" interface so a vault can replace it (phase 2).
- **Hosting (decided 2026-12-20):** build and fully test everything on the user's PC first; actual hosting is the **very last step, done by someone else**. So the deliverable must be hand-off ready: all parts as container images, one `compose.yaml`, all settings from environment variables, automatic HTTPS (Caddy), daily database backup, low-disk pause, and a short **deploy guide** for whoever hosts it. Target server: one Linux machine, ~64 GB RAM, 8–16 cores, 250+ GB SSD, Docker Compose (no Kubernetes). Suggested provider: Hetzner, unless the company has a cloud account or spare server. While on the PC, teammates reach the site through a Cloudflare Tunnel (free, fixed address, no password file) instead of ngrok. Blocker for any move: the source/recipe of the `figma-docker-test:v2` base image.
- **Changed 2026-12-23:** each person connects their own Claude subscription. See `design-personal-claude.md`. The next line is the old decision.
- **Claude account:** one **subscription** account for the whole machine, as in the POC (user's decision, 2026-12-20). Risks told to the user: subscriptions are meant for one person, so powering a shared team tool may not fit Anthropic's terms (user to check); all jobs share one usage limit. Design for it: when Claude reports a usage limit, the queue **pauses** and resumes after the reset, and jobs are not failed; Claude login sits behind one small "Claude auth" setting, so switching to an API key later is a settings change. The estimated cost per job is still read from Claude Code's result and stored per project/user.

## 4d. Spec written (2026-12-20)

All open points below were decided and written into **`docs/spec.md`** (section 9 lists the new decisions). Next: the user approves the spec, then Step B phase 1.

## 5. Still open: you propose, the user approves

> **How the user wants decisions made (2026-12-20):** the user is not an Android, frontend or backend developer. **Decide** using best practices and clean code, explain the choice simply, and ask only for a veto. Anything that would grow the scope goes to section 4b, not into v2.

Decide each with a short comparison table and a clear recommendation, in simple words:

1. **Language and stack** (TypeScript, Python, Kotlin, Go, other). Note: changing the language alone will not fix performance. The slowness comes from polling and the Gradle build, so recommend the **architecture** too (webhooks instead of polling, a real job queue).
2. **Architecture**: website, API, database, queue, workers, how workers build Android projects in isolation, Gradle cache sharing.
3. **Getting design data for the frame picker.** The POC used Design Twin inside a Figma desktop container because it works on the **free Figma plan with no Figma API**. Option B needs frame thumbnails and design data from a pasted link. Find the best way that works first with the **shared machine Figma account** (agreed starting point), and later with per-user "Connect Figma". Say what each costs in time and plan limits.
4. **Where per-project rules live** and their format.
5. **Claude usage**: one shared token or per team; how to track cost per project/user.
6. **Hosting target** for later (what the server needs).
7. Anything else you find that we missed. Raise it, do not decide alone.

## 6. How to work

### Step A: agree on the whole picture (no code)

1. Read `docs/old-version-README.md`, `compose.yaml`, `builder/`, `figma/`, `bridge/`, `tunnel/`, and skim `builder/plugin/README.md`.
2. Tell the user in a few lines what you understood. Wait for their OK.
3. Go through the open points in section 5, **one at a time**, with a recommendation each.
4. Write **one spec file**: `docs/spec.md` (UX, language + why, architecture, security, per-project config, open risks).
5. The user approves the spec. **No code before that.**

### Step B: build in small phases (one at a time)

Proposed phases (adjust in the spec if needed):

1. Core engine: the same job as the POC, rewritten cleanly in the chosen stack, already multi-repo and multi-frame ready. No website yet.
2. Queue + configurable parallel workers + encrypted per-project secrets + masked logs.
3. Website + login with GitHub or Bitbucket + connect the other provider + merged project list + live branches.
4. Frame picker with pictures (option B) + state names, using the shared machine Figma account.
5. Progress page (steps + live logs) + PR with report, opened on the right provider.
6. Server-ready packaging.
7. Optional, last: per-user "Connect Figma" + Slack DM when a screen is done.

For **each phase**: write a short plan, get the user's OK, build with tests, verify it really works (run it, do not just claim it), review the code, show the result, then move to the next phase.

### The rule for choosing "agree first" vs "one by one"

> Can a later decision break work done before it?
> - **Yes** → agree first (language, architecture, UX).
> - **No** → go one by one.
> Either way, every build step must be small enough to check.

## 7. Do not

- Do not delete or change the POC files. Keep them as reference; build v2 beside them.
- Do not push to the real Bitbucket repo, create accounts, or touch real secrets without asking the user first.
- Do not copy secret values into any file, log, prompt or message.
- Do not write code before the spec is approved.
