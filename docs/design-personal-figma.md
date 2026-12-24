# Each person connects their own Figma

Decided 2026-12-24. It replaced a first version in which people signed in to a Figma app running on the machine.

## What people see

1. Accounts > **Connect** next to Figma. A page shows five steps, each with a picture: download a small plugin, add it to
   Figma, press Connect in it, press Allow. Once only.
2. For each screen: paste the frames' links on the New screen page and press **Build**, with the plugin open in the design's
   file (Figma menu > Plugins > Development > UI Machine; Figma forgets the Ctrl+Alt+P shortcut when it closes). If it is not open, the screen's page says so, and goes on once it is.

The website never uses someone else's Figma. Without the plugin no link can be read.

## How

| Part | What it does |
|---|---|
| `packages/figma-plugin` | Design Twin's export code (MIT) and our small part: Connect, then read what the website asks for |
| `/api/plugin/*` (`apps/web`) | The plugin's only door. It knows the plugin's key, never the login cookie |
| `design_reads` | One frame of a job: waiting, reading or done, and what was read |
| `jobs.read_ids` | The frames of a job. The queue skips it until all are read. Run again uses them: Figma is not opened again |
| `plugin_files` | In which files a person's plugin is open now, so the page can say "open it" or "wrong file" |

The plugin asks `/api/plugin/next` in a loop, and each answer waits up to 20 seconds for a link. Nothing has to reach the
person's PC from outside, so it works on a shared server too. A link is read only while its job
waits in the queue.

## Security

- No Figma password or login is on the machine. The plugin has a key of its own: only its hash is in the database, and
  Disconnect deletes it.
- Connecting needs a logged-in person to press Allow, and shows the same number in Figma and on the page. It ends after 10
  minutes.
- Figma lets the plugin reach only this website. What it sends is checked before it is kept (`sent-design.ts`).
- A plugin reads only for the person it is connected to, and only the frames of their own jobs.

## Limits

- Figma's desktop app, and a file the person can **edit** (a copy in Drafts is enough): Figma runs plugins only then.
- The plugin must stay open until the screen's page says the job started. About a minute; up to 3 for the first frame of a big file.
- A new website address or a new plugin version means downloading the plugin again.

## Ruled out

- **Official Figma API or token:** free, but a free account gets at most about 20 reads a month.
- **A Figma app on the machine:** heavy (2.5 GB each), confusing to sign in to, and it kept people's logins.
- **Copy and paste of the frame itself:** the pictures are not in what Figma copies, and its format is not documented.
