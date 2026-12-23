# Each person connects their own Figma

Approved 2026-12-23. Works like [personal Claude](design-personal-claude.md).

## What people see

1. Accounts > **Connect** next to Figma. A window opens with the Figma app.
2. They press **Log in with browser** and sign in on Figma's own page. The window closes by itself.
3. Each screen they build opens **their link's file** with **their account**. It adds 1-2 minutes per screen.

Without a connected Figma no screen can start. It never falls back to someone else's.

## How

| Part | What it does |
|---|---|
| `FigmaBoxes` (`packages/docker-boxes`) | Starts a Figma box to sign in, or to take one design out, then removes it |
| Volume `uim-figma-p-<random id>` | One person's login. Deleted on Disconnect |
| `figma_accounts`, `figma_logins` | Who is connected, and sign-ins in progress. Never the login itself |
| `FigmaLogins`, `figmaFor` (`apps/worker`) | Runs the sign-ins; gives a job its requester's Figma |

One box reads designs at a time (`UIM_FIGMA_AT_ONCE`), because one needs about 2.5 GB. At most 2 people sign in at once.

## Security

- The sign-in screen has a random port, open to this PC only, and a one-time password. The box is gone after 10 minutes.
- The password is after the `#` in the address, so it is in no request and no log.
- The box's own browser is wiped after the sign-in: only the Figma app stays signed in, not a Google account.
- Each box has its own network: it reaches the internet, but not the database or other boxes. It has no Linux
  privileges, and a box that reads a design has no screen.

## Limits

- The account must be able to **edit** the file: Figma runs plugins only then. A copy in Drafts is enough.
- The login is kept on the machine that runs the site, so its admin must be trusted.
- The screen opens on the PC that runs the site only. A shared server needs a protected way to reach it, or the other way:

## The other way, not chosen

A Figma plugin that sends the design to the site. Safer on a shared server (no login is kept), but each person
installs it by hand and starts from Figma. The official Figma API was ruled out: a free seat gets about 20 reads a month.
