# UI Machine: setup on Linux

On Windows? Use [README-setup.md](README-setup.md).

Turns a Figma frame into a Jetpack Compose screen and opens a pull request on Bitbucket.
It runs on your PC, with your own accounts.

## Before you start

- Linux on an Intel or AMD PC (not ARM), 16 GB of memory or more, 40 GB free
- [Git](https://git-scm.com/downloads) and [Claude Code](https://code.claude.com/docs), signed in
- **Write** access to your project on Bitbucket
- **Edit** access to the Figma file (or your own copy: open the file's menu > **Duplicate**)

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

```bash
cd ~/ui-machine/v2
```

```bash
bash setup.sh
```

It asks for:

| It asks for | You give it |
|---|---|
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
| Start | It starts with the PC. Open <http://localhost:3000> |
| Stop | In the `v2` folder: `docker compose stop` (start again: `docker compose up -d`) |
| Change the Figma file | Run the setup again. Press Enter to keep the other answers |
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
| `LOGIN NEEDED` | Open <http://localhost:6080/vnc.html> and sign in to Figma |
| `plugin did not connect` | Check that you can **edit** the Figma file, then run `docker compose restart figma` |
| `this link is from another Figma file` | Copy the frame link from the file you gave the setup |
| Bitbucket error or `401` | Website > **Accounts** > disconnect Bitbucket, then connect it again |
| `You can read ... but not push to it` | Ask for write access to the repo |
| `low disk` | Free some space on the disk |
| The first build fails | Open the job's logs. If a private value is missing, add it under the project's **Build values** |
| A build is killed or very slow | Close other programs. Builds need a lot of memory |

Still stuck? Send the job's logs. **Never send** the files in `~/.uim`: they are your secrets.
