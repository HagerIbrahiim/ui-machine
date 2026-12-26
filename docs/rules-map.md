# The rules Claude builds with

There are **five rules**. Everything else is only how one of them looks in Compose, a check a script makes, or a fact about
one app. If you do not know where a new line belongs, it probably does not belong anywhere.

| # | Rule | The question it asks |
|---|---|---|
| 1 | Every value has a name in the app's theme | What is this value called in the app? |
| 2 | The screen is part of an app that already exists | How does the app do this today? |
| 3 | Figma shows one moment of a living screen | What can be different for another user, later, or on another phone? |
| 4 | The screen looks like Figma | What is in Figma's picture that is not in mine? |
| 5 | It is finished when it is measured and right | Did I see it, or do I only think so? |

When two disagree: the project's `.ui-machine/rules.md`, then the team's skills, then these five in their order. So an odd
size in Figma becomes even (rule 1) although Figma decides the look (rule 4).

## One place for each kind of thing

| What | Where | Read by |
|---|---|---|
| The five rules | `v2/packages/core/src/prompt.ts` | Claude, always |
| How they look in Compose | `v2/packages/adapter-compose/rules/compose.md` | Claude, always |
| A clear yes or no | `v2/packages/adapter-compose/src/code-check.ts` | a script, after every render |
| A fact of the app's code (names, components, where to add) | `src/app-names.ts`, `src/app-components.ts` | Claude, made new for every job |
| How to fix what only some screens have | the tips in `src/build.ts` | Claude, only when it happens |
| When a screen is finished | `v2/packages/core/src/gate.ts` | the machine, after Claude |
| Which tag is which Figma layer | `design/render/layers.json` in the job, never committed | the measuring (`src/layer-tags.ts`) |
| How to tag and draw the screen | `src/index.ts` (`agentInstructions`) | Claude, always |
| A fact about one app | that repo: `.ui-machine/`, `.claude/skills/` | Claude, for that app |

Before you add a line after a trial: which of the five was broken, and why did nobody notice? Mostly the answer is a check or
better measuring, not a sentence.

## Where the old rules went

| Old rule | Now | Why |
|---|---|---|
| "Leave the app's shared lists alone", "name it next to the feature" | **1, turned around** | It kept new values out of the theme, against the team's own skill |
| "Values come from Figma, never a close colour" · "same value, use the name" · "every text starts from a style" | 1 | Three lines for one thing |
| `Color(0x…)` in the code | 1, check | Now also `Color.White`, sizes, text sizes, a constant in a screen, a second name for a colour |
| Numbers that have a name in the app | 1, check | Same |
| "Same value = same name", for sizes | 1, split: colours yes, a size only when its meaning fits too | It made a card use `profileFilterModeHeight` for a button. A list and a check tell which names belong to one feature |
| Figma ids as test tags | gone from the app's code, check | They mean nothing in the app, and every state needed its own set |
| (new) sizes are even: 3 → 4, 5 → 6 | 1, list and check | Asked for by the owner; lines of 1 stay |
| "A redesign changes the screen of today", "looks different is no reason", "neighbours' files" | 2 | Were in two files |
| "Existing screens must keep their look" | 2 | Now also their texts: a shared text is not changed for one screen |
| `rememberNavController()`, inner spacing, Material 2 and 3 | 2, Compose | |
| Selected items, lists, lambdas, sample photos | 3 | |
| "Change that one plural form…" (one card) | 3: "every form stays correct" | Was written for one sentence |
| "The same shape twice is one component" | 3 | |
| `hug`, `fill`, `offset`, `contentDescription` | 3, Compose | |
| Rings, gradients, badges, icons, runs, modifier order | 4 | |
| "The app's component wins" | **4, turned around** | Figma's sizes win, through the component's parameters |
| `Mode.Tight` needs `Trim.Both` | tip and check only | Was in three places; a phone fact, not a rule |
| "Without `Mode.Tight`, do not work around it" | tip, turned around | The proof of concept's way is now the way for an older Compose |
| "Or a difference is clearly not a code problem", "list what is left" | **5, turned around** | It let a card without its buttons be delivered |
| (new) "Write the code as if nobody measured it" | 2 | A trial left test tags, sample-only options and a picture in 139 pieces in the pull request |
| (new) "Match what the eye sees", up to 2dp | 5 | The same trial closed differences nobody sees with numbers that fit one picture |
| (new) "The check can be wrong" | 5 | Good code is not made worse to please a check. Claude explains, a person decides |
| "Never force a text's height" | gone | The check sees letters that are cut |

## When a screen is finished

After Claude says so, the machine measures again (`gate.ts`).

| May stay, listed in the pull request | Goes back to be fixed |
|---|---|
| A text up to 3dp wider or narrower: the font differs | Any high difference |
| A picture the app loads later | Something cut off, missing, or a text more than 8dp too high or low |
| A size that was made even | A line of the code check |
| An effect a phone cannot draw | Less than 70% of the visible layers measured |
| Up to 2dp that only a trick would close | A module the change touches that does not build, also when the screen is drawn in another one |

The limit is on the work, not on the PC: a job may work 90 minutes, and its builds do not count. One build may take an hour.

A screen with faults goes back at most twice, to a Claude that did not write it (the proof of concept worked like this). A fix that makes it
worse is undone. If faults are still left, the job ends as **not finished**, and the pull request says "[Not finished]".
That is also what happens when Claude says that the check is wrong: it explains, and a person looks.

A drawing without words that the app shows as one image is measured as one layer (`one-picture.ts`), however many layers Figma has.

**Clean-up, before the pull request.** Claude takes out what only the measuring needed (test tags, sample-only options). The
machine draws the screen again and compares the pictures (`pictures.ts`). A changed picture, a new line of the code check or a
build error undoes the clean-up. The report keeps the numbers and pictures from before it: without tags there is less to measure.
