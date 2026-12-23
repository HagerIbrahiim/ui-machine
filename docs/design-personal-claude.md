# Design: each person connects their own Claude subscription

Status: approved and built (2026-12-23), not yet open to the team. Replaces the "one Claude account for the machine" decision of 2026-12-20.

## Goal

- Every website user connects their own Claude once. Their screens use **their own subscription's usage** (decided by the user, 2026-12-23: no API keys, no pay per use).
- One person's usage limit never stops anyone else.

**Not in this change:** API keys, a shared company account, Figma or Slack connections.

**Must never happen:** a job quietly runs on someone else's Claude, or a login shows up on a page, in a log or in a pull request.

## Approaches

| Approach | Good | Bad |
|---|---|---|
| **Sign in inside Claude Code on the server (picked)** | Uses the person's subscription; Claude Code itself does the login and keeps it | Needs a private space per person; two points to confirm with Anthropic (below) |
| Paste a `claude setup-token` token that our site saves | Least work | Anthropic's rules say developers may not collect or store Claude.ai credentials |
| Personal API key | Clearly allowed | Paid per use. Rejected by the user |

## What people see

A Claude row on the **Accounts page**, under GitHub and Bitbucket:

```
Claude    Not connected                                   [Connect]

   after Connect:
          1. Open Claude and press Accept   (Anthropic's own page, new tab)
          2. Paste the code it shows  [ ............ ]    [Finish]

Claude    Connected                                       [Disconnect]
```

**New screen page:** without a login, a "Connect Claude first" card with a link to Accounts, instead of the form. "Run again" is refused with the same message.

## How it works

1. **Private space.** Each person gets their own Docker volume. Claude Code keeps its login there (`CLAUDE_CONFIG_DIR`). Nobody else's jobs can open it.
2. **Connect.** The worker starts a small box with the unmodified Claude Code and that person's volume, and runs `claude auth login`. The page shows the link it prints, and passes the pasted code to its prompt. The code goes to the worker encrypted and is never stored in a table. The website itself never gets Docker access.
3. **Check.** `claude auth status` confirms the login. The database keeps only: connected or not, since when, and paused until when. It never holds the login.
4. **Run.** A job's agent box gets the volume of the person who asked for it, and only that one.
5. **One at a time.** Each person has one running job at first, so two jobs never renew the same login at once. Different people still run in parallel.
6. **No login.** The job stops with "connect Claude on the Accounts page, then run again". There is no fallback to another account.
7. **Disconnect.** `claude auth logout`, then the volume is deleted. It is refused while that person has a running job.

## When Claude refuses

| Case | What happens |
|---|---|
| Usage limit reached | Only **this person's** jobs wait until their reset. Replaces the pause of the whole machine |
| Login expired or removed | Job stops: "connect Claude again on the Accounts page" |

## Safety

- Claude can read the login inside its own box, because it needs it to work. That box reaches only Anthropic.
- Anything shaped like a Claude login (`sk-ant-…`) is hidden in logs, including the raw log (`claude.jsonl`), which is written unmasked today.
- New check before pushing: if such a value is in any changed file, the job stops and nothing is pushed.

## The old shared token

Website jobs stop using it. Only the command line still does, for local tests, and the setup scripts make it optional. A person running the machine alone on their own PC presses Connect once, with the same subscription as today.

## To confirm with Anthropic before opening it to the team

The rules (https://code.claude.com/docs/en/legal-and-compliance) allow a person to sign in to the unmodified Claude Code with their own subscription, including on a platform that hosts it, under the Commercial Terms. They do not settle:

1. May our page pass the login code to Claude Code, or must people type it into Claude Code's own screen?
2. May jobs that a person starts from our website run on that person's subscription?

If the answer to 1 is no, the page shows Claude Code's own terminal instead. If the answer to 2 is no, this design cannot be used.

## What the trial showed (2026-12-23)

- One person signed in inside a box. The box was deleted, a new one got the same volume, and Claude did a small task there. A second box without the volume answered "Not logged in".
- **The sign-in lasts about 30 days** (`loginExpiresAt`). The Accounts page shows the date, and warns in the last 5 days.
- The sign-in needs `platform.claude.com`, which the proxy blocks today. Add it to `allow.txt`.
- With a personal login, Claude Code also tries to load that person's own claude.ai connectors (`mcp-proxy.anthropic.com`). The proxy blocked it. Jobs must also turn connectors off, so a job never touches someone's private tools.
- Not tried yet: building a whole screen this way, and a job running while the login renews itself.

## Order of work

1. **Trial (sign-in part done):** still to do, build one whole screen with a personal login.
2. The Accounts page, New screen check, and worker changes.
3. Two people at the same time, each on their own usage.

## Done when

- Tests cover: connect, wrong code, disconnect, no fallback, one person paused while another runs, one running job per person, login hidden in logs, login in a changed file blocks the push.
- Two people each build a screen on the real machine, each on their own subscription.
- `spec.md`, the setup guides and `README.md` describe the new way.
