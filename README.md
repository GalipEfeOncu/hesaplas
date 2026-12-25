# Hesaplaş

*Ortak işler, tek yerde.*

![Hesaplaş logo and tagline](./docs/design/hesaplas/hesaplas-onizleme.png)

[![Quality](https://github.com/GalipEfeOncu/hesaplas/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/GalipEfeOncu/hesaplas/actions/workflows/quality.yml)

A mobile-first progressive web app for housemates to record shared expenses and cleaning, see who owes whom and close out a settlement period.

**Status:** Live PWA · in active use · **Stack:** Next.js · TypeScript · Supabase Auth and PostgreSQL

**[Open Hesaplaş](https://ev-harcama-takip.vercel.app/)** (the interface is in Turkish)

## What it does

- Creates households with invitation codes and records expenses, member shares and direct repayments.
- Splits an expense equally or by individual amounts, and supports partial repayments without closing the period.
- Reduces open balances to a short list of who pays whom, and archives expenses and repayments together when a period is closed.
- Records who cleaned each area and when, with presets, one-off entries and reusable areas shared by each household.
- Lets members leave, and owners rename the household, remove members or transfer ownership.
- Supports Google sign-in, installable PWA behavior, optional phone and household Telegram notifications and per-account appearance preferences.

## Getting started

Use Node.js and npm. Copy [`.env.example`](./.env.example) to `.env.local`, fill in the Supabase URL and publishable key, and apply the [migrations](./supabase/migrations/) in order.

```sh
npm ci
npm run dev
```

The admin panel, phone notifications and Telegram notifications are optional. Their variables are listed in `.env.example` and explained in the [admin](./docs/admin-panel.md), [phone notification](./docs/bildirimler.md) and [Telegram](./docs/telegram.md) guides.

### Authentication setup

1. Enable Google in Supabase Auth and create a Google OAuth client with the callback shown in the Supabase dashboard.
2. Set the production Site URL to `https://ev-harcama-takip.vercel.app`.
3. Allow `http://localhost:3000/auth/callback` for local development and `https://ev-harcama-takip.vercel.app/auth/callback` for production as redirect URLs.
4. Keep manual account linking enabled so older anonymous sessions can link Google.

Without Supabase configuration, Google sign-in and new households are unavailable. `evhesap.vercel.app` redirects to the production address so that OAuth state and browser storage stay on one origin.

## Project structure

- [`src/app/`](./src/app/): pages, API routes, and page-specific components.
- [`src/features/`](./src/features/): household, cleaning, authentication, appearance, admin, push notification, and Telegram logic, with unit tests beside the modules.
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

Row-level security limits household data to its members. The [privacy page](https://ev-harcama-takip.vercel.app/gizlilik) lists what is stored. Shared data cannot be written offline.

## Documentation

- [Product](./PRODUCT.md) and [design system](./DESIGN.md)
- [Testing](./docs/testing.md)
- [Phone notifications](./docs/bildirimler.md) (Turkish)
- [Telegram setup](./docs/telegram.md)
- [Admin panel](./docs/admin-panel.md)
- [Planned features](./docs/planning/ek-ozellikler.md) (Turkish, not implemented)

## License

[MIT License](./LICENSE). Third-party material, including the agent skills under `.claude/skills/`, remains under its own license.
