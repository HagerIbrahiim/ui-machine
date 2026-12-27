# UI Machine

Give it a link to a Figma screen. It writes the screen in **Jetpack Compose**, compares it with the design, and opens a
**pull request** on Bitbucket. You review it and merge.

It builds **the look only**, with sample data. Connecting the ViewModel and the API is your job.

## Set it up (once)

| Your PC | Follow this guide |
|---|---|
| **Windows** | **[Setup on Windows](v2/README-setup.md)** |
| **Mac** (Intel only, for now) | **[Setup on Mac](v2/README-setup-mac.md)** |
| **Linux** | **[Setup on Linux](v2/README-setup-linux.md)** |

It runs on your own PC, with your own Claude, Bitbucket and Figma accounts. Plan about 1 hour. Most of it is waiting.

### The setup in short

1. Install **Docker** and **Git**.
2. Download this repo.
3. In Bitbucket, make your own free workspace and an **OAuth client** in it. It gives you a Client ID and a Secret.
4. Make your own copy of the Figma file, if you cannot edit it.
5. Run the setup script and paste the Client ID and the Secret. The first build takes 20 to 40 minutes.

The guide for your PC has every click and command.

## Use it

1. Open <http://localhost:3000>.
2. The first time, connect Claude and Figma under **Accounts**. Each step is shown there.
3. Open the UI Machine plugin in Figma. Press **New screen**, paste the link of the Figma screen, and press **Build**.
4. Watch the steps. At the end you get a picture of Figma next to the built screen, and the pull request link.

## More

- **[Putting it on a server](v2/README.md#put-it-on-a-server)**: read this first, or the Bitbucket login will not work there
- [How the code works](v2/README.md), for developers of UI Machine itself
