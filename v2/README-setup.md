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

Plan about **1 hour** the first time. Most of it is waiting for the first build.

---

## What your PC needs

- **Windows 10 or 11**, 64-bit.
- **Memory: 16 GB minimum, 32 GB better.** Android builds are heavy.
- **Free disk: about 40 GB** on drive C: (Docker keeps its data there).

---

## Step 1: Install Docker Desktop

1. Download **Docker Desktop for Windows** from <https://www.docker.com/products/docker-desktop/> and install it.
   Keep the default "Use WSL 2" option ticked. Restart the PC when it asks.
2. Open Docker Desktop and wait until the bottom-left corner says **Engine running**.
3. **Give Docker enough memory.** Create the file `C:\Users\<you>\.wslconfig` (no extension) with:

   ```ini
   [wsl2]
   memory=12GB
   ```

   Use `memory=12GB` on a 16 GB PC and `memory=20GB` on a 32 GB PC. Then, in PowerShell:

   ```powershell
   wsl --shutdown
   ```

   Docker Desktop restarts by itself. Wait for **Engine running** again.

---

## Step 2: Install Claude Code

The machine uses **your** Claude subscription through a long-lived token. You only need Claude Code to make
that token.

1. Install Claude Code by following the official guide at <https://code.claude.com/docs>.
2. Check it works. In a new PowerShell window:

   ```powershell
   claude --version
   ```

You don't need to make the token yet: the setup script runs `claude setup-token` for you in step 5.

---

## Step 3: Make a Bitbucket app (once, about 3 minutes)

This tells Bitbucket that your UI Machine is allowed to ask you to log in.

1. In Bitbucket, open **your workspace > Settings > Apps and features > OAuth clients**.
2. Press **Create OAuth client** and fill in:

   | Field | Value |
   |---|---|
   | Name | `UI Machine (local)` |
   | Callback URL | `http://localhost:3000/auth/bitbucket/callback` |
   | Private client / "This is a private consumer" | **ticked** |
   | Scopes | **Account: Read**, **Pull requests: Write** (this ticks Repositories Read and Write by itself) |

3. Save. Keep the page open: the setup script asks for its **Client ID** and **Secret**.

You still log in as **yourself**. The app only sees the repos your Bitbucket account can see.

---

## Step 4: Check your Figma access

The machine runs the **Design Twin** plugin inside Figma, and Figma only runs plugins in files you can **edit**.

- **Best:** ask the design file's owner for **edit** access.
- **Otherwise:** in Figma, open the file's menu and choose **Duplicate**. Use the copy.
  - A copy does **not** follow later design changes. When the design changes, duplicate it again.
  - Then run `setup.ps1` again with the new link, and restart Figma (see "Change the Figma file" below).

Copy the file's link (from the browser's address bar). You paste it in step 5.

---

## Step 5: Run the setup script

1. Unzip or clone the code, for example to `C:\ui-machine`.
2. Open PowerShell in the `v2` folder and run:

   ```powershell
   cd C:\ui-machine\v2
   powershell -ExecutionPolicy Bypass -File .\setup.ps1
   ```

3. It asks, in this order:

   | Question | Answer |
   |---|---|
   | Bitbucket workspace name | Your workspace (it opens the OAuth clients page) |
   | Client ID / Secret | From step 3 (the secret is hidden while you paste) |
   | Claude | It runs `claude setup-token`. Sign in in the browser, copy the token it prints (starts with `sk-ant-`), paste it |
   | Figma file link | From step 4 |

4. Then it builds and starts everything. **The first build takes 20 to 40 minutes.** Leave the window open.

The script keeps your secrets in `C:\Users\<you>\.uim`, readable only by your Windows user. It never prints
them, and they are never in the code folder.

---

## Step 6: Sign in to Figma (once)

At the end, the script opens <http://localhost:6080/vnc.html>. That page shows Figma running inside Docker.

1. Press **Connect** if it asks.
2. Sign in to Figma as usual. If it opens a browser inside the page, sign in there.
3. Wait 1 to 2 minutes. The design file and the plugin open by themselves.
4. Check that it's ready:

   ```powershell
   docker compose logs figma --tail 5
   ```

   The last line should say **READY**.

The login is kept when Docker or the PC restarts. You don't sign in again.

---

## Step 7: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. **Add project:** pick your repo.
   - If your project's build needs private values (for example, a token for a private Maven repo), add
     them under the project's **Build values**. They are stored encrypted, and Claude never sees them.
3. **New screen:**

   | Field | What to put |
   |---|---|
   | Base branch | The branch to start from. The pull request goes back into it |
   | Frame link | In Figma (in the **same file** as step 4): right-click the frame > **Copy link to selection** |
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
| Update to a new version of the code | Replace the code, then `docker compose --profile images build` and `docker compose up -d` |

## Change the Figma file

1. Run `setup.ps1` again. Press Enter to keep every answer, except the **Figma file link**. Paste the new one.
2. Restart Figma:

   ```powershell
   docker compose up -d --force-recreate figma
   ```

---

## When something fails

| You see | What it means | Fix |
|---|---|---|
| `Docker is not running` (setup) | Docker Desktop is closed | Open it, wait for **Engine running**, run the script again |
| `LOGIN NEEDED` in `docker compose logs figma` | Figma is not signed in | Do step 6 |
| `FAILED: plugin did not connect` | The plugin could not open | Usually the file is not editable by you: see step 4. Then `docker compose restart figma` |
| `this link is from another Figma file than the one the machine has open` | The frame link is from a different file than step 4's | Copy the frame link from the file the machine has open, or change the file (above) |
| A Bitbucket error, or `401` | Your Bitbucket login expired, or the app's scopes changed | Website > **Accounts** > Disconnect Bitbucket, then Connect again |
| `You can read ... but not push to it` | Your Bitbucket account has read-only access to that repo | Ask a repo admin for write access |
| `low disk (... GB free, needs ... GB): no new jobs` in the worker logs | Less free space than `UIM_MIN_FREE_GB` (15 GB) | Free space on C:, or run `docker system prune` (deletes unused images, not your data) |
| The **first build** fails | Your base branch doesn't build in the box | Open the logs on the job page. Often a private value is missing: add it under **Build values** |
| A build is killed or very slow | Docker has too little memory | Raise `memory=` in `.wslconfig` (step 1), then `wsl --shutdown` |

To see what the machine is doing:

```powershell
docker compose logs worker --tail 50
```

If you are stuck, send the job's logs (from the job page) to whoever gave you the code. **Never send** the
files in `C:\Users\<you>\.uim`.
