---
version: 1
slug: "src-app-dashboard-page-tsx"
primary_target: "src/app/dashboard/page.tsx"
related_targets: ["src/app/dashboard/activity-feed.tsx","src/app/dashboard/member-balances.tsx"]
---

# Surface brief: household dashboard

## Scope and visitor mode

Operate. This brief covers the household dashboard and its expense and payment forms. Housemates use it to read a balance and save a record quickly, often from a phone.

## Audience and job

The primary action is recording an expense. The secondary action is reviewing the proposed transfers before deciding whether to close the period. Product rules live in `PRODUCT.md`; tokens and component rules live in `DESIGN.md`.

## Direction contract

**THESIS:** Make a shared household account feel like a clear, welcoming home ledger. People should be able to see what the household recorded, who paid, who shares each cost, and what remains open without translating accounting jargon.

**OWN-WORLD:** “Sade Ortak Ev Defteri” is the single direction across `/`, `/start`, `/dashboard`, and `/settle`. Neutral surfaces create hierarchy: white and one soft neutral in light mode, charcoal-green layers in dark mode. Coral marks the primary action, green a positive balance, and red a negative balance or destructive action.

**STORY:** A housemate opens the account, sees the open expenses and each person's explicit alacaklı/borçlu state, records or edits an expense, and reviews “Kim kime ödeyecek?” before deciding whether to close the period.

**FIRST VIEWPORT:** At 390 × 844, show household identity, the personal balance, the housemates' balances, “Kim kime ödeyecek?” with “Ödeme kaydet”, and at least three records for a household of four. The fixed action bar holds “Harcama ekle”. At 1440 × 900, keep the balance card, which adds the open expense total, and the primary action in view on the left while activity scrolls on the right. Due recurring expenses and payments waiting for an answer stand above activity. “Tekrarlayanlar” appears in the activity heading once a template exists. Settings opens from the household header.

**FORM:** The focal ledger uses warm off-white in the default light theme and raised charcoal in the default dark theme. Scopes other than open activity also show each dated period closure with its record counts. A former member with an open balance stays in the list, marked “ayrıldı”. Open payments can be deleted with the same confirmation as expenses. In custom sharing, show both fixed and automatic shares and the total allocated automatically.

**FINISH:** check both themes at 390 × 844 and 1440 × 900, verify contrast and horizontal overflow, and document any authenticated route that cannot be populated safely.
