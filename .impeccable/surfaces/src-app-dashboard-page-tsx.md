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

Housemates who need to record shared costs and quickly understand the current open account. The primary action is recording an expense; the secondary action is reviewing a proposed transfer list before choosing to close the period.

## Content and constraints

Use the existing product data, labels, and Turkish copy. Demonstration values must stay clearly illustrative. Keep each expense's payer, participants, date, description, category, and amount understandable. Preserve the local-storage fallback and Supabase behavior. Never imply that settlement happens automatically or at month end.

Design density must remain clear for the user's four-person household and fit five members without clipping or hiding balances; do not introduce a backend membership limit.

## Direction contract

**THESIS:** Make a shared household account feel like a clear, welcoming home ledger. People should be able to see what the household recorded, who paid, who shares each cost, and what remains open without translating accounting jargon.

**OWN-WORLD:** “Sade Ortak Ev Defteri” is the single direction across `/`, `/start`, `/dashboard`, and `/settle`. Let neutral surfaces create hierarchy: white and one soft neutral in light mode; charcoal-green layers only in dark mode. Never use a light paper or cream focal card in dark mode. Use Mada, tabular amounts, code-native house marks, quiet tonal separation, and one coral action color. Green is reserved for positive state; standard red is reserved for destructive state and always carries a written label or icon.

**STORY:** A housemate opens the household account, sees the open expenses and each person's explicit alacaklı/borçlu state, records or edits an expense, and reviews “Kim kime ödeyecek?” before deciding whether to move the open records into history. The app never sends money or closes a period automatically.

**FIRST VIEWPORT:** At 390 × 844, show household identity, personal balance, open expense total, and the start of activity. The fixed action bar holds “Harcama ekle”. Link to all member balances before activity and place direct payment recording near the payment summary. At 1440 × 900, show the summary, primary action, and member balances on the left and activity on the right. Settings opens from the household header.

**FORM:** Use three quiet layers for page, working surface, and focal ledger. The focal ledger uses warm off-white in the default light theme and raised charcoal in the default dark theme. Preserve a fixed expense total in custom sharing. Each manually changed share remains fixed and the rest of the total is distributed among the automatic shares. Show both types and the total allocated automatically.

**FUNCTION:** Preserve create/join, local-storage prototype behavior, Supabase, expense CRUD, equal and custom shares, direct payments, and manual settlement. Keep payer, participants, date, category, amounts, and signed member states precise. Non-open activity scopes also show each dated period closure with its included record counts. All sample data stays clearly illustrative.

**FINISH:** check both themes at 390 × 844 and 1440 × 900, verify contrast and horizontal overflow, and document any authenticated route that cannot be populated safely.
