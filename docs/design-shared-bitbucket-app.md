# One Bitbucket app for the whole team

Approved 2026-12-24. On the branch `setup/shared-bitbucket-app`; it goes to `main` only after the trial below.

## Why

Each teammate had to create an Atlassian organisation, a workspace and an OAuth client, because only admins of
`trianglz` can create one there. None of that is needed: the app only says **which tool** is asking. The repos come
from **the person who logs in**. An app in the workspace `hager-uim` already lists `trianglz` repos and opens pull
requests there.

## What changes

- `v2/bitbucket-client-id` holds the team app's Client ID. It is public: it shows in every login address.
- The setup asks for one thing, the app's **Secret**. It is sent to each person privately and never enters Git.
- A PC with its own app is asked once whether to change. A saved Secret is reused only with the app it came from.
- A new Secret restarts the website and the worker, which read it only when they start.

The login code, the database and the pull requests do not change.

## Other ways considered

| Way | Why not now |
|---|---|
| One website for everyone | Easiest for the team, but it needs a server. The same app works there later |
| A personal token per person | More steps, tokens to renew, new code. The fallback if the trial fails |

## Risks

- **The Secret leaks:** alone it opens no `trianglz` repo, but it lets someone pose as this tool and reach `hager-uim`.
  Keep that workspace empty. Make a new Secret in Bitbucket, send it round, and everyone runs the setup again.
- **The app or its workspace is deleted:** nobody can log in. Give a second person admin rights on `hager-uim`.

## Before it goes to `main`

A teammate who is **not** a member of `hager-uim` logs in on the owner's PC, in a private window, and sees their
`trianglz` repos under **Add project**. So far only the app's owner has logged in through it.

After that, the first teammate to follow the README on their own PC goes all the way to a pull request.
