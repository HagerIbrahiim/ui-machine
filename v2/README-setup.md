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

## Step 3: Create a Bitbucket client

1. Open this link. Replace `YOUR-WORKSPACE` with your own workspace name:

   ```
   https://bitbucket.org/YOUR-WORKSPACE/workspace/settings/oauth-clients
   ```

   Don't know the name? It is in [your workspaces list](https://bitbucket.org/account/workspaces/). Use one where you are an admin.

2. Press **Create OAuth client** and fill in:

   | Field | Value |
   |---|---|
   | Name | `UI Machine` |
   | Callback URL | `http://localhost:3000/auth/bitbucket/callback` |
   | Private client | ticked |
   | Scopes | **Account: Read** and **Pull requests: Write** |

3. Save, and keep the page open. You need the **Client ID** and **Secret** in the next step.

## Step 4: Run the setup

```powershell
cd C:\ui-machine\v2
```

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

It asks for:

| It asks for | You give it |
|---|---|
| Bitbucket workspace name | Press Enter to skip (you did step 3) |
| Client ID and Secret | Paste them from step 3 |
| Claude token | Sign in in the browser, copy the token, paste it |
| Figma file link | Paste your file's link |

Secrets stay hidden while you paste. Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

## Step 5: Sign in to Figma

A page with Figma opens by itself. Sign in and leave it. When the script says **All done**, the website opens.

## Step 6: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. Press **Add project** and pick your repo.
3. Press **New screen** and fill in:

   | Field | Value |
   |---|---|
   | Base branch | The branch the pull request goes into |
   | Frame link | In Figma: right-click the frame > **Copy link to selection** (same file as step 4) |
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
| `LOGIN NEEDED` | Open <http://localhost:6080/vnc.html> and sign in to Figma |
| `plugin did not connect` | Check that you can **edit** the Figma file, then run `docker compose restart figma` |
| `this link is from another Figma file` | Copy the frame link from the file you gave the setup |
| Bitbucket error or `401` | Website > **Accounts** > disconnect Bitbucket, then connect it again |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on drive C: |
| The first build fails | Open the job's logs. If a private value is missing, add it under the project's **Build values** |
| A build is killed or very slow | Raise `memory=` in `C:\Users\<you>\.wslconfig`, quit Docker, run `wsl --shutdown`, open Docker |

Still stuck? Send the job's logs. **Never send** the files in `C:\Users\<you>\.uim`: they are your secrets.
