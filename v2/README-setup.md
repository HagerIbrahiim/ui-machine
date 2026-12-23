# UI Machine: setup on Windows

On Linux? Use [README-setup-linux.md](README-setup-linux.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Windows 10 or 11, 16 GB of memory or more, 40 GB free on drive C:
- [Git](https://git-scm.com/downloads)
- A paid Claude subscription (Pro or higher)
- **Write** access to your project on Bitbucket
- A Figma account that can open the design file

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

   Keep this page open. You copy both values into the setup in step 6.

## Step 5: Make your own copy of the Figma file

The machine reads the design with a plugin, and Figma runs plugins only in files you can **edit**. If you can only view
the design file, make a copy:

1. Open your project's design file in the browser.
2. Click the **file name** at the top, then press **Duplicate to drafts**.
3. Open the copy from your **Drafts** in Figma. Its name ends with `(Copy)`.
4. Copy the address of **the copy** from the browser. You paste it in step 6.

**You can already edit the file?** Skip the copy and use the file's own address.

**You don't see Duplicate to drafts?** The owner blocked copying. Ask them for **edit** access.

The copy does not follow later design changes. When the design changes, make a new copy, run the setup again, and paste the
new address.

## Step 6: Run the setup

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
| Link of your project's whole Figma file | The address of **your copy** from step 5. It is the whole file, not one screen (you can delete `?node-id=...` and what follows) |

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

## Step 7: Sign in to Figma

A page with Figma opens by itself. It shows a small screen running inside Docker.

1. Press **Log in with browser**. Firefox opens in the same page.
2. If you see **Welcome to Firefox**, press **Continue**. Then sign in with the Figma account that has your copy from step 5.
3. If it asks to open the Figma app, allow it. Then leave the page.

Nothing happens when you click? Open this link instead: <http://localhost:6080/vnc.html?autoconnect=1&reconnect=1&view_only=0&resize=scale>

When the script says **All done**, the website opens.

## Step 8: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. Press **Accounts**, then **Connect** next to Claude. In the window that opens, press **Accept** and copy the code. Close it and press **Ctrl+V**.
   Your screens count in **your own** Claude usage. You do this again about once a month: the page tells you when.
3. Press **Add project** and pick your repo.
4. Open the project > **Build values** and add the private values your project needs to build. Your own copy of the
   project already has them, in the file `local.properties`. For **Mobil Care**, add these three:

   | Name to type | Copy its value from this line of `local.properties` | Tick "Not secret"? |
   |---|---|---|
   | `AUTH_TOKEN` | `authToken` | No |
   | `MOBILAWY_USERNAME` | `mobilawyUsername` | Yes |
   | `MOBILAWY_TOKEN` | `mobilawyToken` | No |

   Type the names in **capital letters**, exactly as in the first column. `authToken` does not work, `AUTH_TOKEN` does.
   Copy only what comes after the `=`. Only an **admin** of the repo on Bitbucket can add them.

5. Press **New screen** and fill in:

   | Field | Value |
   |---|---|
   | Base branch | The branch the pull request goes into |
   | Frame link | In Figma: right-click the frame > **Copy link to selection**. Do it in **your copy** from step 5, not in the original file |
   | State name | `Default` |
   | Screen name | For example `Reward Screen` |
   | Module | For example `common` or `common:ui` |

6. Press **Build**. At the end you get the pull request link.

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
| `plugin did not connect` | Check that the setup has the link of **your copy** (step 5), then run `docker compose restart figma` |
| `this link is from another Figma file` | Copy the frame link from **your copy** (step 5), not from the original file |
| `Component set for node has existing errors` | A component in the design is broken. In your copy, right-click it > **Detach instance**, then **Run again**. [More](../docs/figma-component-error.md) |
| Bitbucket error or `401` | Website > **Accounts** > disconnect Bitbucket, then connect it again |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on drive C: |
| `the project does not build before any change` | Open the job's logs. `Could not resolve com.trianglz...` means a build value is missing or wrong: check step 8, point 3, then press **Run again** |
| A build is killed or very slow | Raise `memory=` in `C:\Users\<you>\.wslconfig`, quit Docker, run `wsl --shutdown`, open Docker |

Still stuck? Send the job's logs. **Never send** the files in `C:\Users\<you>\.uim`: they are your secrets.
