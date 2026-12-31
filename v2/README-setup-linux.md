# UI Machine: setup on Linux

On Windows? Use [README-setup.md](README-setup.md). On a Mac? Use [README-setup-mac.md](README-setup-mac.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Linux on an Intel or AMD PC (not ARM), 16 GB of memory or more, 40 GB free
- [Git](https://git-scm.com/downloads)
- A paid Claude subscription (Pro or higher)
- **Write** access to your project on Bitbucket
- The team's **Bitbucket Secret**: ask Hager for it
- A Figma account that can **edit** the design file, or your own copy of it (in Figma: click the file name >
  **Duplicate to drafts**). You don't install Figma: it runs inside the machine

---

## Step 1: Install Docker

Run these two commands, then **restart the PC**:

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker $USER
```

## Step 2: Download the code

```bash
git clone https://github.com/HagerIbrahiim/ui-machine.git ~/ui-machine
```

## Step 3: Run the setup

```bash
bash ~/ui-machine/v2/setup.sh
```

Run this same command any time you need the setup again. It works from any folder.

It asks for the team's **Bitbucket Secret**. To paste it, press **Ctrl+Shift+V**, then press Enter.
Nothing shows while you paste. If the paste did not work, the script says so and asks again.
Treat it like a password: never put it in Git, a group chat or a ticket.

**You set this up before, with your own Bitbucket app?** Press Enter to change to the team app, then paste the team's
Secret. After it, open the website > **Accounts** and press **Connect again** next to Bitbucket, once.

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

Near the end, a page with Figma opens. Press **Log in with browser** and sign in, once. If you see **Welcome to
Firefox**, press **Continue**. If it asks to open the Figma app, allow it.

You have **10 minutes** to sign in. Missed it? Nothing breaks: the setup goes on, and you connect Figma later on the
website, under **Accounts** > **Connect**.

When the script says **All done**, the website opens.

## Step 4: Open the website

Go on in **the page the script opened**: it carries your Figma sign-in. Press **Continue with Bitbucket**, then **Accept**.

Later, open the website at <http://localhost:3000>.

**That's it.** The website takes you through the rest: connect Claude, add your project, build your first screen.

---

## Every day

| To | Do |
|---|---|
| Start | It starts with the PC. Open <http://localhost:3000> |
| Stop | In the `v2` folder: `docker compose stop` (start again: `docker compose up -d`) |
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
