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

The guide ends when the website opens. **The website shows you the rest.**

## More

- **[Putting it on a server](v2/README.md#put-it-on-a-server)**: read this first, or the Bitbucket login will not work there
- [How the code works](v2/README.md), for developers of UI Machine itself
