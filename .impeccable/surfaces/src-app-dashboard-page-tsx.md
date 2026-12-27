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

**OWN-WORLD:** “Evdekiler” is the single direction across the app: a white page, one large balance, and a colour for each housemate. Tokens and components are in `DESIGN.md`.

**STORY:** A housemate opens the account, sees the open expenses and each person's explicit alacaklı/borçlu state, records or edits an expense, and reviews “Kim kime ödeyecek?” before deciding whether to close the period.

**FIRST VIEWPORT:** At 390 × 844, show the household, the viewer's balance as the largest thing on the screen, one line that names who pays them or whom they pay (the number of people when there are several), “Kim kime ödeyecek?” with “Ödeme kaydet”, the housemates' balances, and the start of the records. “Harcama ekle” is in the middle of the bottom bar. At 1440 × 900, the sections stand in a rail on the left; the balance, “Harcama ekle”, the housemates' balances, and the transfers fill the first column and the records the second. Payments waiting for an answer and due recurring expenses stand above the balances on a phone and above the records on a wide screen. An icon button in the heading of the records opens the recurring expenses once one exists. Settings opens from the household header, on a wide screen from the rail.

**FORM:** The viewer's own balance is not repeated in the list of balances. A phone chooses the period from one list, a wide screen from a row of choices. Scopes other than open activity also show each dated period closure with its record counts. A former member with an open balance stays in the list, marked “ayrıldı”. Open payments can be deleted with the same confirmation as expenses. In the expense form the date is always a number, and “Kim ödedi?” is one row that scrolls sideways when the names do not fit. In custom sharing, show which shares are automatic and what is left to distribute.

**FINISH:** check both themes at 390 × 844 and 1440 × 900, verify contrast and horizontal overflow, and document any authenticated route that cannot be populated safely.
