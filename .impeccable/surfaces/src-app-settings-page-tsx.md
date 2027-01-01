---
version: 1
slug: "src-app-settings-page-tsx"
primary_target: "src/app/settings/page.tsx"
related_targets: ["src/app/layout.tsx", "src/app/dashboard/page.tsx", "src/app/settle/page.tsx"]
---

# Settings surface

Operate mode. Personal appearance and household administration live on one dedicated page.

## Preference behavior

- Theme, font, reading size, density, and reduced motion form one appearance record.
- Signed-in choices are saved to the account in `user_preferences`, with a per-user local cache and queued writes. Guests keep them in the browser.
- A device override applies a separate local record without changing the account. Returning to account scope removes it.
- Caches are isolated by user. Returning to an account on the same device restores its override and pending choices.
- “Cihaz temasını izle” is the default and follows the system between the two default palettes.
- Undo and reset act on the current scope.

## Direction contract

**THESIS:** Give personal preferences and household administration a readable home so the ledger header can focus on the household.

**OWN-WORLD:** Inherit the Hesaplaş system in `DESIGN.md`. Curated themes change the complete semantic palette coherently.

**STORY:** A housemate finds appearance, sees an illustrative ledger preview, selects a harmonious palette independently of font and density, and understands whether changes apply to the account or this device. Household invites, membership, and account deletion live in their own sections. Switching households happens on `/homes`. Actions that are hard to undo ask for confirmation and state their effect.

**FIRST VIEWPORT:** The page keeps the navigation of the app, so the way back to the household is the same as everywhere. Desktop adds persistent section navigation; from 1500px the ledger preview stays in view beside the appearance controls, and people and account take two columns. Without a household the frame has no sections. Mobile opens one detail view with its own main heading. The back action restores focus to the originating section. Reading size appears early, and all palettes are in view.

**FORM:** Themes are presets; there is no arbitrary color editor. The ten palettes stand in two groups, light and dark; each light palette faces its dark counterpart on a phone. Ten need no search, filters, or favorites. The preview includes the main action, because that is where a palette shows its accent. The Arayüz section shows a live sample list so density changes are visible. Apply changes live, and show loading, saving, saved, and error states with retry.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
