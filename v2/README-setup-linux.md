# UI Machine: setup on Linux

On Windows? Use [README-setup.md](README-setup.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Linux on an Intel or AMD PC (not ARM), 16 GB of memory or more, 40 GB free
- [Git](https://git-scm.com/downloads)
- A paid Claude subscription (Pro or higher)
- **Write** access to your project on Bitbucket
- The team's **Bitbucket Secret**: ask Hager for it
- A Figma account that can open the design file, and a Figma desktop app ([figma-linux](https://github.com/Figma-Linux/figma-linux)
  is made by the community; Figma itself has none for Linux)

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

## Step 3: Make your own copy of the Figma file

The machine reads the design with a plugin, and Figma runs plugins only in files you can **edit**. If you can only view
the design file, make a copy:

1. Open your project's design file in the browser.
2. Click the **file name** at the top, then press **Duplicate to drafts**.
3. Find the copy in your **Drafts** in Figma. Its name ends with `(Copy)`. You take the frame links from it in step 5.

**You can already edit the file?** Skip the copy and use the file itself.

**You don't see Duplicate to drafts?** The owner blocked copying. Ask them for **edit** access.

The copy does not follow later design changes. When the design changes, make a new copy and take the links from it.

## Step 4: Run the setup

```bash
bash ~/ui-machine/v2/setup.sh
```

Run this same command any time you need the setup again. It works from any folder.

It asks for the team's **Bitbucket Secret**. Paste it and press Enter: nothing shows while you paste.
Treat it like a password: never put it in Git, a group chat or a ticket.

**You set this up before, with your own Bitbucket app?** Press Enter to change to the team app, then paste the team's
Secret. After it, open the website > **Accounts** and press **Connect again** next to Bitbucket, once.

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

When the script says **All done**, the website opens.

## Step 5: Build your first screen

1. Open <http://localhost:3000> and press **Continue with Bitbucket**.
2. Press **Accounts**, then **Connect** next to Claude. In the window that opens, press **Accept** and copy the code. Close it and press **Ctrl+V**.
   Your screens count in **your own** Claude usage. You do this again about once a month: the page tells you when.
3. On the same page, press **Connect** next to Figma and follow the five steps there. Each one has a picture. You add a
   small plugin to your own Figma, once.
4. Press **Add project** and pick your repo.
5. Open the project > **Build values** and add the private values your project needs to build. Your own copy of the
   project already has them, in the file `local.properties`. For **Mobil Care**, add these three:

   | Name to type | Copy its value from this line of `local.properties` | Tick "Not secret"? |
   |---|---|---|
   | `AUTH_TOKEN` | `authToken` | No |
   | `MOBILAWY_USERNAME` | `mobilawyUsername` | Yes |
   | `MOBILAWY_TOKEN` | `mobilawyToken` | No |

   Type the names in **capital letters**, exactly as in the first column. `authToken` does not work, `AUTH_TOKEN` does.
   Copy only what comes after the `=`. Only an **admin** of the repo on Bitbucket can add them.

6. Press **New screen** and fill in:

   | Field | Value |
   |---|---|
   | Base branch | The branch the pull request goes into |
   | Frame link | In Figma: right-click the frame > **Copy/Paste as** > **Copy link to selection**. Do it in **your copy** from step 3, not in the original file |
   | State name | `Default` |
   | Screen name | For example `Reward Screen` |
   | Module | For example `common` or `common:ui` |

7. Open the UI Machine plugin in that Figma file (Figma menu > **Plugins > Development > UI Machine**) and keep it open. Press **Build**. At the end you get the pull request link.

---

## Every day

| To | Do |
|---|---|
| Start | It starts with the PC. Open <http://localhost:3000> |
| Stop | In the `v2` folder: `docker compose stop` (start again: `docker compose up -d`) |
| Update | In the `v2` folder, run the three commands below |

```bash
git pull
```

```bash
docker compose --profile images build
```

```bash
docker compose up -d
```

## When something fails

If the setup stops, fix the problem and run it again. It keeps your answers.

| You see | Do this |
|---|---|
| `Docker is not running` | Run `sudo systemctl enable --now docker`, then the setup again |
| `Your user may not use Docker yet` | Do the second command of step 1, then restart the PC |
| `Open the plugin in this design's file` | Open the link's file in the Figma desktop app, then Figma menu > **Plugins > Development > UI Machine**. The page goes on by itself |
| The plugin does not open in the file | Use a file you can **edit**, or your own copy (step 3), and paste links from that file |
| `Component set for node has existing errors` | A component in the design is broken. In your copy, right-click it > **Detach instance**, then **Run again**. [More](../docs/figma-component-error.md) |
| `The login with Bitbucket failed` | The Secret is wrong or was changed. Ask Hager for the current one and run the setup again |
| Bitbucket error or `401` | Website > **Accounts** > **Connect again** next to Bitbucket |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on the disk |
| `the project does not build before any change` | Open the job's logs. `Could not resolve com.trianglz...` means a build value is missing or wrong: check step 5, point 5, then press **Run again** |
| A build is killed or very slow | Close other programs. Builds need a lot of memory |

Still stuck? Send the job's logs. **Never send** the files in `~/.uim`: they are your secrets.
