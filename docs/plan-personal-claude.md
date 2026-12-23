# Plan: each person connects their own Claude

Spec: [design-personal-claude.md](design-personal-claude.md). Built in one session, test first, on `v2/phase-3`.

Checked on real Claude Code 2.1.353 before writing code: `claude auth login` works through a plain pipe (no terminal), a wrong code ends it with exit code 1 and a clear message, `.credentials.json` alone is a full login, and `--strict-mcp-config` with `ENABLE_CLAUDEAI_MCP_SERVERS=false` keeps personal connectors out.

## Decisions the spec left open

- **A new volume for every Connect**, named with a random id. It replaces the old one only when the login worked, so a failed or repeated Connect never breaks a working login, and a rebuilt database can never hand someone an older person's volume.
- **The pasted code is never in a table.** It goes from the website to the worker encrypted, in a database notification.
- **Only `.credentials.json` survives between jobs.** Everything else in the volume is deleted when a job starts, so one job's settings or chats never reach the next.
- **One running job per person** is a unique index, not only a check, so two slots cannot race.

## Tasks

| # | What | Where | Proved by |
|---|---|---|---|
| 1 | Tables, connect/disconnect state, per-person pause, one job per person | `store`: `003_claude.sql`, `claude.ts`, `jobs.ts` | store tests |
| 2 | Hide `sk-ant-…` everywhere; stop before a push that contains one; stop when Claude refuses the login | `core`: `mask.ts`, `runner.ts`; `docker-boxes`: `agent-stream.ts` | core and stream tests |
| 3 | The login box, and the agent box with the person's volume | `docker-boxes`: `claude-login.ts`, `index.ts` | fake-stream tests, then the real thing |
| 4 | The worker runs logins, uses the requester's login, pauses only them, clears unused volumes | `worker`: `claude.ts`, `main.ts`, `worker.ts` | worker tests |
| 5 | Accounts row, New screen card, refused Run again | `web` | on the real site |
| 6 | Proxy host, setup scripts, guides, spec | `images/egress`, `setup.*`, docs | setup scripts parsed, guides read |

## Most likely to bite

- The worker restarts in the middle of a Connect: the page must say "try again", not wait forever.
- The person presses Connect twice, or in two tabs: the last one wins.
- The code is pasted with spaces or a line break around it.
- The login is used up or removed while jobs wait: each stops with a clear message.
- Two worker slots take two jobs of the same person at the same moment.
