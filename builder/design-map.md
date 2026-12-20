# Mobil Care design map (Figma → Compose) — TEMPORARY, for the PoC

Draft, 2026-12-13. Lives in ship-faster/drafts, NOT in the Mobil Care repo yet.
Sources: Figma read (1 screen "Discount Reward" + Design System search), and
mobil_care_2 `common/.../ui/theme/` (Color.kt, Dimens.kt, Typography.kt, Shape.kt).

## Rules for Claude
1. Look the Figma value up here. Use the code name, never a raw value.
2. Value not in this file → do NOT round to the nearest. Write `// DESIGN_GAP: <value>`
   and list it in the report. The developer decides.
3. Prefer a theme slot (`MaterialTheme.colors.primary`) over a raw palette constant.
4. Material 2 only (`androidx.compose.material`). No `colorScheme`.
5. Before adding padding around a shared component, read section 5: many already have it.

## 1. Colors

| Figma name | Hex | Code (use this) | Status |
|---|---|---|---|
| Mobil blue | #0045A1 | `MaterialTheme.colors.primary` (`ToreBay`) | ✅ |
| White / Flowkit/White | #FFFFFF | `MaterialTheme.colors.surface` / `White` | ✅ |
| Blue 60% | #6B92C9 | `BlueGray` | ✅ |
| Blue 70% | #5486C2 | — (near: `SteelBlue` #5985C1) | ❌ DESIGN_GAP |
| Black 5% | #F1F1F2 | `LightGray` | ✅ |
| Black 10% | #E6E7E8 | `DarkGray` | ✅ |
| Black 50% | #939598 | `OsloGray` | ✅ |
| Mobil Grey | #5A5A5A | `Scorpion` | ✅ |
| ui-pending | #F2AC33 | `NeonCarrot` | ✅ |
| Support button red | #FF0004 | `MaterialTheme.colors.secondary` (`Mobil_Red`) | ✅ |
| Gold star gradient | #F3B14E → #FFCE51 | — | ❌ DESIGN_GAP |
| White 20% | #FFFFFF33 | — | ❌ DESIGN_GAP |

Not checked yet: the Design System's `Semantic Variables` (Text/Heading, Border, Icons…).
Their values could not be read (needs a layer selected in Figma desktop).

Code problems found (for the refactor later, do not fix now):
- Same value, two names: `Mobil_Red` = `Error` (#FF0004); `Black_10` = `Black_20` (0x1A000000).
- Near duplicates: `Success` #00A14D vs `MountainMeadow` #17A150.
- `colors.error` is `Flamingo` (orange), not red.

## 2. Spacing (dp) — `MaterialTheme.dimens.X`

| Figma px | Space between items | Inner padding |
|---|---|---|
| 1 | `spaceBetweenItemsXXXSmall` | — |
| 2 | `spaceBetweenItemsXXSmall` | `innerPaddingXXSmall` |
| 4 | `spaceBetweenItemsXSmall` | `innerPaddingXSmall` |
| 6 | `spaceBetweenItemsSmall` | `innerPaddingSmall` |
| 8 | `spaceBetweenItemsMedium` (= `Default`) | `innerPaddingMedium` (= `Default`) |
| 10 | — | `innerPaddingLarge` |
| 12 | `spaceBetweenItemsLarge` | `innerPaddingXLarge` |
| 16 | `spaceBetweenItemsXLarge` | `innerPaddingXXLarge` |
| 18 | — | `innerPaddingXXXLarge` |
| 20 | `spaceBetweenItemsXXLarge` | `innerPaddingXXXXLarge` |
| 24 | `spaceBetweenItemsXXXLarge` | — |
| 28 | `spaceBetweenItemsXXXXLarge` | — |
| 30 | `spaceBetweenItemsXXXXXLarge` | `innerPaddingXXXXXLarge` |
| 34 | `spaceBetweenItemsXXXXXXLarge` | — |
| 46 | `spaceBetweenItemsXXXXXXXLarge` | — |
| 62 | — | — ❌ DESIGN_GAP |

Inner padding 4/6/8/12 and the two `Default`s come from the external `core-compose` 2.0.4
library (read from its compiled code, 2026-12-13). Also there: screen guide 8/12/16/20/24
(`screenGuideXSmall`…`XLarge`, Mobil Care default = `screenGuideLarge` 20), borders 0.5/1/2.
Watch out: the same number has two names (12 = `spaceBetweenItemsLarge` = `innerPaddingXLarge`).
Use "space between" for gaps between items, "inner padding" for padding inside a box.

Icon sizes: 12…80 have names (`iconSizeXXXXXSmall` 12 … `iconSizeXXXXXLarge` 80) in Dimens.kt.
Button height 50 = `buttonHeight`. Text field height 52 = `textFieldHeight`.

## 3. Text — `MaterialTheme.typography.X` (fonts swap EN/AR automatically)

| Figma size | Weight | Code | Status |
|---|---|---|---|
| 10 | Regular | `overline` | ✅ |
| 12 | Regular | `caption` | ✅ |
| 14 | Regular | `body2` | ✅ |
| 16 | Medium | `body1` | ✅ |
| 16 | Bold | `subtitle2` | ✅ |
| 16 | SemiBold (W600) | `button` | ✅ |
| 18 | any | — | ❌ DESIGN_GAP |
| 20 | any | — | ❌ DESIGN_GAP |
| 22 | Medium | `subtitle1` | ✅ |
| 24 | Bold | `h6` | ✅ |
| 28 | Bold | `h5` | ✅ |
| 30 | any | — | ❌ DESIGN_GAP |
| 32 / 36 / 44 / 56 | Bold | `h4` / `h3` / `h2` / `h1` | ✅ |
| 64 | any | — | ❌ DESIGN_GAP |

Other weight for a mapped size → use the style + `.copy(fontWeight = …)`.
Default text colors are baked into some styles (h1–subtitle2 = primary, body1 = onSecondary/white).
Always set the color the design asks for.
Figma fonts: `Univers Next Arabic`, `EMprint`. Code font files: `english_*`, `arabic_*`
(not checked that they are the same fonts).

## 4. Corner radius — `MaterialTheme.shapes.X`

| Figma radius | Code |
|---|---|
| 4 | `xxxxSmall` |
| 6 | `xxxSmall` |
| 8 | `xxSmall` |
| 10 | `small` (= `xSmall`) |
| 12 | `medium` |
| 16 | `mediumPlus` |
| 20 | `large` |
| 24 / 26 | — ❌ DESIGN_GAP |
| 50 | `xLarge` |
| 999 (pill) | `CircleShape` |
Top-only / bottom-only variants exist (`topCornersMedium`, `bottomCornersLarge`, `bottomSheet`…).

## 5. Shared components (`common/.../ui/compose_views/`) — built-in spacing

| Figma component | Code | Built in (don't add again) |
|---|---|---|
| Button Arabic / English | `MobilBaseButton` | full width, min height 50, pill shape, horizontal padding 10, centered |
| Outline button | `MobilBorderButton` | not read yet |
| Button at screen bottom | `ScreenBottomActionButton`, `MobilButtonWithBottomSpacing` | bottom spacing included |
| Input Field Arabic / English | `textfield/BaseTextField` | not read yet |
| Back-Button | `BackButton` | not read yet |
| Screen title / header | `ScreenTitle`, `ScreenHeader`, `ScreenSubTitle` | not read yet |
| Dialog | `dialogs/`, `MessageDialog`, `DialogHeader` | not read yet |
| Bottom sheet | `BottomSheetRoundedContainer`, `BottomSheetHeader` | not read yet |
| Empty state | `ComposeEmptyPlaceHolder` | not read yet |
| Spacers / dividers | `VerticalSpacer`, `HorizontalSpacer`, `HorizontalDivider` | — |
| Card, Main card, Offer Card, RadioButton, Switch, Plate number | ? | not found yet |

## Open items before the PoC
- [ ] Read built-in padding of the "not read yet" components used by the test screen.
- [ ] Pick the test screen (not built yet in code).
