# Handoff: a colleague runs v2 on his own PC

Written 2026-12-21, at the end of the step-3 session. Read this first, then `docs/NEXT-VERSION-PROMPT.md` and `docs/plan-phase-5.md`.

## The goal (decided by the user, 2026-12-21)

A teammate wants to use UI Machine on **his own Jetpack Compose project, on Bitbucket**.

- He runs **v2 on his own PC**, with **his own accounts**: his Claude subscription, his Figma login, and his own Bitbucket OAuth consumer.
- The user's PC does **not** stay on for him. Nothing of the user's (tokens, logins, secrets) goes to him.
- He is **new to Docker**. He needs a README that takes him from "install Docker" to "first PR", with no guessing.
- This is the same "deploy package" the handoff already planned for the server (images, one `compose.yaml`, settings from env, deploy guide). His PC is simply its first host.

Decisions already made, so don't reopen them:
- **Not the PoC.** Its Kotlin harness imports Mobil Care theme classes, so it won't compile in his project. v2 has no Mobil Care code left (checked: one comment only).
- **Not "use the user's site through a tunnel".** The user rejected it: her PC would have to stay on, and he must use his own Claude subscription.

## How to talk to the user

Simple Egyptian Arabic, short sentences, headings, bullets, tables. She is **not a backend engineer**. Decide technical choices yourself using best practice, explain why in one line, and ask only for a veto. Never start Docker without asking (RAM). Never push or open a real PR without asking.

## Where things stand

- Branch `v2/phase-3`. Nothing is pushed.
- **Step 3 is built but NOT committed.** That covers the real GitHub and Bitbucket PRs, the token-in-`.git/config` fix, the token refresh lock, the progress page with live logs, the Result card (Figma vs. built, plus Claude's decisions), Cancel and Run again, and frames pasted by link.
  - Tests pass: 6 web, 40 unit, 54 DB. Typecheck and lint are clean.
  - Files that are this work: everything in `git status` under `v2/apps/web`, `v2/apps/worker`, `v2/packages/auth`, `v2/packages/providers`, `v2/packages/core/src/git.ts`, `v2/packages/core/test/git-credentials.test.ts`, `v2/compose.yaml`, `v2/package-lock.json`, plus `docs/plan-phase-5.md` and this file.
  - **Not ours, never commit:** `adapter-compose/**`, `core/src/{report,runner,types}.ts`, `core/test/units.test.ts`, `docs/NEXT-VERSION-PROMPT.md`.
- All services run on the user's PC, and the worker runs the new image.
- **No real PR has been opened yet**, on either provider.
- Bitbucket consumer (workspace `hager-uim`) and the GitHub App still have **read-only** permissions.

## Next steps, in order

### 1. Commit step 3 (ask first)
Commit only the files listed above.

### 2. First real run on Mobil Care (proves push + PR before anyone else depends on it)
1. The user adds **Repositories: Write** and **Pull requests: Write** to the Bitbucket consumer, then disconnects and reconnects Bitbucket on the Accounts page.
2. New screen on `trianglz/mobil_care`, base `ui/compose-upgrade`, one frame link (e.g. `...Mobil-Care?node-id=57339-18059`), module `common`. The user presses Build (auto mode blocks Claude's click).
3. Watch it: steps, live logs, then the Result card and PR link. **Ask before the push.**
4. Check: the PR exists on Bitbucket and targets `ui/compose-upgrade`, the job folder's `.git/config` has no token, and the logs show no token.

### 3. Make v2 portable (things that only work on this PC today)

| # | Problem today | Fix |
|---|---|---|
| a | `images/figma/Dockerfile` starts `FROM figma-docker-test:v2`, which exists **only on this PC** | Write its recipe as a real Dockerfile. `docker history figma-docker-test:v2` shows the full recipe: Ubuntu 22.04, Xvfb/x11vnc/noVNC/openbox, figma-linux 0.11.5 `.deb` from GitHub, Firefox, Bun 1.4.5, `@design-twin/dtwin@0.2.0`, user `app`, `start.sh`, `tini`. Copy `start.sh` out of the image. The image was checked: it holds **no login, token or user file**. |
| b | Volume `figma-login` is `external: true, name: figma-docker-test-login2` | Make it a normal named volume (e.g. `uim-figma-login`) that compose creates. |
| c | `TEST_REPO` is required (`:?`) and mounts a local Mobil Care copy | Make it optional. Only local test projects need it. |
| d | `CLAUDE_TOKEN_FILE`, `UIM_HOME`, `GRADLE_CACHE` are paths on this PC | The setup script writes them (see e). |
| e | The secret files are made by hand | A **PowerShell setup script** (`v2/setup.ps1`, plus `setup.sh` if he's on Mac). It creates `UIM_HOME`, random `db-password` and `secrets-key`, an empty `github-client-secret` (turns GitHub off), and asks for the Bitbucket client id and secret, his Figma file link and the Claude token. Then it writes `v2/.env`. It never prints secrets. |
| f | The Figma box opens one fixed file (`FIGMA_FILE_URL`) | For him, his file in `.env` is enough to start. Later: the box opens each job's file. |
| g | Fixed names (`uim-db`, `uim-jobs`, `uim-worker`, `uim-egress`) | Fine on his PC. They clash if two copies run on one PC, so for the clean-room test use another PC or VM, or stop the user's stack first (ask). |

### 4. README for him (`v2/README-setup.md`)
Written for someone who has never used Docker:
1. **What his PC needs:** Windows with WSL2 (or a Mac), **16 GB RAM minimum, 32 better**, about **40 GB free**. Install Docker Desktop and give it enough memory (`.wslconfig` on Windows).
2. **Get the code** (zip or repo access; the user decides).
3. **Claude:** install Claude Code, run `claude setup-token`, and paste the long-lived token into the setup script. It uses **his** subscription.
4. **Bitbucket:** in his workspace, go to Settings → OAuth consumers → Add.
   - Callback URL: `http://localhost:3000/auth/bitbucket/callback`
   - Permissions: Account Read, Repositories **Write**, Pull requests **Write**
   - "This is a private consumer" ticked
   - Paste the key and secret into the setup script.
5. **Run** `setup.ps1`, then `docker compose up -d --build`. The first build is slow (the Android image is big).
6. **Figma login, once:** open `http://localhost:6080/vnc.html`, sign in to Figma normally, and wait for the logs to say `READY`. The login is kept across restarts. His design file must open with that account.
7. **Use it:** open `http://localhost:3000`, log in with Bitbucket, add his repo, then New screen.
   - If his build needs private tokens, add them under Build values.
8. **When something fails:** a short table of common messages, e.g. `LOGIN NEEDED`, `low disk`, a Bitbucket 401 (fix: reconnect), and a build failure (open the logs).

### 5. Clean-room test (before he gets it)
Run the README **exactly as written**, from a fresh copy, with fresh secrets and no reused volumes. Ideally use a different machine or VM. Every step that needs knowledge not in the README is a README bug.

Pass criteria:
- Setup finishes with no manual edits.
- The Figma login works from the screen.
- Bitbucket login lists the right repos.
- One job reaches a PR.
- Restarting Docker keeps the Figma login and the data.

### 6. Hand it over
The user sends the code plus the README. He does the setup; the user or a new session helps if he gets stuck. His first job will show whether his project builds without private tokens.

## Open questions for the user

- Is his PC **Windows or Mac**? (Decides `setup.ps1` vs `setup.sh`, and the Docker notes.)
- How does he get the code: **repo access** (needs a push, so ask) or **a zip**?
- Is **view access** to a Figma file enough for the Design Twin plugin to export? Untested. If not, he duplicates the file into his own drafts. That's what was done for Mobil Care ("Final UI (Copy)").

## Facts checked this session (no need to recheck)

- The Bitbucket OAuth app sees whatever **the logged-in person** can see. The workspace it lives in (`hager-uim`) only decides who manages the app. That's why the user saw her trianglz repos.
- There is **no Figma API key**. Figma runs as a real desktop app in the box, logged in once, and the login lives in a Docker volume.
- The user's PC disk is 95% full (18 GB free). The worker refuses jobs under `UIM_MIN_FREE_GB`.

## Asked and answered: "why not just put it on Cloudflare?"

Cloudflare **Tunnel** hosts nothing: it only gives the user's PC a public address, so her PC must stay on. That option was rejected. Cloudflare's own compute (Workers, Pages, and Containers) can't run this stack. It needs a long-running Figma desktop app with a saved login, Android Gradle builds, Postgres and Docker volumes. The real hosted option is still the planned **server** (one Linux box, ~64 GB RAM, e.g. Hetzner, about €50–100/month). If the company pays for one, the whole team shares it, and nobody's PC stays on.
