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
- A Figma account that can open the design file, and the [Figma desktop app](https://www.figma.com/downloads/) (free)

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

It asks for the team's **Bitbucket Secret**. Paste it and press Enter: nothing shows while you paste.
Treat it like a password: never put it in Git, a group chat or a ticket.

**You set this up before, with your own Bitbucket app?** Press Enter to change to the team app, then paste the team's
Secret. After it, open the website > **Accounts** and press **Connect again** next to Bitbucket, once.

Then it builds everything: **20 to 40 minutes** the first time. Leave it open.

When the script says **All done**, the website opens.

## Step 4: Open the website

Open <http://localhost:3000> and press **Continue with Bitbucket**, then **Accept**.

**That's it.** The website takes you through the rest: connect Claude, connect Figma, add your project, build your first screen.

### Two things the website does not tell you

**1. You can only view the design file?** Make your own copy first: open it in the browser, click the **file name**,
press **Duplicate to drafts**, and take your frame links from the copy. No such button? Ask the owner for **edit** access.

**2. Your project is Mobil Care?** It needs three build values (your project > **Build values**). Copy them from your
`local.properties`. Only a repo **admin** on Bitbucket can add them.

| Name to type | Line in `local.properties` | Tick "Not secret"? |
|---|---|---|
| `AUTH_TOKEN` | `authToken` | No |
| `MOBILAWY_USERNAME` | `mobilawyUsername` | Yes |
| `MOBILAWY_TOKEN` | `mobilawyToken` | No |

---

## Every day

| To | Do |
|---|---|
| Start | Open Docker Desktop, then <http://localhost:3000> |
| Stop | Quit Docker Desktop |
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
| `This PC is arm64` | Your Mac has an Apple chip. It is not supported yet |
| `Docker is not running` | Open Docker Desktop, wait for **Engine running**, run the setup again |
| `Open the plugin in this design's file` | Open the link's file in the Figma desktop app, then Figma menu > **Plugins > Development > UI Machine**. The page goes on by itself |
| The plugin does not open in the file | Use a file you can **edit**, or your own copy (see step 4), and paste links from that file |
| `Component set for node has existing errors` | A component in the design is broken. In your copy, right-click it > **Detach instance**, then **Run again**. [More](../docs/figma-component-error.md) |
| `The login with Bitbucket failed` | The Secret is wrong or was changed. Ask Hager for the current one and run the setup again |
| Bitbucket error or `401` | Website > **Accounts** > **Connect again** next to Bitbucket |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on the disk |
| `the project does not build before any change` | Open the job's logs. `Could not resolve com.trianglz...` means a build value is missing or wrong: check the Mobil Care values in step 4, then press **Run again** |
| A build is killed or very slow | Docker Desktop > **Settings > Resources**: give it more memory |

Still stuck? Send the job's logs. **Never send** the files in `~/.uim`: they are your secrets.
