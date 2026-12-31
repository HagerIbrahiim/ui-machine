# Each person connects their own Figma

Decided 2026-12-31: **signing in to a Figma that runs on the machine** is the main way again, because not everyone can
install Figma's desktop app. The plugin (the main way from 24 to 31 December) stays as the other way.

## What people see

| | Sign in (main) | Plugin |
|---|---|---|
| For | Everyone on the PC that runs the machine | People who open the website from another PC, or already use it |
| Needs | Nothing to install | Figma's desktop app |
| Once | The setup script opens Figma and they sign in. Later: Accounts > **Connect** | Accounts > **use the plugin**, five steps with pictures |
| For each screen | Paste the links, press **Build** | The same, with the plugin open in the design's file |

With both, the sign-in is used. The website never uses someone else's Figma.

## How: signing in

| Part | What it does |
|---|---|
| `images/figma` | Figma's app for Linux on a screen of its own, with Design Twin's plugin, opened with no clicks |
| `FigmaBoxes` (`packages/docker-boxes`) | Starts a Figma box to sign in, or to read one design, then removes it |
| Volume `uim-figma-p-<random id>` | One person's login. Deleted on Disconnect |
| `figma_accounts`, `figma_logins` | Who is connected, and sign-ins in progress. Never the login itself |
| `FigmaLogins`, `figmaFor` (`apps/worker`) | Runs the sign-ins; gives a job its requester's Figma |
| `figma-setup.ts` (`apps/worker`) | The setup script's sign-in, before anyone has a website account |

**The setup script's sign-in** belongs to nobody yet. The script gets a one-time key and opens the website with it. The
account that logs in there gets the login. If nobody takes it in 24 hours, it is deleted.

One box reads designs at a time (`UIM_FIGMA_AT_ONCE`), because one needs about 2.5 GB. At most 2 people sign in at once.

## How: the plugin

| Part | What it does |
|---|---|
| `packages/figma-plugin` | Design Twin's export code (MIT) and our small part: Connect, then read what the website asks for |
| `/api/plugin/*` (`apps/web`) | The plugin's only door. It knows the plugin's key, never the login cookie |
| `design_reads` | One frame of a job: waiting, reading or done, and what was read |
| `jobs.read_ids` | The frames of a job. The queue skips it until all are read. Run again uses them: Figma is not opened again. Empty with a sign-in |
| `plugin_files` | In which files a person's plugin is open now, so the page can say "open it" or "wrong file" |

The plugin asks `/api/plugin/next` in a loop, and each answer waits up to 20 seconds for a link. Nothing has to reach the
person's PC from outside, so it works on a shared server too. A link is read only while its job waits in the queue.

## Security

**Signing in**
- The login is kept on the machine, so its admin must be trusted. On a person's own PC that is themselves.
- The sign-in screen has a random port, open to this PC only, and a one-time password. The box is gone after 10 minutes.
- The password is after the `#` in the address, so it is in no request and no log.
- The box's own browser is wiped after the sign-in: only the Figma app stays signed in, not a Google account.
- Each box has its own network: it reaches the internet, but not the database or other boxes. It has no Linux
  privileges, and a box that reads a design has no screen.
- Only the hash of the setup script's key is in the database, and the key works once.

**The plugin**
- No Figma password or login is on the machine. The plugin has a key of its own: only its hash is in the database, and
  Disconnect deletes it.
- Connecting needs a logged-in person to press Allow, and shows the same number in Figma and on the page. It ends after 10
  minutes.
- Figma lets the plugin reach only this website. What it sends is checked before it is kept (`sent-design.ts`).
- A plugin reads only for the person it is connected to, and only the frames of their own jobs.

## Limits

- Both: the account must be able to **edit** the file. Figma runs plugins only then. A copy in Drafts is enough.
- Signing in: the screen opens only on the PC that runs the machine. It adds 1-2 minutes to each screen. The box clicks at
  fixed places in Figma's window, so a new look of Figma can break it.
- The plugin: Figma's desktop app, open until the screen's page says the job started. A new website address or a new plugin
  version means downloading it again.

## Ruled out

- **Official Figma API or token:** free, but a free account gets at most about 20 reads a month.
- **Copy and paste of the frame itself:** the pictures are not in what Figma copies, and its format is not documented.
