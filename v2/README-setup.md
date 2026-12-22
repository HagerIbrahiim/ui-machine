# UI Machine: set it up on your own PC

UI Machine turns a Figma frame into a Jetpack Compose screen, checks it against the design, and opens a
pull request on Bitbucket. It all runs on **your PC**, inside Docker, with **your own** accounts:

| Account | Used for |
|---|---|
| **Claude** (your subscription) | Writing the screen's code |
| **Bitbucket** (your login) | Reading your repo, pushing a branch, opening the pull request |
| **Figma** (your login) | Exporting the frames |

```
Your PC
+-----------------------------------------------------------+
| Docker Desktop                                            |
|   web     the website           http://localhost:3000     |
|   figma   Figma, signed in once http://localhost:6080     |
|   worker  runs the jobs (clone, build, Claude, PR)        |
|   db      the database                                    |
+-----------------------------------------------------------+
```

Nothing here is shared with anyone else, and only your PC can open these pages.

There are **4 steps**. Plan about **1 hour** the first time; most of it is waiting for the first build.

---

## Before you start

| You need | Details |
|---|---|
| **Windows 10 or 11** | 16 GB of memory at least (32 is better), and about 40 GB free on drive C: |
| **Git** | To download the code |
| **Claude Code**, signed in | You already have it if `claude --version` works in PowerShell. If not: <https://code.claude.com/docs> |
| **Write access** to your repo on Bitbucket | The machine pushes a branch and opens a pull request as you |
| **Edit access** to the Figma design file | Figma only runs plugins in files you can edit. Keep the file's link ready |

**No edit access in Figma?** Ask the file's owner for it, or open the file's menu, choose **Duplicate**, and use the
copy's link. A copy does not follow later design changes.

---

## Step 1: Install Docker Desktop

Download it from <https://www.docker.com/products/docker-desktop/>, install it with the default options, and restart
the PC if it asks. That's all: the setup script opens it and gives it enough memory.

---

## Step 2: Run the setup script

In PowerShell (use the repo link you were given):

```powershell
git clone <repo link> C:\ui-machine
```

```powershell
cd C:\ui-machine\v2
```

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

It asks for three things, one after the other:

**1. Bitbucket.** Type a workspace name and it opens the right page. You must be an **admin** of that workspace. If you
are not an admin of the company's, use your own personal one: the app still sees every repo **your account** can see.
Press **Create OAuth client** and fill in:

| Field | Value |
|---|---|
| Name | `UI Machine (local)` |
| Callback URL | `http://localhost:3000/auth/bitbucket/callback` |
| Private client / "This is a private consumer" | **ticked** |
| Scopes | **Account: Read**, **Pull requests: Write** (this ticks Repositories Read and Write by itself) |

Save, then paste the **Client ID** and **Secret** into the script.

**2. Claude.** It runs `claude setup-token`. Sign in in the browser, copy the token it prints (starts with `sk-ant-`),
and paste it.

**3. Figma.** Paste the design file's link.

Then it builds and starts everything. **The first build takes 20 to 40 minutes.** Leave the window open.

Pasted secrets stay hidden. They are kept in `C:\Users\<you>\.uim`, readable only by your Windows user, never in the
code folder. If anything stops the script, fix it and run it again: it keeps your answers.

---

## Step 3: Sign in to Figma (once)

The script opens a page that shows Figma running inside Docker. Sign in there as usual, then leave it. The script waits
until Figma is ready, then opens the website. The login is kept when the PC restarts.

---

## Step 4: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. **Add project:** pick your repo.
   - If your project's build needs private values (for example, a token for a private Maven repo), add
     them under the project's **Build values**. They are stored encrypted, and Claude never sees them.
3. **New screen:**

   | Field | What to put |
   |---|---|
   | Base branch | The branch to start from. The pull request goes back into it |
   | Frame link | In Figma (in the **same file** you gave the script): right-click the frame > **Copy link to selection** |
   | State name | For example `Default`. Add more frames with **+ Add a state** for other states |
   | Screen name | For example `Reward Screen` |
   | Module | The Gradle module, for example `common`. A nested module is written `common:ui` |
   | Notes | Anything the design doesn't show, for example which package to use |

4. Press **Build**. The page shows each step and the live logs:

   ```
   clone > Figma export > first build > Claude writes the UI (up to 8 tries) > final check > branch + pull request
   ```

   The **first build** checks that your base branch builds before Claude starts. It takes several minutes.

5. At the end you get the **Result** card (Figma next to the built screen) and the **pull request** link.
   - **Nothing is pushed** if the job fails or you press **Cancel**.

---

## Every day

| To | Do |
|---|---|
| Start | Open Docker Desktop. Everything starts by itself |
| Stop | `docker compose stop` in the `v2` folder (or just quit Docker Desktop) |
| Start again by hand | `docker compose up -d` in the `v2` folder |
| Update to a new version of the code | In the `v2` folder: `git pull`, then `docker compose --profile images build`, then `docker compose up -d`. Your settings (`v2\.env`) stay |

## Change the Figma file

Run `setup.ps1` again. Press Enter to keep every answer, except the **Figma file link**: paste the new one.
Figma restarts by itself.

---

## When something fails

| You see | What it means | Fix |
|---|---|---|
| `Docker did not start` (setup) | Docker Desktop has a problem or a question for you | Open it, wait for **Engine running**, run the script again |
| `LOGIN NEEDED` in `docker compose logs figma` | Figma is not signed in | Open <http://localhost:6080/vnc.html> and sign in |
| `FAILED: plugin did not connect` | The plugin could not open | Usually the file is not editable by you: see "Before you start". Then `docker compose restart figma` |
| `this link is from another Figma file than the one the machine has open` | The frame link is from a different file than the one you gave the script | Copy the frame link from the file the machine has open, or change the file (above) |
| A Bitbucket error, or `401` | Your Bitbucket login expired, or the app's scopes changed | Website > **Accounts** > Disconnect Bitbucket, then Connect again |
| `You can read ... but not push to it` | Your Bitbucket account has read-only access to that repo | Ask a repo admin for write access |
| `low disk (... GB free, needs ... GB): no new jobs` in the worker logs | Less free space than `UIM_MIN_FREE_GB` (15 GB) | Free space on C:, or run `docker system prune` (deletes unused images, not your data) |
| The **first build** fails | Your base branch doesn't build in the box | Open the logs on the job page. Often a private value is missing: add it under **Build values** |
| A build is killed or very slow | Docker has too little memory | Raise `memory=` in `C:\Users\<you>\.wslconfig`, quit Docker Desktop, run `wsl --shutdown`, open it again |

To see what the machine is doing:

```powershell
docker compose logs worker --tail 50
```

If you are stuck, send the job's logs (from the job page) to whoever gave you the code. **Never send** the
files in `C:\Users\<you>\.uim`.
