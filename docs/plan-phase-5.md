# Phase 5 plan (step 3 of section 0): real pull requests + progress page

> Status: **plan, waiting for the user's OK (2026-12-21).** Spec: `docs/spec.md` sections 2, 4, 5, 8. Step 2
> (New screen page) is done: commits `c8ad66c`, `02e2a67`.

## Goal

A job queued from the website runs on the real repo: the worker clones with the requester's own token, pushes a
new branch `ui-machine/<screen>-<id>` and opens the pull request on Bitbucket or GitHub. The user follows it
on a progress page with steps and live logs, and can cancel or run it again.

**Accuracy chat files stay untouched** (`adapter-compose/**`, `core/src/{report,runner,types}.ts`). The runner
already calls `GitProvider.remoteUrl / openPullRequest / fileUrl`; this phase only adds real ones.

## What gets built

| Piece | What it does |
|---|---|
| `packages/providers`: `GitHubGit`, `BitbucketGit` | The `GitProvider` the runner needs: clone URL with the token, open the PR, link to a picture |
| `apps/worker` | Per job: find the requester and the project's provider, get a fresh token (Bitbucket refreshes itself), mask it in the logs, pick the right `GitProvider`. `local` jobs (CLI, test copy) unchanged |
| `packages/core/src/git.ts` | **Security fix**: the token never stays in the repo folder (see below) |
| `apps/web` `/screens/<id>` | Progress page: steps on top, live logs below (server-sent events), place in queue, PR button, **Cancel**, **Run again** |
| `apps/web` New screen | Submitting needs **write** access to the repo (pushing a branch needs it), asked fresh |
| `compose.yaml` | The worker gets the GitHub/Bitbucket client ids and secrets (needed to refresh tokens) |

## Decisions (best practice, ask for a veto only)

| Topic | Decision | Why |
|---|---|---|
| **Token in the repo folder** | Today a clone URL with a token would be written into `repo/.git/config`, and the agent box (Claude) and the build box mount that folder. After cloning, `origin` is set back to the URL **without** the token; push and fetch get the token only for that one git command, inside the worker | Spec: the token lives only in the worker, never in a job box |
| Who may submit | Repo **write** access, not just read | A read-only user's token cannot push the branch; better to say so at submit than fail after 20 minutes |
| Whose token | The requester's own, fetched fresh when the job starts | Spec; a Bitbucket token lasts 2 hours, so it is never taken at submit time |
| Live logs | Server-sent events from `/screens/<id>/events`, fed by the existing PostgreSQL `LISTEN` on new log lines; a reconnect resumes from the last line seen | One-way stream, works through the tunnel later, no polling |
| Who sees / cancels | Anyone who can read the repo sees the page; the requester or a repo admin can cancel | Same access as the repo |
| Run again | Queues a copy of the request with a new id | Simple, keeps the old job's logs |
| Report pictures | Pushed to the side branch `ui-machine/reports`, linked from the PR (already in the runner) | Images stay out of the PR's code |

## What you need to do once (I will guide you, step by step)

1. **Bitbucket** consumer (workspace `hager-uim`): add **Repositories: Write** and **Pull requests: Write**,
   then connect Bitbucket again on the Accounts page (old tokens keep the old permissions).
2. **GitHub** App `UI Machine (local)`: **Contents: Read and write**, **Pull requests: Read and write**, then
   accept the new permissions on your account.

## Tests and proof it works

| Check | How |
|---|---|
| Git providers | Unit tests with a fake `fetch`: right clone URL, right PR request body for each provider, errors shown clearly |
| Token never on disk | Test: after a clone, `.git/config` holds no token; push still works (local bare repo) |
| Access | Tests: a read-only user cannot submit; a stranger cannot open the page, its events or cancel |
| Progress page | In Chrome: steps and logs appear live, cancel works on a queued job |
| **Real run** | One job on Mobil Care, base `ui/compose-upgrade`: PR into that branch. **I ask you before this first real push/PR**, and before any Docker rebuild |
