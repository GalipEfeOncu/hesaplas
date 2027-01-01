---
name: Hesaplaş
description: A calm household account where every housemate has their own colour.
colors:
  primary: "#f07551"
  primary-hover: "#f4845f"
  accent-text: "#b43a18"
  on-primary: "#2e110a"
  page: "#fbf8f6"
  surface-soft: "#f3eeeb"
  text: "#251a18"
  text-muted: "#635855"
  positive: "#24734b"
  negative: "#b42318"
  focus: "#b43a18"
  border-subtle: "#e4e0de"
  border-strong: "#bfb7b4"
  control-border: "#8d8481"
  person-1: "#99b9ea"
  person-2: "#f0c875"
  person-3: "#daa8cf"
  person-4: "#94ccb6"
  person-5: "#bdd28c"
  on-person-1: "#102245"
  on-person-2: "#442e09"
  on-person-3: "#3f1739"
  on-person-4: "#092d24"
  on-person-5: "#263613"
  dark-primary: "#ef7c5a"
  dark-primary-hover: "#f28d6e"
  dark-accent-text: "#ff9670"
  dark-on-primary: "#2e110a"
  dark-page: "#181412"
  dark-surface-soft: "#292422"
  dark-text: "#ece4e1"
  dark-text-muted: "#b6a7a4"
  dark-positive: "#74c197"
  dark-negative: "#f58b81"
  dark-focus: "#ff9670"
  dark-border-subtle: "#322c2b"
  dark-border-strong: "#544a48"
  dark-control-border: "#786d6b"
  dark-person-1: "#86aadd"
  dark-person-2: "#dfb868"
  dark-person-3: "#cc97c1"
  dark-person-4: "#82bda5"
  dark-person-5: "#adc17c"
typography:
  display:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: "clamp(2.5rem, 6.3vw, 5.4rem)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-.02em"
  title:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-.015em"
  heading:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: "1rem"
    lineHeight: 1.5
  label:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: ".9375rem"
    fontWeight: 400
  amount:
    fontFamily: '"Host Grotesk Variable", sans-serif'
    fontSize: "clamp(2.75rem, 14.4vw, 3.5rem)"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-.015em"
rounded:
  inner: "4px"
  tile: "8px"
  control: "12px"
spacing:
  page-edge: "24px"
  section-gap: "3.75rem"
  record-height: "4.5rem"
  line-height: "2.75rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 16px"
  input-field:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
  person-tile:
    backgroundColor: "{colors.person-1}"
    textColor: "{colors.on-person-1}"
    rounded: "{rounded.tile}"
---

# Design System: Hesaplaş

## Overview

**Creative North Star: "Evdekiler"**

Hesaplaş should feel light and calm: an off-white page, plenty of space, one thing to read first. The viewer's own balance is the biggest thing on the screen. Everything else is a quiet line below it.

Colour belongs to people. Each housemate has one of five soft colours, and it stays the same on every screen, so who paid and who owes can be seen before it is read. Coral belongs to the app: its logo, its main action, and what is switched on.

**Key Characteristics:**

- An off-white page without panels. Space separates the sections.
- One colour for each housemate, always next to the name.
- One large balance, then short lines.
- Small corners: 12px for controls, 8px for tiles.
- The app's own icons for its sections.

Sources: token values live in `src/features/appearance/appearance-catalog.ts`, `src/features/appearance/appearance.css`, and `src/app/globals.css`. `.impeccable/design.json` holds shadows, motion, breakpoints, and component examples. Screen-specific decisions live in `.impeccable/surfaces/`. Product rules live in [PRODUCT.md](./PRODUCT.md).

## Colors

The frontmatter holds the default light and dark palettes. `THEMES` in the appearance catalog defines all 10 presets, 5 light and 5 dark: Hesaplaş, Keten, Adaçayı, Kuzey Günü, Gül Kurusu, and their dark counterparts Hesaplaş, Karbon, Çam Ormanı, Kuzey Gecesi, Mürdüm. Each preset supplies every semantic token together. `RETIRED_THEMES` sends the id of a removed preset to the nearest one in the same mode, so a preset can only be removed together with its entry there.

**The Calm Palette Rule.** Pages, fills, and text stay close to neutral, with an OKLCH chroma under 0.025, and no page is pure white. The accent is the only real colour a preset adds: a mid tone, neither washed out nor glowing. The catalog test checks this.

### Primary

Coral fills the main action, a switched-on control, and the logo tile. Small accent text and the focus ring use the darker accent-text token. Other presets use their own accent pair.

### People

Five colours follow the order in which members joined and repeat after the fifth person. They have one set for light and one for dark presets and do not change with the preset. Former members keep their place, so nobody's colour moves when someone leaves.

**The Person Colour Rule.** A person colour marks a person and nothing else. The name or initial always stands with it.

### Neutral

The page is the background. `surface-soft` fills buttons, fields, and notices. `fill-strong` marks hover and the selected section, `surface-rail` the desktop navigation. Both are derived from the preset.

### Semantic states

Balances are neutral text with a sign and a written state; green and red do not mark them. Red is for errors and deleting, green for success. Body and placeholder text need 4.5:1 contrast; large text needs 3:1.

**The Complete Palette Rule.** Apply the selected preset's full semantic token map so previous theme values cannot leak into the next palette.

## Typography

**Default display and body font:** Host Grotesk Variable, bundled through `@fontsource-variable/host-grotesk` with Turkish support, so builds do not request Google Fonts. `FONT_OPTIONS` adds three system stacks: Sistem, Kitap, and Eş aralıklı. A stack must look different on Android too, where few fonts are installed.

Weights are 400 for reading, 500 for amounts and names, 600 for titles and the main action. The frontmatter defines the roles. A section page has a 1.75rem title, 2rem on a wide screen. Reading size sets the root to small (93.75%), standard (100%), or large (112.5%), so product type uses rem. The balance shrinks to stay on one line; other long names and amounts wrap, except the names under the balance and in “Evdeki bakiyeler”, which stay on one line and end in “…”.

**The Aligned Amount Rule.** Align comparable money values and use tabular numerals without hiding names or amounts at larger reading sizes. In a list of who pays whom, every row shares the columns of the list (`transfer-columns`), so the names, the arrows, and the amounts stand under each other.

## Layout

A phone has one column, up to 640px, with 24px at the sides (18px up to 350px wide) and a fixed bottom bar: Ev hesabı, Alışveriş, Harcama ekle, Temizlik, Özet. From 1024px the sections move to a 248px rail on the left and the page takes two columns over the whole width beside it (`--page-columns`): 280–560px for what is summed up or filled in, the rest for the list. Space on a wide screen goes to the content, never to an empty margin. Mobile has its own information order and is not a squeezed desktop.

The payer choice is one row that scrolls sideways when the names do not fit; it never takes a second line. Main actions never scroll sideways. Fixed bars respect the safe area and must not cover content.

Density is independent of font, reading size, theme, and motion:

| Density | Section gap | Record height | Line height |
| --- | --- | --- | --- |
| Comfortable | 4.5rem | 5.25rem | 3.25rem |
| Standard | 3.75rem | 4.5rem | 2.75rem |
| Compact | 2.5rem | 3.75rem | 2.25rem |

On a phone the sections of the home page stand 1.2 times the section gap apart.

Density never shrinks interactive targets below 44px or editable fields below 48px. Keep layouts legible at 320px and with five members. A truncated household name keeps its accessible name.

## Elevation & Depth

Everything on the page is flat. Only dialogs and popovers lie above it, on a light scrim, so the page stays in view beside the desktop form. Shadow values belong to the selected preset.

**The Open Page Rule.** Do not put a section in a box. A soft fill is for something to press, fill in, or answer.

## Shapes

Corners are 12px for controls, notices, and dialogs, 8px for tiles and checkboxes, 4px inside the share band. The full-screen phone form has none. Touch targets are at least 44px; main actions are 48px, 56px in the expense form.

## Components

### Buttons and fields

The main action is coral. Other actions are a soft fill without an outline. “Dönemi kapat” is outlined, because it closes something and must not look like the everyday action beside it. Fields have a soft fill, a subtle edge, and one drawn arrow for every list. `DateField` shows the numeric date over the native picker.

Keep native `:focus-visible` styling, and announce save and error status to assistive technology. Show a field error beside its field. Destructive confirmations start focus on the safe action. Keep actions reachable in short viewports, and return focus to the trigger or result.

### Section icons

`section-icons.tsx` holds drawings made for this app: a house with an equals sign, a ticked bag, a foaming bucket, a calendar with bars, a nut, and a receipt with a plus; for the settings a paint roller, two sliders, two people under a roof, a page with a clock, a ringing phone, a paper plane, and a name card. They share a 24px grid, a 1.75 stroke, and round ends. The open section gets a coral fill inside its icon. Lucide covers small general signs such as close, search, and delete.

### Brand mark

The logo pairs the H tile with Mada lettering. In shared headers the tile uses the active accent, the H uses on-accent, and the wordmark uses the text color. Phone headers show only the tile. Browser icon, app icons, and link preview keep the default coral palette. Maskable and Apple icons fill the full square so platform cropping preserves the H. [Source artwork](./docs/design/hesaplas/hesaplas-logo.svg) · [Application artwork](./public/hesaplas-wordmark.svg) · [Link preview](./public/hesaplas-paylasim.png)

### People, balances, and records

`PersonTile` shows an initial in the person's colour; the small tile in its corner shows who received a payment. “Evdeki bakiyeler” is one line of tile, name, and signed amount for each housemate; the line under its title says once what + and − mean, and a screen reader hears the state in every row. `ShareBand` divides one bar by amount and turns into rows when a name does not fit. A record is one line of tile, name, payer, number of people, amount, and date. Opening it shows the shares and the actions.

### Expense form

The amount comes first, in large type. Every field used for each entry is visible; nothing sits behind a disclosure. A phone shows it full screen with a fixed save button, a wide screen in a 520px panel at the side. Closing keeps what was entered, and the reopened form says so and offers “Baştan başla”. Equal split is the default; individual amounts appear only in that mode. Both modes list the people under each other, one row each. Mark which shares are automatic and which were edited by hand. Keep entered values when switching modes.

### Appearance controls and motion

What can be picked is a soft tile; the picked one has a 2px ring, a tick, and bolder text. Theme, font, reading size, density, and reduced motion change independently and apply live, before first paint on later visits. Always show whether a change applies to the account or this device. Details are in the [settings brief](./.impeccable/surfaces/src-app-settings-page-tsx.md).

Control color transitions are 150ms ease; the share band moves in 220ms. The reduced-motion switch removes smooth scrolling and cuts animation to .01ms. The system `prefers-reduced-motion` setting is honored separately; support both when extending components.

## Do's and Don'ts

### Do:

- **Do** give each housemate the same colour everywhere through `personClass` or `PersonTile`, from the full member list.
- **Do** keep each name, signed amount, and balance state readable without color. The state is written beside the amount or, in a list, once above it.
- **Do** show a date to fill in as numbers (26.12.2026), also when it is today.
- **Do** keep appearance choices independent and identify account or device scope explicitly.
- **Do** retain keyboard focus, readable contrast, safe areas, and reduced-motion support.

### Don't:

- **Don't** use emoji or stock icons for the sections; extend `section-icons.tsx`.
- **Don't** use corners larger than 12px, glass, decorative gradients, or boxes around sections.
- **Don't** encode owing, owed, selected, or error states with color alone.
- **Don't** mix individual colors from different curated theme presets.
- **Don't** shrink touch targets to achieve compact density or hide amounts to fit larger type.
- **Don't** present illustrative household figures as verified customer evidence or claim account synchronization succeeded when it failed.
