# UI Machine: setup on Windows

On Linux? Use [README-setup-linux.md](README-setup-linux.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Windows 10 or 11, 16 GB of memory or more, 40 GB free on drive C:
- [Git](https://git-scm.com/downloads) and [Claude Code](https://code.claude.com/docs), signed in
- **Write** access to your project on Bitbucket
- **Edit** access to the Figma file (or your own copy: open the file's menu > **Duplicate**)

---

## Step 1: Install Docker

Download [Docker Desktop](https://www.docker.com/products/docker-desktop/), install it, and restart the PC if it asks.

## Step 2: Download the code

Open PowerShell and run:

```powershell
git clone https://github.com/HagerIbrahiim/ui-machine.git C:\ui-machine
```

## Step 3: Create a new Bitbucket workspace (not `trianglz`)

You are a member of the `trianglz` workspace, but only its admins can do step 4 there. So make a small workspace of your
own. It stays empty: your code stays in `trianglz`, and you will still see all your `trianglz` repos.

1. **Create an organization:** open <https://admin.atlassian.com/o/create>, log in with your Bitbucket account, type any
   name, and create it.
2. **Add Bitbucket to it:** on the page that opens, press **Atlassian apps** > **Add app** > **Bitbucket**
   (on some accounts: **Products** > **Add product** > **Bitbucket**). If it asks for a plan, choose **Free**.
3. **Name the workspace:** for example `yourname-uim`. Small letters, numbers and dashes only, and a name nobody else uses.
4. **Confirm.** [Your workspaces list](https://bitbucket.org/account/workspaces/) now shows two: `trianglz` and your new one.

## Step 4: Create a Bitbucket client in the new workspace

1. Open this link, with **your new name** instead of `yourname-uim`:

   ```
   https://bitbucket.org/yourname-uim/workspace/settings/oauth-clients
   ```

   `You do not have access to view this workspace`? You opened `trianglz` or typed the name wrong.

2. Press **Create OAuth client** and fill in its three tabs:

   **Details** tab: name it `UI Machine`. If you see **Private client**, tick it.

   **Authorization** tab: tick **Authorization code** only (it ticks Refresh token by itself). A **Callback URLs** box
   appears. Paste this in it:

   ```
   http://localhost:3000/auth/bitbucket/callback
   ```

   **Scopes** tab: tick **Account: Read** and **Pull requests: Write** (it ticks Repositories by itself).

3. Press **Save**. Bitbucket now **generates two values** for this client:

   | Value | What it is |
   |---|---|
   | **Client ID** | A code made of random letters and numbers. It is **not** your workspace name, and not `UI Machine` |
   | **Secret** | A longer code, like a password. Don't send it to anyone |

   Keep this page open. You copy both values into the setup in step 5.

## Step 5: Run the setup

```powershell
powershell -ExecutionPolicy Bypass -File C:\ui-machine\v2\setup.ps1
```

Run this same command any time you need the setup again. It works from any folder.

It asks for:

| It asks for | You give it |
|---|---|
| Bitbucket workspace name | Nothing: just press Enter (you already did step 4) |
| Client ID | Copy the **Client ID** that Bitbucket generated at the end of step 4 |
| Secret | Copy the **Secret** from the same page. Nothing shows while you paste: just press Enter |
| Claude token | Sign in in the browser, copy the token, paste it |
| Link of your project's whole Figma file | The link of your project's **whole design file**, not of one screen. Open the file in your browser and copy its address: `https://www.figma.com/design/<your file code>/<name>` (you can delete `?node-id=...` and what follows) |

The Claude token stays hidden too. Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

## Step 6: Sign in to Figma

A page with Figma opens by itself. It shows a small screen running inside Docker.

1. Press **Log in with browser**. Firefox opens in the same page.
2. If you see **Welcome to Firefox**, press **Continue**. Then sign in to Figma.
3. If it asks to open the Figma app, allow it. Then leave the page.

Nothing happens when you click? Open this link instead: <http://localhost:6080/vnc.html?autoconnect=1&reconnect=1&view_only=0&resize=scale>

When the script says **All done**, the website opens.

## Step 7: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. Press **Add project** and pick your repo.
3. Press **New screen** and fill in:

   | Field | Value |
   |---|---|
   | Base branch | The branch the pull request goes into |
   | Frame link | In Figma: right-click the frame > **Copy link to selection** (same file as step 5) |
   | State name | `Default` |
   | Screen name | For example `Reward Screen` |
   | Module | For example `common` or `common:ui` |

4. Press **Build**. At the end you get the pull request link.

---

## Every day

| To | Do |
|---|---|
| Start | Open Docker Desktop, then <http://localhost:3000> |
| Stop | Quit Docker Desktop |
| Change the Figma file | Run the setup again. Press Enter to keep the other answers |
| Update | In the `v2` folder, run the three commands below |

```powershell
git pull
```

```powershell
docker compose --profile images build
```

```powershell
docker compose up -d
```

## When something fails

If the setup stops, fix the problem and run it again. It keeps your answers.

| You see | Do this |
|---|---|
| `Docker did not start` | Open Docker Desktop, wait for **Engine running**, run the setup again |
| `LOGIN NEEDED` | Open <http://localhost:6080/vnc.html?autoconnect=1&reconnect=1&view_only=0&resize=scale> and sign in to Figma |
| `plugin did not connect` | Check that you can **edit** the Figma file, then run `docker compose restart figma` |
| `this link is from another Figma file` | Copy the frame link from the file you gave the setup |
| Bitbucket error or `401` | Website > **Accounts** > disconnect Bitbucket, then connect it again |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on drive C: |
| The first build fails | Open the job's logs. If a private value is missing, add it under the project's **Build values** |
| A build is killed or very slow | Raise `memory=` in `C:\Users\<you>\.wslconfig`, quit Docker, run `wsl --shutdown`, open Docker |

Still stuck? Send the job's logs. **Never send** the files in `C:\Users\<you>\.uim`: they are your secrets.
