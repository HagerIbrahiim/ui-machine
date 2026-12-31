# UI Machine: setup on Mac

On Windows? Use [README-setup.md](README-setup.md). On Linux? Use [README-setup-linux.md](README-setup-linux.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your Mac, with your own accounts.

> **Check your Mac first:** Apple menu > **About This Mac**.
> - It says **Processor: Intel**: follow this guide. It has not been tried on a Mac yet, so report what fails.
> - It says **Chip: Apple M1** (or M2, M3, M4...): **the setup does not work yet**. It stops at the first check.

## Before you start

- A Mac with an Intel processor, 16 GB of memory or more, 40 GB free
- Git (run `xcode-select --install` in Terminal if you don't have it)
- A paid Claude subscription (Pro or higher)
- **Write** access to your project on Bitbucket
- The team's **Bitbucket Secret**: ask Hager for it
- A Figma account that can **edit** the design file, or your own copy of it (in Figma: click the file name >
  **Duplicate to drafts**). You don't install Figma: it runs inside the machine

---

## Step 1: Install Docker

1. Download [Docker Desktop for Mac](https://www.docker.com/products/docker-desktop/) (**Intel chip**), install it and open it.
2. In Docker Desktop: **Settings > Resources > Memory**. Give it **12 GB** or more, then apply and restart.

## Step 2: Download the code

Open **Terminal** and run:

```bash
git clone https://github.com/HagerIbrahiim/ui-machine.git ~/ui-machine
```

## Step 3: Run the setup

```bash
bash ~/ui-machine/v2/setup.sh
```

Run this same command any time you need the setup again. It works from any folder.

It asks for the team's **Bitbucket Secret**. To paste it, press **Cmd+V**, then press Enter.
Nothing shows while you paste. If the paste did not work, the script says so and asks again.
Treat it like a password: never put it in Git, a group chat or a ticket.

**You set this up before, with your own Bitbucket app?** Press Enter to change to the team app, then paste the team's
Secret. After it, open the website > **Accounts** and press **Connect again** next to Bitbucket, once.

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

Near the end, the script prints a link after **Open:**. Open it in your browser: it shows Figma. Press **Log in with browser** and sign in, once. If you see **Welcome to
Firefox**, press **Continue**. If it asks to open the Figma app, allow it.

You have **10 minutes** to sign in. Missed it? Nothing breaks: the setup goes on, and you connect Figma later on the
website, under **Accounts** > **Connect**.

When the script says **All done**, it prints one more link: the website.

## Step 4: Open the website

Open **the last link the script printed**: it carries your Figma sign-in. Press **Continue with Bitbucket**, then **Accept**.

Later, open the website at <http://localhost:3000>.

**That's it.** The website takes you through the rest: connect Claude, add your project, build your first screen.

---

## Every day

| To | Do |
|---|---|
| Start | Open Docker Desktop, then <http://localhost:3000> |
| Stop | Quit Docker Desktop |
| Update | Run the four commands below, in this order |

```bash
cd ~/ui-machine/v2
```

```bash
git pull
```

```bash
docker compose --profile images build
```

```bash
docker compose up -d
```
