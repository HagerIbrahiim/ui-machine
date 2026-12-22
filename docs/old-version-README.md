# The old version of UI Machine (not used any more)

> Kept for reference. To use UI Machine, start at the [main README](../README.md).

You push a Figma link. The machine writes the screen in Jetpack Compose, checks it against Figma, and pushes the code back to the same branch. You review it at the end.

The machine builds **the look only**, with sample data. Connecting the ViewModel and the API is the developer's job.

> **Status:** these steps are for the Mobil Care repo on Bitbucket. The machine is **not connected to Bitbucket yet**. Today it works on a test copy of the repo on one PC.

## How to use it

1. In the Mobil Care project, create a new branch. Its name **must start with `ui/`**, for example `ui/challenge-ended-card`.
2. In Figma, select one frame (a screen or a card). Right-click it and copy the link to the selection.
3. In the main folder of the project, add **one file** named `ui-request.json` (example below).
4. Commit and push the branch.
5. Wait. The machine pushes its result to the same branch. Pull it and review.

```json
{
  "name": "Challenge Ended Card",
  "figma": "https://www.figma.com/design/...?node-id=58556-16208",
  "module": "common",
  "notes": "Card for a challenge that ended"
}
```

| Field | What it means | Needed? |
|---|---|---|
| `name` | The screen name, in English | Recommended |
| `figma` | The frame link. It must contain `node-id` | Yes |
| `module` | The Gradle module the code goes in. If you leave it out, it is `common` | Optional |
| `notes` | Anything that helps explain the screen | Optional |

The link must come from the Figma file the machine has open. If it comes from another file, the machine stops and tells you why.

## What you get back

- **A commit with the code:** the screen, plus a preview with sample data.
- **A commit with the report:** a folder named `ui-report/` with `REPORT.md` and a picture of Figma next to the app. Delete this folder before you merge.
- **If the machine stops:** you still get a report, and it says why.

## What happens in the background

The machine is not one file. It is **two containers** that work together, started by **15 small files**. A container is like a small, closed computer inside your computer. The program that runs it is called Docker.

- **Figma container:** keeps Figma open with a plugin called Design Twin. The plugin saves the design as numbers, icons and a picture.
- **Builder container:** has the Android tools and Claude. It watches for your push and writes the code.

After you push, this happens in order:

1. The builder looks at the repo every 15 seconds and finds your new `ui-request.json`.
2. It asks the Figma container for the design.
3. It builds the project before changing anything, to make sure it is healthy.
4. Claude reads the design, looks for parts of the app it can reuse, and writes the screen.
5. A script draws the screen without a phone, measures each part, and compares it with the Figma numbers.
6. Claude fixes the differences and measures again, up to 8 times.
7. A script measures one last time without Claude, so the result does not depend on Claude's word.
8. The machine pushes the code and the report.

## The files

They are all in `D:\trianglz\ui-machine`, outside the Mobil Care project. **You do not need to open any of them to request a screen.** This part is only for people who are curious or want to fix the machine.

Think of the machine as a small workshop with two rooms. One room opens Figma. The other room writes the code.

### 1. Turning the workshop on

| File | In simple words |
|---|---|
| `compose.yaml` | The "on" button. It starts both rooms at the same time. |
| `.env` | The settings page. It says which Figma file to open. It also says where the passwords are kept on the PC, but the passwords are not written in it. |
| `figma/Dockerfile` | The shopping list for the Figma room: which programs to install there. |
| `builder/Dockerfile` | The shopping list for the code room: Android tools and Claude. |

### 2. Getting the request and the design

| File | In simple words |
|---|---|
| `builder/watch.sh` | The doorman. Every 15 seconds it asks: "Did anyone push a new request?" |
| `builder/job.sh` | The manager. When a request arrives, it runs every step in the right order, then pushes the result. |
| `figma/pull-loop.sh` | The messenger. It goes to Figma and brings back your design: sizes, colours, texts and icons. |

### 3. Writing the code

| File | In simple words |
|---|---|
| `builder/PROMPT.md` | The message we give to Claude: what to build and which rules to follow. |
| `builder/design-map.md` | A dictionary. Figma says `#0045A1`, and our app calls the same colour `primary`. Claude uses it to write our names, not raw numbers. |

### 4. Checking that the code looks like Figma

To check the screen, the machine takes a picture of it, measures it with a ruler, and compares the numbers with Figma. Each file does one part of that.

| File | In simple words |
|---|---|
| `builder/render.sh` | Runs the whole check. It starts the files below, one after the other. |
| `builder/ui.init.gradle` | Lends the project the tools it needs to take the picture. It does this from outside, so no project file changes. |
| `builder/prepare.py` | Gets the paper ready. If your card is 328 × 141 in Figma, the picture will be 328 × 141 too. |
| `builder/harness/DesignTwinHarness.kt` | The camera and the ruler. It takes a picture of the screen without a phone, and writes down the size, place and colour of each part. |
| `builder/raw_to_measured.py` | The translator. It rewrites those numbers in the form the comparing tool understands. |
| `builder/summary.py` | Writes the result for you: a picture of Figma next to the app, and a list of what is different. |

That is 15 files. There is also a folder named `builder/plugin`. It is a ready-made tool called Design Twin that compares the numbers. We did not write it.

## Secrets

The Figma login, the Claude token and `local.properties` are not stored in the containers' images or in the repo. The machine reads them only while it runs.

## Our first trial

**The whole path worked: push in, code out, with nobody helping in the middle.** The card looks very close to Figma, but the check says **fail**, and three small things still need a fix in the code.

- **Screen:** the "تحدي شهر ابريل" card, Figma node `58556:16208`
- **Repo:** a test copy of `release-18`, not Bitbucket
- **Date:** 16 December 2026
- **Code:** one new file, `ChallengeEndedCard.kt`, 246 lines. No existing app file changed.

### It took two tries

| Try | Result | Time |
|---|---|---|
| 1 | Stopped before writing any code. Our drawing tool was missing one part of the app's theme. The Mobil Care project itself built fine. We fixed the tool and pushed the request again. | 17 minutes |
| 2 | Finished and pushed the code and the report. | 13 minutes |

The first try was slow because it built the whole project from zero. Later builds reuse that work.

### What is still different from Figma

Figma gave the machine the right numbers. The script compared 56 values and found 11 differences: 3 high and 8 medium. We then looked at the picture ourselves and found two more that the script missed.

| Difference | Why it happened | What to do |
|---|---|---|
| "٤٥٠" and "جنيه" are too close together | In Figma the empty space is inside the text box. The script reported it, but Claude thought it was a font difference | **Fix in the code** |
| The trophy is 16 instead of 18 | Claude put padding around the icon, and the padding squeezed it. The script did not compare icon sizes | **Fix in the code** |
| The circle behind the trophy is `#E5ECF5`, Figma has `#E7EDF6` | Claude used a see-through blue from the app instead of Figma's exact colour | **Fix in the code** |
| The gift icon and its space in the blue button are a little different | The code uses the app's shared button and the app's own gift icon | Decide: keep the shared button, or match Figma |
| Figma says "انتهي" and "تنهتي", the app says "انتهى" and "تنتهي" | Spelling mistakes in Figma. The app is right | Fix in Figma |
| Some text boxes are narrower than in Figma | Figma's boxes are wider than the words | Accept it |

After the trial we made the machine stricter: it keeps the space inside text boxes, uses exact colours, and compares icon sizes. These changes have not been through a full run yet.

### Where to see the run

- **On the PC:** the folder `runs/20261216-161839`. Start with `WHAT-CLAUDE-DID.md` (every step) and `job.log` (the main stages with times).
- **In Docker Desktop:** Containers, then `ui-machine`, then `builder-1`, then the **Logs** tab. It shows the main stages only.

### What we learned

- Run the machine only when drive C has at least 20 GB free. During the trial it dropped to 4 GB, because Windows used the drive as extra memory. Most of it came back when the machine stopped.
- The trial was one small card. A full screen is not tested yet.

## Screenshot

The purple title is the original design. The green title is what the machine built.

![The Figma design on top, the app screen built by the machine below](first-trial.png)

The picture in the branch looks different: its orange bar is solid and its titles are small. That was a mistake in our picture script, and it is fixed here.
