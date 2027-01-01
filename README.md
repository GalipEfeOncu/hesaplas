# Hesaplaş

*Ortak işler, tek yerde.*

![Hesaplaş logo and tagline](./docs/design/hesaplas/hesaplas-onizleme.png)

[![Quality](https://github.com/GalipEfeOncu/hesaplas/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/GalipEfeOncu/hesaplas/actions/workflows/quality.yml)
[![Release](https://img.shields.io/github/v/release/GalipEfeOncu/hesaplas)](https://github.com/GalipEfeOncu/hesaplas/releases)

A mobile-first progressive web app for housemates to record shared expenses, shopping and cleaning, see who owes whom and close out a settlement period.

**Status:** Live PWA · in active use · **Stack:** Next.js · TypeScript · Supabase Auth and PostgreSQL

**[Open Hesaplaş](https://hesaplas-app.vercel.app/)** (the interface is in Turkish) or [try the sample household](https://hesaplas-app.vercel.app/deneme) without an account.

## What it does

- **Expenses:** splits an expense equally or by individual amounts, and reminds the household of monthly ones.
- **Settling up:** reduces open balances to a short list of who pays whom, supports partial payments and optional confirmation by the recipient, and archives the period when it is closed.
- **Shopping and cleaning:** keeps a shared shopping list that can become an expense, a cleaning history and optional cleaning rotas.
- **Monthly summary:** shows totals by category and person, and makes a shareable image without names or amounts by default.
- **Households:** invites people by link, code, QR code or username, and lets a person belong to several households.
- **Notifications:** sends optional phone notifications. A household's Telegram group can get every new record, a morning reminder, a weekly summary, and answers to bot commands.
- **Accounts:** uses Google sign-in, saves appearance preferences and lets people delete their own account.

The [changelog](./CHANGELOG.md) lists what changed in each version.

## Getting started

Use Node.js and npm. Copy [`.env.example`](./.env.example) to `.env.local`, fill in the Supabase URL and publishable key, and apply the [migrations](./supabase/migrations/) in order.

```sh
npm ci
npm run dev
```

The admin panel, phone notifications and Telegram notifications are optional. Their variables are listed in `.env.example` and explained in the [admin](./docs/admin-panel.md), [phone notification](./docs/bildirimler.md) and [Telegram](./docs/telegram.md) guides.

### Authentication setup

1. Enable Google in Supabase Auth and create a Google OAuth client with the callback shown in the Supabase dashboard.
2. Set the production Site URL to `https://hesaplas-app.vercel.app`.
3. Allow `http://localhost:3000/auth/callback` for local development and `https://hesaplas-app.vercel.app/auth/callback` for production as redirect URLs.
4. Keep manual account linking enabled so older anonymous sessions can link Google.

Without Supabase configuration, Google sign-in and new households are unavailable. The earlier addresses, `ev-harcama-takip.vercel.app` and `evhesap.vercel.app`, redirect to the production address so that OAuth state and browser storage stay on one origin.

## Project structure

- [`src/app/`](./src/app/): pages, API routes, and page-specific components.
- [`src/features/`](./src/features/): household, recurring expense, shopping, cleaning, authentication, appearance, admin, push notification, and Telegram logic, with unit tests beside the modules.
- [`src/lib/supabase/`](./src/lib/supabase/): browser, server, and admin clients.
- [`public/`](./public/): PWA icons, service worker, and offline page.
- [`supabase/`](./supabase/): migrations and SQL tests.
- [`scripts/`](./scripts/): operational scripts.

## Validation

```sh
npm test
npm run lint
npm run build
```

CI runs the same checks and the browser flows, and tests the migrations against a temporary local Supabase instance. The [testing guide](./docs/testing.md) covers end-to-end, database, and manual checks.

## Scope and limitations

Row-level security limits household data to its members. The [privacy page](https://hesaplas-app.vercel.app/gizlilik) lists what is stored. Shared data cannot be written offline.

## Documentation

- [Product](./PRODUCT.md) and [design system](./DESIGN.md)
- [Testing](./docs/testing.md)
- [Phone notifications](./docs/bildirimler.md) (Turkish)
- [Telegram setup](./docs/telegram.md)
- [Admin panel](./docs/admin-panel.md)
- [Plan and out-of-scope decisions](./docs/planning/ek-ozellikler.md) (Turkish)
- [Changelog](./CHANGELOG.md)
- [Security policy](./SECURITY.md)

## License

[MIT License](./LICENSE). Third-party material, including the agent skills under `.claude/skills/`, remains under its own license.
