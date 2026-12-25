---
name: Hesaplaş
description: A clear shared household ledger with personal appearance preferences.
colors:
  primary: "#e96f4c"
  primary-hover: "#d85f3e"
  accent-text: "#b54627"
  on-primary: "#1a1d1b"
  page: "#f6f5f2"
  surface: "#ffffff"
  surface-raised: "#ffffff"
  surface-soft: "#f0efeb"
  ledger: "#f0efeb"
  text: "#1a1d1b"
  text-muted: "#626a64"
  positive: "#24734b"
  negative: "#b42318"
  focus: "#1e7a4e"
  border-subtle: "#e3e2dd"
  border-strong: "#b5b4ad"
  control-border: "#848a84"
  dark-primary: "#e97a5a"
  dark-primary-hover: "#d96648"
  dark-accent-text: "#f19a82"
  dark-on-primary: "#26130e"
  dark-page: "#121412"
  dark-surface: "#191b19"
  dark-surface-raised: "#202320"
  dark-surface-soft: "#252825"
  dark-ledger: "#202320"
  dark-text: "#f1f3f0"
  dark-text-muted: "#a8aea8"
  dark-positive: "#65b98a"
  dark-negative: "#f07d73"
  dark-focus: "#80cba0"
  dark-border-subtle: "#2c302c"
  dark-border-strong: "#464c47"
  dark-control-border: "#6e736e"
typography:
  display:
    fontFamily: '"Mada Variable", "Mada", sans-serif'
    fontSize: "clamp(2.5rem, 6.3vw, 5.4rem)"
    fontWeight: 750
    lineHeight: 1.02
  title:
    fontFamily: '"Mada Variable", "Mada", sans-serif'
    fontSize: "1.875rem"
    fontWeight: 750
    lineHeight: 1.15
    letterSpacing: "-.035em"
  body:
    fontFamily: '"Mada Variable", "Mada", sans-serif'
    fontSize: "1rem"
    lineHeight: 1.5
  label:
    fontFamily: '"Mada Variable", "Mada", sans-serif'
    fontSize: ".875rem"
    fontWeight: 650
  amount:
    fontFamily: '"Mada Variable", "Mada", sans-serif'
    fontSize: "clamp(1.625rem, 3vw, 2rem)"
    lineHeight: 1.2
    letterSpacing: "-.035em"
rounded:
  control: "10px"
  surface: "18px"
  sheet: "24px"
spacing:
  appearance-gap: "1.5rem"
  appearance-panel-padding: "1.375rem"
  appearance-row-padding: "1.0625rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 16px"
  input-field:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "10px 13px"
  working-surface:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.surface}"
  settings-navigation:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "12px 14px"
  activity-filter:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text}"
    padding: "6px 12px"
---

# Design System: Hesaplaş

## Overview

**Creative North Star: "Sade Ortak Ev Defteri"**

Hesaplaş should feel like a clear, shared household record: welcoming, dependable, and easy to scan while several people coordinate everyday expenses. Use familiar household language and precise money labels. Keep ledger clarity in aligned amounts, explicit alacaklı/borçlu states, and traceable expense details.

The incumbent neutral surfaces and coral default action remain the starting point. Personal appearance is an approved extension of that direction: curated palettes and independent reading preferences preserve the same semantic hierarchy and household flows. Build hierarchy with three quiet layers: room/page, working surface, and focal ledger. Avoid industrial panel motifs, rails, dense borders, decorative gradients, glass, fake testimonials, and unsupported claims.

**Key Characteristics:**

- Quiet neutral surfaces and a restrained primary accent.
- Aligned money values, explicit balance states, and readable Turkish copy.
- Rounded controls and working surfaces with spacing rather than pervasive outlines.
- Curated appearance choices that preserve ledger clarity.

Sources: token values live in `src/features/appearance/appearance-catalog.ts`, `src/features/appearance/appearance.css`, and `src/app/globals.css`. `.impeccable/design.json` holds shadows, motion, breakpoints, and component examples. Screen-specific decisions live in `.impeccable/surfaces/`. Product rules live in [PRODUCT.md](./PRODUCT.md).

## Colors

The frontmatter holds the default light and dark palettes. `THEMES` in the appearance catalog defines all 24 presets: 12 light and 12 dark. Each preset supplies every semantic token together.

### Primary

Warm coral marks the primary action in the default palettes. Small accent text uses the separate, more readable accent-text token. Other presets use their own accent pair.

### Neutral

Page, working surface, and focal ledger are separated by quiet tone. Raised surfaces are for editable controls, selected options, and popovers, not a fourth content layer. Dark presets never use a light focal card.

### Semantic states

Positive is green and negative is red, distinct from the primary action. A written label or icon always accompanies state color. Body and placeholder text need 4.5:1 contrast; large text needs 3:1.

**The Complete Palette Rule.** Apply the selected preset's full semantic token map so previous theme values cannot leak into the next palette.

## Typography

**Default display and body font:** Mada Variable, with Mada and sans-serif fallbacks. It is bundled through `@fontsource-variable/mada` with Turkish support, so builds do not request Google Fonts.

`FONT_OPTIONS` in the appearance catalog adds four system stacks: Sistem, Hümanist, Kitap, and Eş aralıklı. Their resolved family depends on the device.

### Hierarchy

The frontmatter defines the display, title, body, label, and amount roles. Product section titles range from 1.125rem to 1.5rem; supporting text is generally .8125rem to .875rem. Reading size sets the root to small (93.75%), standard (100%), or large (112.5%). Product type uses rem so it scales; large type on mobile wraps rows and long amounts.

**The Aligned Amount Rule.** Align comparable money values and use tabular numerals without hiding names or amounts at larger reading sizes.

## Layout

Use a centered work area with a maximum width of 1240px. Mobile has its own information order and is not a squeezed desktop. Never put primary actions in a horizontally scrolling group. Fixed bars respect the safe area and must not cover content.

Density is independent of font, reading size, theme, and motion:

| Density | Gap | Panel padding | Panel padding ≤560px | Row padding | Row minimum | Settings section gap |
| --- | --- | --- | --- | --- | --- | --- |
| Comfortable | 2rem | 1.75rem | 1.25rem | 1.5rem | 4.5rem | 2.5rem |
| Standard | 1.5rem | 1.375rem | 1.0625rem | 1.0625rem | 3.875rem | 2rem |
| Compact | 1rem | 1rem | .875rem | .625rem | 3rem | 1.5rem |

Density never shrinks interactive targets below 44px or editable fields below 48px. Keep layouts legible at 320px. Long names wrap; a truncated household name keeps its accessible name.

## Elevation & Depth

Prefer spacing and surface tone over outlines. Working surfaces are flat at rest. Small shadows mark selected segments; sheet shadows separate dialogs and popovers. Shadow values belong to the selected preset.

**The Quiet Surface Rule.** Keep the page, working surface, and ledger hierarchy tonal; reserve elevation for selection and overlaid controls.

## Shapes

Use gently rounded controls (10px), working surfaces (18px), and sheets (24px). Local variants such as settings previews (16px), theme tiles (11px), and pill-shaped state labels do not replace this scale. Touch targets are at least 44px; primary actions and modal controls are 48px.

## Components

### Buttons and fields

Primary actions use the accent and on-accent pair, with accent-hover on hover. Secondary actions use working surfaces with a soft hover fill. Text fields and switches use the dedicated control border near 3:1 contrast. Select and date fields use a quiet edge and a visible native indicator. Selected segments show a tonal fill and a checkmark. Decorative dividers use the subtle border.

Keep native `:focus-visible` styling, and announce save and error status to assistive technology. Show a field error beside its field. Destructive confirmations start focus on the safe action. Keep actions reachable in short viewports, and return focus to the trigger or result.

### Brand mark

The logo pairs the H tile with Mada lettering. In shared headers the tile uses the active accent, the H uses on-accent, and the wordmark uses the text color. Browser icon, app icons, and link preview keep the default coral palette. Maskable and Apple icons fill the full square so platform cropping preserves the H. [Source artwork](./docs/design/hesaplas/hesaplas-logo.svg) · [Application artwork](./public/hesaplas-wordmark.svg) · [Link preview](./public/hesaplas-paylasim.png)

### Ledger and expense forms

The top card holds the viewer's balance, then the housemates' balances stacked with written alacaklı/borçlu states and comparable amounts. Activity is one filterable feed. A record takes two lines in a narrow feed: name and amount, then date, payer, and number of people. A tap opens its shares and actions. A wide feed shows one table-like line with edit and delete always in reach.

The expense form shows every field at once; nothing used for each entry sits behind a disclosure. On phones it fills the screen in one column, with a fixed header and footer around a scrolling body. Wider screens use two columns: the expense on the left, the people on the right. Closing keeps what was entered, and the reopened form says so and offers “Baştan başla”. Equal split is the default; individual amounts appear only in that mode. Mark shares edited by hand and show the amount distributed automatically. Keep entered values when switching modes.

### Appearance controls and motion

Theme, font, reading size, density, and reduced motion change independently and apply live, before first paint on later visits. Always show whether a change applies to the account or this device. Details are in the [settings brief](./.impeccable/surfaces/src-app-settings-page-tsx.md).

Control color transitions are 150ms ease; the settings preview uses 180ms ease-out. The reduced-motion switch removes smooth scrolling and cuts animation to .01ms. The system `prefers-reduced-motion` setting is honored separately; support both when extending components.

## Do's and Don'ts

### Do:

- **Do** preserve the Sade Ortak Ev Defteri direction while applying the user's complete selected palette.
- **Do** keep each name, signed amount, and written balance state readable without color.
- **Do** align comparable currency figures and use tabular numerals.
- **Do** keep appearance choices independent and identify account or device scope explicitly.
- **Do** retain keyboard focus, readable contrast, safe areas, and reduced-motion support.

### Don't:

- **Don't** turn the interface into industrial panels, rails, glass, decorative gradients, or dense outlined regions.
- **Don't** encode owing, owed, selected, or error states with color alone.
- **Don't** mix individual colors from different curated theme presets.
- **Don't** shrink touch targets to achieve compact density or hide amounts to fit larger type.
- **Don't** present illustrative household figures as verified customer evidence or claim account synchronization succeeded when it failed.
