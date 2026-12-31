# UI Machine: setup on Windows

On a Mac? Use [README-setup-mac.md](README-setup-mac.md). On Linux? Use [README-setup-linux.md](README-setup-linux.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Windows 10 or 11, 16 GB of memory or more, 40 GB free on drive C:
- [Git](https://git-scm.com/downloads)
- A paid Claude subscription (Pro or higher)
- **Write** access to your project on Bitbucket
- The team's **Bitbucket Secret**: ask Hager for it
- A Figma account that can **edit** the design file, or your own copy of it (in Figma: click the file name >
  **Duplicate to drafts**). You don't install Figma: it runs inside the machine

---

## Step 1: Install Docker

Download [Docker Desktop](https://www.docker.com/products/docker-desktop/), install it, and restart the PC if it asks.

## Step 2: Download the code

Open PowerShell and run:

```powershell
git clone https://github.com/HagerIbrahiim/ui-machine.git C:\ui-machine
```

## Step 3: Run the setup

```powershell
powershell -ExecutionPolicy Bypass -File C:\ui-machine\v2\setup.ps1
```

Run this same command any time you need the setup again. It works from any folder.

It asks for the team's **Bitbucket Secret**. Paste it and press Enter: nothing shows while you paste.
Treat it like a password: never put it in Git, a group chat or a ticket.

**You set this up before, with your own Bitbucket app?** Press Enter to change to the team app, then paste the team's
Secret. After it, open the website > **Accounts** and press **Connect again** next to Bitbucket, once.

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

Near the end, a page with Figma opens. Press **Log in with browser** and sign in, once. If you see **Welcome to
Firefox**, press **Continue**. If it asks to open the Figma app, allow it.

When the script says **All done**, the website opens.

## Step 4: Open the website

Open <http://localhost:3000> and press **Continue with Bitbucket**, then **Accept**.

**That's it.** The website takes you through the rest: connect Claude, add your project, build your first screen.

---

## Every day

| To | Do |
|---|---|
| Start | Open Docker Desktop, then <http://localhost:3000> |
| Stop | Quit Docker Desktop |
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
