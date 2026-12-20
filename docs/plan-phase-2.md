# Phase 2 plan: queue, parallel workers, encrypted secrets, stored logs

> Status: **done 2026-12-20** (results at the end). Spec: `docs/spec.md`. Phase 1: done (`docs/plan-phase-1.md`).

## Goal

Many jobs, safely, with nothing lost on restart. Phase 1 ran one job from a command line, with secrets read from a
file. Phase 2 adds what the website (phase 3) will sit on: a **database**, a **queue**, **several workers in
parallel**, **encrypted per-project secrets**, and **masked logs stored** for every job.

Still no website. Everything is used from the command line, so each piece can be checked on its own.

## What gets built

| Piece | What it does |
|---|---|
| `packages/db` | PostgreSQL tables and migrations: projects, secrets, secret history, jobs, job logs |
| `packages/secrets` | The **secrets box**: AES-256-GCM, write-only, key from an env var kept apart from the database |
| `packages/queue` | pg-boss queue (inside the same PostgreSQL): enqueue, take, cancel, retry, pause |
| `apps/worker` | Long-running worker with **N slots** (setting, start with 2). Each slot has its own Gradle cache |
| `apps/cli` | New commands, listed below |
| `compose.yaml` | Adds `postgres` and `worker`. Settings stay in env vars |

### Command line

```
ui-machine secrets set <repo> AUTH_TOKEN          # value read from the keyboard, never from the command
ui-machine secrets set <repo> MOBILAWY_USERNAME --not-secret
ui-machine secrets list <repo>                    # names, kind, who/when; never values
ui-machine enqueue ...                            # same options as phase 1's `run`; prints the job id
ui-machine status [<job>]                          # queue place, step, result
ui-machine logs <job> --follow                     # live, masked
ui-machine cancel <job>
```

## Decisions (best practice, ask for a veto only)

| Topic | Decision | Why |
|---|---|---|
| Secret kinds | Each value is **secret** (masked everywhere) or **not secret** (e.g. a username: used, never masked) | Fixes phase 1's over-masking (`MOBILAWY_USERNAME` hid folder names) |
| Encryption | AES-256-GCM per value, random IV, key id stored so the key can be rotated | Standard authenticated encryption; rotation without downtime |
| Key | `UIM_SECRETS_KEY` env var, never in the database or the repo | A stolen database alone is useless |
| Who sees values | Only the worker decrypts, only for the build box of that project's job | Same rule as phase 1, now enforced by the store |
| Logs | Masked **before** they are stored; stored per line with step and time | Refresh loses nothing; phase 3's live page reads them |
| Parallel jobs | N slots per worker; one job at a time per **target branch** | Two jobs pushing to the same branch would collide |
| Gradle cache | Shared read-only cache + one writable cache per slot (`uim-gradle-w1`, `w2`…) | Gradle cannot share a writable cache across builds |
| Claude usage limit | Job goes back to the queue (not failed); **all slots pause** until the reset time | All jobs share one subscription |
| Low disk | A slot takes no new job when free disk is under a setting (default 20 GB); shown in `status` | Drive C dropped to 4 GB in the POC |
| Restart | A job running when the worker stops is put back in the queue, clean, from the start | Half-done jobs are never pushed |
| Time limit | 90 minutes per job, then it stops with a clear reason | A stuck job must not hold a slot |
| Retention | Job folders deleted after the job; logs and results kept 90 days | Disk stays small; enough to debug |

## Tests and proof it works

| Check | How |
|---|---|
| Encryption | Unit tests: round trip, wrong key fails, tampered value fails, IV never reused |
| Write-only | Test: no command or query returns a value; the database holds only ciphertext |
| Masking | Secret kind masked in stored logs; not-secret kind left as is |
| Queue rules | Tests on a real PostgreSQL (started by the tests in Docker): order, per-branch lock, cancel, pause on usage limit, requeue on restart |
| Core still clean | Phase 1's 60 tests keep passing unchanged |
| **Real run** | **Two jobs in parallel** on the test copy (`repo.git`), with secrets from the encrypted store, logs followed live, one cancelled mid-way |

## Out of phase 2 (later phases)

Website and login (phase 3), GitHub/Bitbucket and real PRs (phases 3 and 5), frame picker with pictures (phase 4),
packaging for a server (phase 6), personal Figma and Slack (phase 7).

## What I need from you

Nothing to start. At the real run: Docker on, and the same OK as phase 1 to use the test copy.

## Result of the real run (2026-12-20)

On the local TEST copy (`repo.git`), with the 3 values moved from phase 1's file into the encrypted store
(`MOBILAWY_USERNAME` marked not secret). Same 3-state card as phase 1.

| Check | Result |
|---|---|
| Values stored | Only ciphertext in the database; `secrets list` shows names and kinds only |
| Over-masking (phase 1 carry-over) | Fixed: `mobilawy_wallet` shows in logs (10 lines); no secret appeared at all |
| Two jobs at once | Yes, slot 1 and slot 2 |
| Cancel during a live first build | `cancelled by hager`; 0 containers and 0 networks left; nothing pushed |
| Worker restart during a job | The job went back to the queue with a clear reason and ran again (try 2) |
| Job 1 | Done: branch `ui-machine/loyalty-main-card-zla6vm`, 5 files, 0 high differences, ~$0.85 at API prices |
| Cleanup | The job's repo copy deleted after the job; report, pictures and Claude's log kept |

### Found and fixed by the run

- **Parallel jobs reached the wrong build box.** The worker joins every job's network, where each build box
  is called `build`, so job 2's call reached job 1's box. The box refused it (wrong token), so no job could
  use another's box, but job 2 failed. The worker now calls each box by its unique container name.
- **Free-disk limit.** Drive C had 0.3 GB free; the worker correctly took no job. Old Docker leftovers and two
  old emulators were deleted (with the user's OK). Docker's disk file grows once while warming up and then
  reuses its space, so this PC uses `UIM_MIN_FREE_GB=8`; a server keeps 20.

### Open (for later phases)

- **Less exact than the POC.** Phase 1's run of the same card had 6 medium differences per state; this one
  has 13 (still 0 high), some of 10-20 px. Main cause: the card is drawn without the app's real theme (the
  POC's hand-written harness used it). Recorded as an open point in `docs/NEXT-VERSION-PROMPT.md` section 4b,
  to fix before hand-off (user's decision).
- Slot 2's first build was cold (new empty Gradle cache). Each new slot pays this once.
- The PC slept during the run; the job survived because heartbeats resumed before the 2-minute limit.
