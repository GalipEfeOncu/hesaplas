# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who share a home or dorm room and need to coordinate shared expenses, shopping, and cleaning, mostly from a phone.

## Product Purpose

Hesaplaş lets housemates record shared expenses, understand who owes whom, and see who cleaned each area and when.

## Positioning

A shared household record for expenses and cleaning. It calculates balances from open expenses and direct payments, then reduces them to a short transfer list.

## Operating Context

- A user creates a household or joins one through its owner's invite: sent to a username, or shared as a link or code.
- An expense records the payer, amount, date, description, category, and participating members. It need not include every housemate.
- A direct payment records money that already changed hands. It can be partial and does not close the period. It cannot exceed what the sender owes or the recipient is owed.
- "Kim kime ödeyecek?" previews the transfers. A period closes only when a member confirms it, never automatically or at month end.
- Closing a period archives its open expenses and payments together. The next calculation uses only records added since.
- A member can delete an open payment or a cleaning record entered by mistake. Closed periods cannot be changed.
- A recurring expense is a monthly reminder with a day, amount, payer, and shares. When its day comes, a member checks and confirms it or skips that month. Nothing is added without that. “Her ay tekrarla” in the expense form saves a new expense and its reminder together, on the day of the expense date.
- The monthly summary shows the total, the difference from the previous month, categories, and what each person paid and their share. It follows the expense date, counts open and closed expenses, and leaves out direct payments. Former members appear in months where they have amounts.
- A month with expenses can be shared as an image: the month, number of expenses, top category, and number of cleanings. The total, and the household name with its active members, are separate switches that start off every time. Debt, balances, transfers, and who paid what never appear. The image is previewed first, made on the device, and never uploaded or stored.
- Searching the activity list covers closed periods from the start. The person filter means the payer.
- Each household has one shared shopping list. Members add, check off, and delete items. “Harcamaya çevir” opens the expense form with the checked items in the description and the category Market; the amount is typed by hand. The list holds no prices.
- The cleaning history records the area, cleaner, date, and who entered it. Members choose a preset, write a one-off area, or save an area for the household.
- An optional cleaning rota gives one listed area an order of members and a frequency in days. Any member can set it up, change, pause, or remove it. The screen states whose turn it is and when, without penalties, points, or blame.

## Capabilities and Constraints

- Expense and payment records are the source of truth. Balances and totals are derived from them, never stored as the authority. Closing a period never deletes or resets history.
- Money is stored in whole kuruş. An equal split gives leftover kuruş to the first participants one by one, so shares always add up to the total.
- With individual amounts, the expense total stays fixed. A share edited by hand stays fixed and the rest is divided among the other selected members.
- Creating, joining, and changing shared data requires a Google identity through Supabase Auth. An older anonymous session can link Google without changing its user ID.
- Leaving or being removed requires a zero open balance. An owner with housemates transfers ownership first. When the last member leaves, the household closes for good.
- Former members stay on existing records and count in balances, but cannot be added to new expenses.
- A person can belong to several households. Each browser reopens the household it showed last. “Evlerim” lists them all with the person's own balance.
- A cleaning by the member on turn passes the turn. A cleaning by someone else moves only the due date. Skipping passes the turn and keeps the date. A record older than the area's latest one, or a deleted record, does not move the rota. A member who leaves drops out of every rota.
- Days follow Istanbul time; day 29 to 31 falls on the last day of shorter months. Months from before a recurring expense was added or while it was paused are never due, and only the last three can wait. A confirmed or skipped month does not come back, even if its expense is deleted.
- When the payer or a participant of a recurring expense leaves, it stops until a member edits it.
- Checked items leave the shopping list only when their expense is saved or a member removes them. An abandoned or later deleted expense leaves them on the list, still checked. The expense is kept even if its items could not be taken off.
- Checking an item sets a state instead of toggling it, so two phones agree. The list refreshes when the screen returns to the front; changes are not saved offline. It holds up to 100 items and stays out of the activity history. Items added within two minutes reach the Telegram group in one message; checking or removing them is not announced.
- The owner can turn on payment confirmation, which starts off. While on, a payment entered by anyone but its recipient changes no balance until the recipient confirms it. It still counts toward the payment limit. The recipient can reject it, and any member can delete it. A payment to someone who left counts at once.
- While a payment waits, the period cannot close, the setting cannot be turned off, and neither side can leave or be removed. Telegram announces a payment only when it starts to count.
- A member may add one Turkish IBAN per household. Active housemates can see it, and the person who owes copies it with the amount. It never enters the household history or Telegram and is deleted when the member leaves or is removed.
- The installed app suggests phone notifications on a device where they are off, at most once a week, and never after the person turned them off there. A browser tab never suggests them; the settings can still turn them on there.
- An account opened before the logo changed on 8 December 2026 sees one note in the installed phone app about replacing the old icon. The phone keeps the icon it was installed with and the app cannot tell which one it shows, so the note says when there is nothing to do. Closing it ends it on that device; adding the app again on an iPhone can show it once more.
- A person can turn on phone notifications per device: new expenses they pay for or share, a closed period, payments and turns waiting for them, and payment reminders. Three switches cover all their homes and devices. The person who caused an event is not notified, and no text shows an amount, a description, or a note.
- Someone who is owed can send a fixed, blame-free reminder to someone who owes. A person gets at most one per household in three days, whoever sends it, and none for a debt that pending payments cover. If it cannot be delivered, the sender does not learn why.
- A linked Telegram group reads every new expense, payment, cleaning, shopping item, recurring expense, and member, and every correction, which arrives silently. At 09:00 it gets the open shopping list with that day's cleaning turns and recurring expenses, if there are any. On Sunday it also gets who owes whom and the past seven days. Messages use no emoji. Anyone in the group can ask with read-only bot commands; `/help` explains them.
- A recurring expense or a cleaning turn is announced once, on the morning of its day. Being late does not repeat it.
- Deleting an account keeps shared money records under the name “Ayrılan üye”.
- Every Google account has a unique username, separate from the name used inside a household. It is assigned from the account name and can be changed. Usernames are never listed, searched, or suggested; an invite needs the full one.
- An invite link or code lasts 7 days and can admit several people. The owner can keep several open and cancel each one. A member leaving or being removed cancels them all.
- An invite to a username lasts 7 days and admits only that account, which accepts or declines it on “Evlerim”. After a decline, the household cannot invite that account by username again until the invite expires.
- Wrong codes, unknown usernames, and taken usernames count toward one limit of 10 attempts per hour.
- The code in an invite link stays after `#`, so it never reaches server or analytics logs.
- The invite QR code carries the same link as sharing and is drawn on the device. It stays dark on white in every theme.
- Without Supabase configuration, the app opens browser-only example data already in local storage. It cannot create or join a household.
- `/deneme` shows a sample household without an account, on the same account, settlement, and summary screens. It always says “Örnek veri”, keeps its changes only in this browser until the month ends, and never reads or writes a real household. It lists its own sections and leaves out everything that needs an account.
- `/ogrenci` introduces the app to student homes and dorm rooms with features it already has; its figures are marked as examples.
- Usage is measured only as monthly counts in the admin panel, from records the app already keeps. No tracking code is added, and the counts never show a person or an expense.
- The app is an installable PWA with one codebase and no store release. Offline it shows a notice and never implies that shared data can be written.
- Layouts must fit five members without clipping or hiding names and balances. This is a layout target, not a membership limit.
- Interface changes preserve data semantics and core flows. Do not add another CSS framework or a heavy UI library.

## Brand Commitments

- Product name: Hesaplaş.
- Tagline: Ortak işler, tek yerde.
- The interface is in Turkish and uses everyday household language instead of accounting terms.

## Evidence on Hand

- The app is live and in use; setup and links are in [README.md](./README.md).
- Household names and figures on the landing page are sample content. There are no testimonials, user counts, or performance claims to cite.

## Product Principles

- Make recording a shared expense straightforward on a phone.
- Keep payer, participants, and amounts understandable to the whole household.
- Let the household decide when to calculate and close a period.
- The app records payments; it never moves money.
