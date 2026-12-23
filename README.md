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
- Supports Google sign-in, installable PWA behavior, optional household Telegram notifications and per-account appearance preferences.

## Getting started

Use Node.js and npm. Copy [`.env.example`](./.env.example) to `.env.local`, fill in the Supabase URL and publishable key, and apply the [migrations](./supabase/migrations/) in order.

```sh
npm ci
npm run dev
```

The admin panel and Telegram notifications are optional. Their server-only variables are listed in `.env.example` and explained in the [admin](./docs/admin-panel.md) and [Telegram](./docs/telegram.md) guides.

### Authentication setup

Enable Google in Supabase Auth and configure its Google OAuth client using the callback shown in the Supabase dashboard. Allow `http://localhost:3000/auth/callback` for local development and `https://ev-harcama-takip.vercel.app/auth/callback` for production. Use `https://ev-harcama-takip.vercel.app` as the production Site URL and browser origin. Preserve manual account linking while migrating existing anonymous households. Without Supabase configuration, Google sign-in and new households are unavailable.

## Project structure

- [`src/app/`](./src/app/) contains pages, API routes and page-specific components.
- [`src/features/`](./src/features/) groups household and expense logic, authentication, appearance, admin and Telegram. Unit tests live beside their modules.
- [`src/lib/supabase/`](./src/lib/supabase/) contains the browser, server and admin clients.
- [`public/`](./public/) contains PWA icons, the service worker and the offline page.
- [`supabase/`](./supabase/) contains database migrations and SQL tests. [`scripts/`](./scripts/) contains operational scripts.
- [`docs/`](./docs/) contains setup guides, plans, design documentation, reports and portfolio assets.

## Validation

```sh
npm test
npm run lint
npm run build
```

CI runs the same checks and tests the database migrations against a local Supabase instance. See the [testing guide](./docs/testing.md) for manual PWA, authentication and end-to-end checks.

## Scope and limitations

Shared household data relies on Supabase Auth and row-level security. Offline shared writes are outside the current PWA scope. The short `evhesap.vercel.app` address redirects to the canonical production origin so OAuth state and browser storage stay on one origin.

## Documentation

- [Product](./PRODUCT.md)
- [Brand preview](./docs/design/hesaplas/hesaplas-onizleme.png)
- [Testing](./docs/testing.md)
- [Telegram setup](./docs/telegram.md)
- [Admin access](./docs/admin-panel.md)
- [Feature roadmap](./docs/planning/feature-roadmap.md)
- [Product and technical plan](./docs/planning/product-plan.md)

## License

[MIT License](./LICENSE). Third-party material, including the agent skills under `.agents/`, remains under its own license.
