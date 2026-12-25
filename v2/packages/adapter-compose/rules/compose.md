<!-- How the five rules (packages/core/src/prompt.ts) look in Compose, for every project.
     One subject stands in one place. Before adding a line, read docs/rules-map.md:
     - a clear yes or no goes to src/code-check.ts; a fact of the app to src/app-names.ts or src/app-components.ts;
     - how to fix something only some screens have is a tip printed by `render` (src/build.ts);
     - a fact about one app lives in that repo (.claude/skills, .ui-machine/). -->

## 1. Values, in Compose
- Colours, sizes, corners and text styles are names of the theme: `MaterialTheme.colors…`, `.dimens…`, `.shapes…`,
  `.typography…`, or whatever this app has. Not in the lists, or only there for another feature: add it to the file the list
  names, as its neighbours are written (often an extension: `val Colors.x`, `val BaseDimens.x`, `val Typography.x`).
- A text style carries font, size, weight and line height together. Start a new one from the closest style of the app
  (`.copy(…)`), so it keeps the app's font.
- See-through white or black is a colour like any other: it gets a name too.

## 2. The app's parts, in Compose
- The sample puts the app's own bottom bar, top bar or side menu around the screen. One that asks for a
  `NavController` gets `rememberNavController()`.
- Give an app component what it lacks as a parameter with a default. It can have its own inner spacing: do not add it twice.
- Never mix Material 2 and 3.

## 3. Living screens, in Compose
- What changes comes from the UI model; a press goes out through a lambda. Items of one kind are drawn from a list.
- A size without `widthMode`/`heightMode` is fixed. `hug` = no size modifier. `fill` or `grow` = `weight(1f)` along the row
  or column, `fillMaxWidth()`/`fillMaxHeight()` across it. `offset` only for a layer marked `absolute`.
- A number in a sentence is a plural resource: every form stays correct, not only the one in the picture.
- `contentDescription` from string resources for an icon with a meaning, `null` for decoration.

## 4. Figma's look, in Compose
- `gap` = `Arrangement.spacedBy`. `padding` is top, right, bottom, left. Modifier order changes the result: size, clip,
  background, border, clickable, padding. `border` draws inside the box: with `strokesInLayout`, add its width to the padding.
- A shadow is `Modifier.dropShadow` (Compose 1.9). A `glass` effect cannot be drawn, but its light edge can: a thin border
  with a see-through gradient.
- An icon the app does not have is imported from design/export/assets as a vector drawable, never drawn by hand.
- A text gets Figma's line height; where Figma says `auto`, set none. Text with `runs[]` is one text with one span per run.
- What can be pressed keeps Figma's size: Compose itself widens the touch area to 48dp.
