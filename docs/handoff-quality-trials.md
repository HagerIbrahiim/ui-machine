# Handoff: trials and quality review of UI Machine v2

Written 2026-12-24. For a new session that builds more screens and judges the result.

## The goal

UI Machine turns a Figma frame into a Jetpack Compose pull request. The first version (the PoC) gave very good code.
Version 2 lost part of that. We put it back, in a way that works for **any** project, not only Mobil Care.

**Your job:** build new screens, compare each one with Figma, read its code, and fix causes in UI Machine itself.
Do not repair the screen by hand: the next screen would have the same fault.

## What was wrong, and where it stands

"Seen" = seen working in a real trial. "Not seen" = the fix is in, but no trial has shown it yet.

| # | Problem in the old NewHome screen | What we did | State |
|---|---|---|---|
| 1 | Wrong font | The render refuses to measure until the app's own theme is used | Seen |
| 2 | One file of 872 lines | Split by sections; the check reports files over 400 lines | Seen (biggest is 162) |
| 3 | Sizes and colours written as numbers | Claude gets a list of the app's names for this screen's values; the check reports the rest | Seen (95 → 16 raw `.dp`) |
| 4 | Text styles made from scratch | Start from a style of the app's theme, change only what differs | Seen |
| 5 | Bottom bar, header and cards built again | Claude gets a list of the app's composables; "looks different" is not a reason to build new | Seen in trial 2 only |
| 6 | Tabs and steps drawn as a fixed picture | State comes from the UI model; items come from a list | Seen |
| 7 | The team's skill was never opened | The Compose skill is now in the prompt in full, found by its description, not its name | Seen |
| 8 | Ring, badge and thin light edges missing | Principle 4: everything visible is built | Partly: new code only, see "Open points" |
| 9 | Line heights fitted to one text | Use a line height only when Figma gives a number | Seen |
| 10 | Many runs lost on setting up the theme | Mobil Care's `rules.md` has the full set-up | Seen (9 runs → 3) |
| 11 | False "wrong colour" on a see-through card | Reported as "unmeasured" now | Tested in unit tests, not looked at in a trial |
| 12 | The team's broken unit tests stopped the job | Only the drawing test is compiled | Seen |
| 13 | First build took about an hour | Android build-tools are inside the image now | Seen (64 min → 8 min) |
| 14 | A reused component was not measured inside, so its text lines stayed too tall and pushed the buttons out | Its texts are found by their words and measured (`src/match-texts.ts`) | Measured again on trial 3's own code: Gold went from 0 to 9 high differences. **Not seen in a new job yet** |

## The rules: five

They, where a new line goes, and what happened to every older rule are in [rules-map.md](rules-map.md). The machine decides
when a screen is finished (`v2/packages/core/src/gate.ts`): real faults go back to a second Claude, at most twice, and a screen
that still has some ends as "not finished".

Mobil Care's own rules are in `.ui-machine/` on its branch `ui/compose-upgrade`.

## Results so far (same screen: NewHome)

| | Old | Trial 1 (Sonnet 5.5) | Trial 2 (Opus 5.5) |
|---|---|---|---|
| Biggest file (lines) | 872 | 311 | 162 |
| Raw `.dp` | 95 | 44 | 16 |
| Raw colours | 16, scattered | 12, in one place | 3, in one place |
| Bottom bar and wallet card | built again | built again | the app's own |
| Render runs | not counted | 9 | 3 |
| Layers measured | not counted | 65 of 70 | **23 of 62** |
| Differences | not counted | 1 high, 19 medium | 0 high, 12 medium |
| Cost at API prices | not counted | about $1.73 | about $4.25 |

**Read these numbers with care:**
- Trial 2 has fewer differences **partly because fewer layers were measured**. Layers inside a reused component carry no
  tag. So look at the picture yourself; do not trust "0 high" alone.
- **Why the PoC looked identical and trial 3 did not.** Same card. The PoC wrote it from scratch, so 33 of 34 layers had a
  tag; the measurements then found 8 high differences, and Claude fixed them. In trial 3 Claude reused the app's card, and
  our own instructions said that its inside "stays unmeasured, and that is fine": 3 of 29. Nothing told it that the text
  lines were too tall. Reuse is right for the code, but it must never switch the measuring off.
- Trial 2 changed the model, the rules and the module (`app` → `single_owner`) together. We cannot say how much each helped.
- Both trials are the same screen. The rules were improved while looking at it, so **a different screen is the real test**.

Local copies, on the user's PC only (company data, never commit them):
- Pictures: `logs/trials/newhome-old.png`, `newhome-trial-1.png`, `newhome-trial-2.png`
- Code: `repo.git`, branches `ui-machine/newhomescreen-3ae0d9` (trial 1) and `ui-machine/newhomescreen-701576` (trial 2)

## Open points

1. **Design against component.** When Figma differs from a component the app has, who wins? The user has not answered.
   Today the app's component wins. In trial 2 that made the wallet card 29dp taller than in Figma, with other texts.
2. **Pictures that load later** (avatar, truck) are empty in the render. Look at them on a phone.
3. **Shared files.** Trial 2 changed `MobilBaseButton` (new `minHeight`) and `SpotlightModifier` (does nothing in a
   preview). Small, but someone in the team must review such changes.
4. **Icons and pictures inside a reused component** are still not measured (texts are). In trial 3 the badge sat on the wrong
   side of the photo and only the eye saw it.
5. **Figma may be covered while it is read** (fixed on 24 December 2026). Keep it in front only until the plugin says
   "Ready": Figma loads the file's pages only while you can see it. The cause was not the internet or the PC's load:
   while covered, Figma leaves exports waiting and never answers `getDevResourcesAsync`. Eight reads of seven frames
   finished with Figma fully covered (2 to 50 seconds each). Not tried: a minimised Figma. Open: after the plugin was
   closed while Figma was covered, Figma stayed busy for minutes (seen three times, cause not known).
6. **Private build values** are not saved on the site for the Bitbucket project. If the first build fails for them, the
   user types them on the project's page. Never ask for them in chat.
7. **For the Mobil Care team:** two test files in `single_owner` (`ResolveHomeSingleTutorialUseCaseTest`,
   `ResolveHomeWalkthroughUseCaseTest`) use `TotalUserMaintenanceActivityTutorial`, which does not exist.

## How to run a trial

1. Check: 8 GB or more free on C (the worker refuses less), Docker open, no other big build running.
2. The user connects Figma once: `http://localhost:3000/figma-plugin`.
3. Keep the UI Machine plugin open in Figma. Once it says "Ready", other windows may cover Figma: it reads the frames by itself after step 4.
4. On the site: paste the links of the frames, project `trianglz/mobil_care`, base branch `ui/compose-upgrade`, and the module the screen belongs to.
5. Keep the PC and Docker open until the pull request is there.

Good screens to try next, one of each:
- one with several states (empty, error, loaded)
- one with a long list or a form
- one that is mostly new, with little to reuse

## How to review the result

**The picture** (side by side in the pull request), part by part:
- [ ] Font, weights, Arabic digits
- [ ] Every icon is the same drawing (outlined is not filled)
- [ ] Thin borders, shadows, gradients, badges
- [ ] Spacing and heights; nothing cut or missing
- [ ] How many layers were measured, and which were not

**The code**, read it yourself:
- [ ] App components reused; each new one has a real reason
- [ ] Sizes, colours and text styles come from the app's theme
- [ ] States come from the model; repeated items come from a list; presses go out as lambdas
- [ ] Files are split and named like the neighbouring feature
- [ ] Changes to shared files are small and keep other screens the same
- [ ] A preview for each state

**Then**, for each fault: find why UI Machine allowed it, choose the place from [rules-map.md](rules-map.md), fix it there with a
test, and note it in the log below.

## Trial log

| Date | Screen | Model | First build (min) | Total (min) | Runs | Measured | High / medium | Main faults | Fixed in |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-23 | NewHome (trial 1) | Sonnet 5.5 | 7 | 25 | 9 | 65/70 | 1 / 19 | Bottom bar and wallet card built again | `56681e0` |
| 2026-12-23 | NewHome (trial 2) | Opus 5.5 | 64 | 82 | 3 | 23/62 | 0 / 12 | Slow first build; wallet card differs from Figma | `f167505` (build only) |
| 2026-12-24 | Mobilawy home card, Classic + Gold ([PR 1017](https://bitbucket.org/trianglz/mobil_care/pull-requests/1017), not good enough to merge) | Opus | 8 | 37 | 6 | 3/30, 3/29 | 0 / 2 each, **not true**: hardly anything was measured | Text lines too tall (`Trim.None`), so the card grew and the buttons were cut; badge on the wrong side; Arabic plural forms lost | `458a304` (measuring, line style check, plurals); badge still open |
| 2026-12-25 | Mobilawy home card, Classic + Gold, on `ui/release-16-trial`, no notes ([PR 1018](https://bitbucket.org/trianglz/mobil_care/pull-requests/1018)) | Opus | 2.5 | 29 | 5 | 32/34, 32/34 | 0 / 6 each (PoC: 33/34 and 29/30, 1 / 6 each) | On the PoC's level. Chose a new card in the single owner home and kept the old widget elsewhere. Open: size names borrowed from other features, Figma ids in app code, the changed `single_owner` module was not compiled by the machine (compiled by hand: it builds) | `e5725a0` (a crash on older Compose, found by the try before this one) |
| 2026-12-25 | Quick Challenges on the single owner home, 6 states, new feature, on `ui/release-15-trial`, no settings files ([PR 1019](https://bitbucket.org/trianglz/mobil_care/pull-requests/1019), not to merge as it is) | Opus | 12.5 | 74 | 6 writing, then 2 fix rounds (4 in the second) | 28/28, 167/167, 166/166, 166/166, 12/13, 12/13 | 0 / 6, 8, 4, 5, 1, 0 | Pictures very close to Figma in all six states; Promotion untouched. The check counted the 139 loose lines of a background pattern as faults (417 in three states). Two fix rounds (27 min) went to that alone, and the second replaced one image with 139 layout elements (`LayeredVectorImage.kt`) to pass. Not checked: the whole home, English, a real phone | open |
| 2026-12-26 | The same six Quick Challenges frames, notes and base again, with the machine on `748c9db` (code written for the app, one image is one layer, clean-up) ([PR 1020](https://bitbucket.org/trianglz/mobil_care/pull-requests/1020)) | Opus | 3.3 (the day before's build results were there) | 64 | 8 writing, then 1 fix round, then the clean-up | 25/27, 25/166, 24/165, 24/165, 11/13, 11/13 (the pattern is one image) | 0 / 11, 11, 10, 12, 2, 0 | Looks the same as PR 1019 to the eye. New Kotlin lines 1784 → 1135, `testTag` lines 52 → 0, no picture cut into pieces. Without the first build it took as long as before (about 61 min), and cost $11.76 against $11.27. The clean-up took 5 min and $1.12 and changed no picture. **Still open:** the 22 faults of the first check were wrong: a text without a tag is measured with the font's own height, also when the code gives it Figma's line height. Claude said so, but the machine sent it back all the same (15 min, $1.79). `trimLineHeight` with fixed numbers (2, 4, 10) follows Figma's cut text boxes. The principles came from this same screen, so this does not prove them for another one. Not checked: the whole home, English, a real phone | open |
| | | | | | | | | | |

## Working rules from the user

- Decide with best practices, no workarounds. Ask only when the choice is really the user's.
- Finished and checked fixes in `HagerIbrahiim/ui-machine` go to `main` without asking.
- In Mobil Care, push only to `ui/compose-upgrade` and the `ui-machine/*` branches made from it.
- Answer in simple Egyptian Arabic, short, with the honest result even when it is not better.
- Another session owns the live site's stack (`uim-*`) and the branch `personal-claude`. Ask it before you change either.
- Never "Reset to factory defaults" in Docker, and never delete the Figma login volumes.
