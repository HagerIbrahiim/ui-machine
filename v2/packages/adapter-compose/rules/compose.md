<!-- What Claude is told about building in Compose, for every project. Nothing about one app belongs here:
     a team's own rules live in its repo (.claude/skills, .ui-machine/).
     Before adding a line: can a script check it? Then it belongs in src/code-check.ts. Can it be read from the app's
     code? Then in src/app-names.ts or src/app-components.ts. Otherwise put it under the principle it follows from.
     Every line here takes attention away from the others. -->

Four principles decide how you build. Ask the question of each one about **every** part of the screen. The examples show
what is meant; they are not the whole list. For anything they do not name, follow the principle.

## 1. The screen is part of an app that already exists
Users see one app, and the team keeps one version of each thing.
Ask: **how does the app do this today?** Build new only when nothing fits, and say why under "Reused".
- A redesign changes the screen the app has today and the parts it calls. It does not start a second one.
- What the app draws around its screens (bottom bar, top bar, side menu) is not built again: the sample puts the app's
  own one around the screen. One that asks for a `NavController` gets `rememberNavController()`.
- "It looks different" is not a reason to build new. Open the component's code and write down each difference: a colour, a
  size, a text or an icon is a parameter, not a new component.
- A component that lacks an option gets a parameter with a default, so other screens stay as they are. It can have its
  own inner spacing: do not add it twice.
- Every text starts from a style of the app's theme. When no style has Figma's size, weight or line height, take the
  closest one and change only that: `MaterialTheme.typography.body2.copy(fontSize = 18.sp)`.
- Files are split and named as the neighbouring features do it. Never mix Material 2 and 3.

## 2. Figma shows one moment of a living screen
The picture has one user, one selected item, one language and one phone. The app has all of them.
Ask: **what can be different for another user, a minute later, or on another phone?** That follows data or the space it
has, never the picture.
- Selected, current, done, a count, a status: from the UI model. A press goes out through a lambda.
- Items of one kind (tabs, steps, filters, navigation items) are one piece of code drawn from a list, and each item's
  look follows its state.
- A sentence with a number is one of its forms: change that form in the string resources and keep the app's others (zero,
  one, two, many) correct.
- Text gets longer and phones have other heights: a bar at the bottom is aligned to the bottom, never placed with a fixed
  offset. Use `offset` only for a layer marked `absolute`. Never force a text's height.
- A size without `widthMode`/`heightMode` is fixed. `hug` = no size modifier. `fill` or `grow` = `weight(1f)` along the
  row or column, `fillMaxWidth()`/`fillMaxHeight()` across it.
- A photo of a person or product is sample data: use the app's placeholder picture.
- What can be pressed keeps the size it has in Figma: Compose itself widens the touch area to 48dp. An icon with a
  meaning has a `contentDescription` from string resources; decoration has `null`.

## 3. Someone will change this code later
The developer who gets the pull request did not see you work.
Ask: **if one thing changes, is it easy to find, and is it in one place?**
- The same shape twice is one component with parameters. The screen, its bigger sections, the UI model and the previews
  are in separate files.
- Names and comments speak about the app, not about Figma's layers.

## 4. Everything visible in the design is built
Small layers are the ones that get lost, and most of them are not measured.
Ask: **is there anything in the Figma picture that is not in mine, or looks different?**
- Thin and gradient strokes, the ring and badge around a picture, every stop of a gradient, a shadow's colour, offset and
  blur (`Modifier.dropShadow` from Compose 1.9). A `glass` effect cannot be drawn, but its light edge can: a thin border
  with a see-through white gradient.
- An icon is the same drawing: outlined is not filled. Never redraw one by hand; import the file from
  design/export/assets as a vector drawable when the app does not have it.
- `gap` = `Arrangement.spacedBy`. `padding` is top, right, bottom, left. Modifier order changes the result: size, clip,
  background, border, clickable, padding. `border` draws inside the box: with `strokesInLayout`, add its width to the
  padding.
- A text gets the line height Figma gives it. Where Figma says `auto`, set none: a number that only fits this one text and
  font breaks with the next text.
- Text with `runs[]` is one text with one span per run. Figma may have replaced a missing font: never change a font size
  or spacing only to match a text width.
