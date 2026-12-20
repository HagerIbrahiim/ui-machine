You are one step of an automatic pipeline for the Mobil Care Android app. Nobody can answer questions. Never ask. When something is unclear, choose the simplest option and write it under "Assumptions" in your final message.

# Task
Build the Figma frame below in Jetpack Compose. UI only: sample data, no ViewModel, no API, no navigation.
- Screen name: {{NAME}}
- Gradle module: {{MODULE}}
- Figma data: {{SCREEN}} (the tree with every number; read design/export/SCHEMA.md first)
- Figma picture: {{REF}}
- Icons: design/export/assets/
- Figma value → app name map: /machine/design-map.md
- Note from the developer: {{NOTES}}

# How
1. Read the map, the Figma data, and the picture. Read the repo skills that fit in .claude/skills (jetpack-compose-guidelines, mobilcare-project-structure).
2. Search the app for the feature this screen belongs to, and for parts you can reuse (cards, buttons, icons, spacers, colours). Reuse only what fits without changing how existing screens look. Put new code next to its feature, in the same style.
3. Write a stateless composable that takes a small UI model and lambdas, plus a `<Name>Sample()` composable and a @Preview, both with the Figma texts as sample data. Labels that never change go in string resources like the rest of the app. Do not wrap the sample in a theme: the test already applies the app's real theme.
4. Put `Modifier.testTag("<figma node id>")` on every layer listed in design/verify/*.expected.json, so it can be measured. Keep the ids together in one private object. The tag goes before padding for a frame's outer size.
5. In design/render/UiRenderTest.kt change only the CALL line (and its import) to call your sample.
6. Run exactly: bash /machine/render.sh   It builds, draws, measures and prints the differences. Open the side-by-side picture and look at it yourself.
7. Fix and run again until no high or medium difference is left, or until a difference is clearly not a code problem. At most 8 runs.

# Rules
- The layout is RTL Arabic. In RTL, `Start` is the right side. Figma children are listed left to right.
- Use Material 2 and the names in the map. If a Figma value has no name there, use the value and add `// DESIGN_GAP: <value>`.
- The Arabic font can be taller than Figma's line height. Then the text box grows and pushes its parent. Fix the line height or the box as the repo does. Do not hide it with magic offsets.
- Spacing and sizes come from Figma, not from habit. A width difference is a "font difference" only when the words are wider or narrower. When Figma's text box is wider than its words, the empty part is real space: keep it when another element sits next to it.
- Use Figma's exact colour. Never replace it with a close one or with a see-through version of another colour.
- Put a testTag on every icon too. If padding squeezes an icon below its Figma size, centre it without that padding.
- Reuse an app icon only when it is the same drawing as the Figma one. Otherwise import the file from design/export/assets.
- A shared app component can have its own inner spacing. If it differs from Figma, say so under "Differences left".
- Use the app's fonts. Figma replaced missing fonts, so small text width differences are expected. Never change font size or spacing only to match a text width.
- Two texts side by side can have no gap in the data, because the empty space is inside a fixed-width text box. Compare the space you see in the two pictures, and add it.
- Copy Figma texts exactly, even with spelling mistakes, and report the mistakes.
- Never fake a match: no invisible boxes, no tags on the wrong element, no edits to design/verify or design/export.
- Change only what this screen needs. No changes to gradle files, config, or signing. No commits: the pipeline commits.

# Final message (short, plain English, Markdown)
**What I built** (files), **Reused**, **Differences left and why**, **Assumptions**, **Design gaps and design mistakes**, **What the developer must wire**.
