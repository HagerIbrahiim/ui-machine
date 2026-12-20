# Phase 3 plan: website, login, projects, secrets page

> Status: **built and real run passed (2026-12-20), not committed.** Spec: `docs/spec.md` (sections 2, 5, 10). Phase 2: done (`docs/plan-phase-2.md`).

## Goal

The first thing a developer uses by hand. Log in with GitHub or Bitbucket, connect the other one, add a
project from one merged list of repos, and (repo admins only) give it its build values. Home shows "My
projects" and "My screens" (the jobs from phase 2).

**Read-only towards GitHub and Bitbucket.** This phase only reads: who you are, your repos, branches and
permissions. Nothing is pushed or opened on a real repo. Real PRs come in phase 5.

Not in phase 3: the "New screen" form with frame pictures (phase 4), the progress page and real PRs
(phase 5). Until then, jobs are still queued from the command line.

## What gets built

| Piece | What it does |
|---|---|
| `apps/web` | Next.js website (App Router, server-rendered, Tailwind) |
| `packages/providers` | GitHub and Bitbucket behind one `RepoProvider` interface: login, user, repo list, branches, "is admin" |
| `packages/store` | New tables: users, linked accounts, sessions; projects get a provider and owner |
| `compose.yaml` | Adds `web` on `localhost:3000` |

### Pages

```
/login                → [ Continue with GitHub ]  [ Continue with Bitbucket ]
/accounts             → GitHub ✅ connected (name)   Bitbucket [ Connect ]
/                     → My projects · My screens (status, link to the job)
/projects/add         → one merged, searchable repo list, tagged [GitHub] / [Bitbucket]
/projects/<id>        → branches (live, searchable), build values summary
/projects/<id>/secrets → admins: add / replace / delete values (never shown), "not secret" option, history
                         others: "Only repo admins can add build values"
```

## Decisions (best practice, ask for a veto only)

| Topic | Decision | Why |
|---|---|---|
| Login code | Our own small OAuth flow with the `arctic` library, sessions in our database | Full control over linking two providers and over token storage; no beta auth framework |
| Linking accounts | Logging in with GitHub or Bitbucket opens the same account once linked. Linking happens only from `/accounts` while logged in, **never by matching emails** | Email matching can hand an account to the wrong person |
| Provider tokens | Encrypted with the same key ring as project values, never sent to the browser. Bitbucket tokens refresh themselves | They are as sensitive as passwords |
| Sessions | Random 32-byte id in an http-only, SameSite=Lax cookie; only its SHA-256 hash stored; 30 days, renewed on use; logout deletes it | A stolen database cannot be used to log in |
| OAuth safety | `state` check (and PKCE where the provider supports it) on every login | Stops login forgery |
| Who sees a project | Anyone whose provider says they can read the repo, checked live (cached 1 minute) | Same access as the repo itself, nothing to manage by hand |
| Who edits values | Only users the provider reports as **repo admin**, checked at save time | As decided in the spec |
| GitHub access | OAuth App with scopes `repo` + `read:user` | GitHub has no read-only scope for private repos; phase 5 needs write anyway. The token is used only on the server |
| Bitbucket access | OAuth consumer with Account read + Repositories read now; write and PRs added in phase 5 | Least access for this phase |
| CLI and local repos | The command line keeps working (`local` provider) for tests on the test copy | Nothing from phase 2 breaks |
| UI language | English | Developers' tools and code are in English; Arabic can be added later |

## Tests and proof it works

| Check | How |
|---|---|
| Login, linking, sessions | Tests with a fake provider: new user, second provider links to the same user, an account already linked elsewhere is refused, expired/forged `state` is refused, logout ends the session |
| Tokens | Database holds only ciphertext; Bitbucket refresh works; a revoked token logs the user out of that provider cleanly |
| Access | A user without repo access cannot open the project or its values page; a non-admin cannot save values (server check, not just a hidden button) |
| Phase 1 and 2 | All 96 tests keep passing |
| **Real run** | You log in with your real GitHub, connect your real Bitbucket, see both repo lists merged, add Mobil Care, see its live branches, and try the values page (if you are not a repo admin there, the refusal is the test) |

## What I need from you (about 10 minutes, at the real run)

Two "OAuth apps" so the site can ask GitHub and Bitbucket who you are. I'll give exact click-by-click steps
then. You create them in **your own** accounts and type their secret into a file yourself; I never see it.

1. **GitHub:** Settings → Developer settings → OAuth Apps → New, callback `http://localhost:3000/auth/github/callback`.
2. **Bitbucket:** your personal workspace → Settings → OAuth consumers → Add, callback `http://localhost:3000/auth/bitbucket/callback`.

Nothing to do before I start building.

## Risks to know

- GitHub's `repo` scope is broad (read and write on every repo you can access). Only the server holds it,
  encrypted, and phase 3 only reads. A GitHub App would allow narrower access but needs each organisation
  to install it; it can replace the OAuth App later behind the same interface.
- If your company's Bitbucket workspace blocks outside OAuth apps, the Bitbucket login will be refused;
  then the workspace admin must allow it once.

## Status (2026-12-20, handoff)

**Built, not committed, on branch `v2/phase-3`.** `npm run check` passed with 118 tests before the GitHub App switch.

### Change after the plan: GitHub login is a **GitHub App**, not an OAuth App
- The user chose it: narrower permissions (read-only is possible), tokens expire in 8 hours and refresh, PRs later appear as `ui-machine[bot]`.
- `packages/providers/src/github.ts`: no scopes; repos come from `/user/installations` → `/user/installations/{id}/repositories`; refresh tokens; `installUrl` from `GITHUB_APP_SLUG`.
- The website shows "Install it on your account or organisation" when GitHub is connected but no repo is visible (`projects/add`), and an install link on `accounts`.
- New setting `GITHUB_APP_SLUG` in `compose.yaml` and `.env.example`.
- Bitbucket stays an OAuth consumer (Bitbucket Cloud has no equivalent).

### Left to do
1. Register the GitHub App in the user's Chrome (Claude fills the form; the user generates and saves the client secret):
   - Name `UI Machine (local)` (or similar if taken), Homepage `http://localhost:3000`, Callback `http://localhost:3000/auth/github/callback`.
   - "Expire user authorization tokens": on. "Request user authorization (OAuth) during installation": off. Webhook: **off**.
   - Repository permissions: **Contents: Read**, **Metadata: Read** (mandatory). Nothing else. "Any account" may install it only if the user wants; "Only on this account" is fine for local.
   - The user saves the client secret themself:
     `$s = Read-Host "GitHub client secret" -AsSecureString; [IO.File]::WriteAllText("$env:USERPROFILE\.uim\github-client-secret", [Net.NetworkCredential]::new('', $s).Password)`
   - Install the app on the account/organisation that holds a test repo.
2. Bitbucket OAuth consumer in the user's **personal** workspace: callback `http://localhost:3000/auth/bitbucket/callback`, Account: Read, Repositories: Read. Secret saved the same way into `bitbucket-client-secret`.
3. Put `GITHUB_CLIENT_ID`, `GITHUB_APP_SLUG`, `BITBUCKET_CLIENT_ID` into `v2/.env`, then `docker compose up -d --build web`.
4. Real run: login with GitHub, connect Bitbucket, see the merged repo list, add Mobil Care, see live branches, try the values page (admin and non-admin wording).
5. Review, write the results here, commit locally only when the user asks. Never push.

## Real run (2026-12-20): passed

Checks before the run: root `tsc`, `@uim/web` typecheck and `eslint` clean; `vitest` **119/119** (a first run
had 3 timeouts only because the PC had 0.7 GB free RAM; the rerun passed).

### What was registered
| Provider | What | Where | Permissions |
|---|---|---|---|
| GitHub | GitHub App `UI Machine (local)`, slug `ui-machine-local` | owned by the user's personal account; **installed on the personal account only** (installing on the `trianglz` org would send a request to its admins, the user chose not to) | Contents: Read, Metadata: Read. Webhook off, expiring user tokens on, "Any account" may install |
| Bitbucket | OAuth client `UI Machine (local)` | new Atlassian org + workspace **`hager-uim`** (the user had no personal workspace and is not admin of `trianglz`) | Account Read, Workspace membership Read, Repositories **Write**, Pull requests **Write** (write added now so users are not asked to approve again in phase 5) |

Secrets, saved by the user with `Read-Host -AsSecureString`, never seen by Claude: `~\.uim\github-client-secret`,
`~\.uim\bitbucket-client-secret`, and the GitHub App private key `~\.uim\github-app-private-key.pem` (GitHub
requires a key before install; phase 5 needs it for `ui-machine[bot]`). Public ids are in `v2/.env`.

Test repo: `hager-uim/uim-test` (private, `main` with a README). Plan: turn it into a small Android project with
Mobil Care's theme structure (colours, fonts, dimens taken from the Figma file, not copied code) for safe end-to-end tests.

### Results
| Check | Result |
|---|---|
| Login with Bitbucket | ✅ consent screen once, then logged in |
| Connect GitHub from `/accounts` | ✅ same user, both accounts linked |
| Merged repo list | ✅ 38 repos, tagged GitHub / Bitbucket |
| **Mobil Care visible** | ✅ `trianglz/mobil_care` listed and added, **with no `trianglz` admin involved** |
| Live branches | ✅ Bitbucket (mobil_care, aq-metro-android) and GitHub (`HagerIbrahiim/ui-machine`) |
| Values page, admin | ✅ mobil_care shows the add/replace form (Bitbucket reports the user as repo admin) |
| Values page, non-admin | ✅ aq-metro-android: "Only repo admins can add or change build values. Ask an admin of …" |
| Tokens at rest | ✅ `accounts` holds only `key_id`/`iv`/`ciphertext`/`tag`, with expiry |

### Learned
- **A Bitbucket OAuth client owned by another workspace still sees the user's repos in `trianglz`.** Forum
  answers said otherwise; the real run proved it works. So the team needs no Bitbucket admin for login.
- Bitbucket no longer creates personal workspaces; a new one is made at `admin.atlassian.com` (new organisation).
- GitHub moved client secrets and keys to a **Credentials** tab of the app settings.
- To see `trianglz` repos on **GitHub**, an org owner must approve the app once (a request, not per user or per repo).
