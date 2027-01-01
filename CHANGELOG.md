# Changelog

Notable changes to Hesaplaş, newest first. Versions follow [semantic versioning](https://semver.org/): a major version asks existing users to do something or takes away their records or a core task, a minor version adds features, clearly renews the screens or drops a minor extra, and a patch version only fixes problems.

If you run your own copy, apply every new file in [`supabase/migrations/`](./supabase/migrations/) when you update.

## [2.1.0] - 2027-01-01

Ten calmer palettes that are easier on the eyes, and simpler theme settings.

### Changed

- Ten calmer palettes, five light and five dark, replace the earlier 24. Pages and text stay close to neutral and the colour is kept for buttons and highlights. If you used a palette that is gone, you get the nearest one automatically.
- The default light theme has an off-white page instead of pure white, and text in the default dark theme and Karbon is slightly softer.
- The theme settings show all palettes at once in a light and a dark group, and the preview includes a button in the accent colour.

### Removed

- Theme search, filters and favourites, which ten palettes do not need, and the “Hümanist” font, which looked the same as “Sistem” on Android.

## [2.0.0] - 2027-01-01

Hesaplaş moves to a new address, so everyone signs in once more.

### Changed

- Hesaplaş has a new address: [hesaplas-app.vercel.app](https://hesaplas-app.vercel.app/). The earlier addresses lead there. Sign in with Google again; your records stay. If the app is on your home screen, remove it and add it again from the new address, then turn phone notifications on again. A note in the app shows the steps once, in place of the one about the old logo.
- The daily Telegram reminder and the Sunday summary arrive at 11:30 instead of 09:00. If you run your own copy, schedule the `telegram-daily` job again; see the [Telegram guide](./docs/telegram.md).
- The expense form lists the people who share under each other for an equal split too, as it does for individual amounts.

### Fixed

- The confirmation on the home page, such as “Harcama eklendi.”, disappears after a few seconds instead of staying until the next action.

## [1.3.0] - 2026-12-27

The Telegram group follows the whole household, with a morning reminder, a weekly summary and commands.

### Added

- The Telegram group also hears about cleanings and whose turn is next, items added to the shopping list, new recurring expenses, and new members.
- Every morning at 09:00 the group is reminded of what to buy, that day's cleaning turns, and recurring expenses that fall due. On Sunday the message also shows who owes whom and the past seven days. If you run your own copy, this needs one more Cron job, and the webhook script lists the commands in Telegram; see the [Telegram guide](./docs/telegram.md).
- Bot commands answer in the group: `/borc`, `/liste`, `/temizlik`, `/giderler`, `/ozet`, and `/help`.

### Changed

- Telegram messages have a title and one fact per line. A payment says who paid whom and how much, and a closed period lists what is left to pay. Edits and deletions arrive silently.
- Only the installed app suggests phone notifications. In a browser tab the question no longer appears; notifications can still be turned on in the settings.

## [1.2.1] - 2026-12-27

Safer invites, and no lost changes when two people work at once.

### Added

- People who installed the app before the logo changed see a note, once, about replacing the old icon on their home screen.

### Changed

- A change is no longer overwritten when two people work at once. Saving an expense or a cleaning rota that a housemate changed after you opened it, or closing a period whose balances have moved since, is refused with an explanation.

### Fixed

- A username invite no longer stays valid after its owner joins another way. Someone removed from a home could use it to come back.
- A closed period records the same payments that the screen showed, also when several people owe or are owed the same amount.
- An equally split expense opens as an equal split again when the amount does not divide evenly.
- A period closed just after midnight is listed under the right month and year.
- The list of past records updates when a housemate closes the period while it is open.

## [1.2.0] - 2026-12-27

A new look, with balances first.

### Added

- "Her ay tekrarla" in the expense form saves an expense and its monthly reminder together.
- The household account suggests phone notifications on a device where they are off, at most once a week.

### Changed

- The household account, expense form, settlement page, settings and public pages share a new design.
- Housemates' balances sit at the top. Each record is a short row that opens to show its shares and actions.
- The expense form shows every field at once, so the category is no longer hidden.
- Who pays whom is lined up in columns, and wide screens use their full width.
- "Evdeki bakiyeler" shows each housemate in their own colour, with the name on one line. What + and − mean is written once above the list.
- On a phone, one line under your balance says who pays you or whom you pay, in place of the coloured band that repeated the amount.

### Fixed

- Long names and large balances are no longer cut off.

## [1.1.0] - 2026-12-26

Shopping, recurring expenses, phone notifications and a sample household.

### Added

- Shared shopping list. Checked items can be turned into an expense.
- Monthly recurring expenses that a member confirms or skips when the day comes.
- Monthly summary by category and person, and a month card that can be shared as an image.
- Phone notifications, and payment reminders limited to one per person and household in three days.
- IBAN sharing with housemates, and optional confirmation of payments by the recipient.
- Cleaning rotas that show whose turn it is.
- Activity search by description, payer and category.
- QR codes for household invites.
- A [sample household](https://ev-harcama-takip.vercel.app/deneme) that works without an account, and a page for [student homes](https://ev-harcama-takip.vercel.app/ogrenci).
- Monthly usage ratios in the admin panel.

### Fixed

- Opening a household with sample data no longer causes a hydration error.

## [1.0.0] - 2026-12-25

Members manage their own households and accounts.

### Added

- Leaving a household, removing members, renaming it and transferring ownership.
- A list of all your households with your balance in each.
- Invite links and codes that expire after seven days, and invites sent to a username.
- Account deletion that keeps shared money records under a neutral name.
- Deletion of open payments and cleaning records entered by mistake.
- Telegram messages for edited and deleted expenses.
- Privacy, error and not found pages.
- MIT license.

### Changed

- Invites replace the permanent household code. Old codes no longer work.
- Expenses and shares are written only through checked database functions.

### Fixed

- A former member with an open balance no longer breaks the household account.
- Saving again after a lost connection no longer creates a duplicate.

### Security

- Next.js and other dependencies with known vulnerabilities were updated.

## [0.3.0] - 2026-12-09

Ev Hesap becomes Hesaplaş.

### Added

- Shared cleaning log with preset and custom areas.
- Arithmetic in amount fields.

### Changed

- New name, logo and wordmark.
- Smoother phone and desktop layouts, and faster household loading.

## [0.2.0] - 2026-11-21

Telegram notifications, household history and personal themes.

### Added

- Expense and payment notifications in a household's Telegram group.
- A history of changes for each household.
- Appearance preferences for each account.
- Vercel Web Analytics.

### Fixed

- Google sessions persist on phones.
- The expense total stays the same while shares are adjusted.

## [0.1.0] - 2026-09-24

First version.

### Added

- Households with shared expenses, equal or custom shares, and balances.
- Settlement periods with a short list of who pays whom, and partial payments.
- Google sign-in, with household data limited to its members.
- Installable app with an offline page.
- Admin panel.

[2.1.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v1.3.0...v2.0.0
[1.3.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/GalipEfeOncu/hesaplas/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v0.3.0...v1.0.0
[0.3.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/GalipEfeOncu/hesaplas/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/GalipEfeOncu/hesaplas/releases/tag/v0.1.0
