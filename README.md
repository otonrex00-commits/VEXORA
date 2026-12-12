# VEXORA

**Challenge. Compete. Conquer.**

VEXORA is a mobile-first, account-based quick-game competition platform.

## Production stack

- Vercel-hosted responsive web app and installable PWA.
- Dedicated Neon Postgres database.
- Neon Managed Auth with email/password registration and email verification.
- Server-side game rounds, scoring and XP.
- Server-side social graph, challenges, daily challenges, achievements, groups and notifications.
- Paystack checkout and webhook handlers are implemented but remain disabled until merchant credentials and a priced product catalogue are configured.

## Player experience

- Login-first experience. There is no guest scoring path.
- Five game modes: trivia, math sprint, word scramble, true/false and emoji decode.
- Twenty curated questions per game mode; each round selects five.
- Server-verified scores, XP, levels, best score and activity streaks.
- Public global leaderboard using registered profiles and verified scores.
- Searchable player profiles and friend requests.
- Accepted-friend 1v1 asynchronous challenges with verified match results.
- Groups with invite codes and membership.
- Daily challenge with one-time XP reward.
- Achievements with server-awarded XP.
- Player notifications and referral links with one-time XP rewards.
- Sponsored challenge campaigns can be managed through the protected sponsor API and appear only when a real campaign is active.

## API routes

- `GET/PATCH /api/profile` — restore and update the authenticated player profile.
- `POST /api/game-start` — issue a server-side five-question round.
- `POST /api/game-finish` — score the round on the server and award XP once.
- `GET /api/leaderboard` — public rankings from registered players.
- `GET /api/daily` — today's challenge and completion state.
- `GET/POST /api/social` — player search, friendships, groups, 1v1 challenges, notifications and referrals.
- `GET/POST /api/billing` — catalogue, checkout and server-side payment verification.
- `POST /api/paystack-webhook` — signed Paystack payment events.
- `GET/POST /api/sponsors` — active campaigns and admin campaign creation.

All account and mutation routes verify the Neon Auth bearer token. Database credentials and payment secret keys stay server-side. The browser never receives a database or payment secret.

## Environment variables

Required for the current account/game/social services:

- `DATABASE_URL`
- `NEON_AUTH_BASE_URL`
- `NEON_AUTH_JWKS_URL`

Commerce and campaign administration:

- `PAYSTACK_SECRET_KEY`
- `PAYSTACK_WEBHOOK_SECRET`
- `VEXORA_ADMIN_USER_IDS` (comma-separated Neon Auth user IDs allowed to create sponsor campaigns)

Do not commit secret values.

## Database migrations

Apply in order:

1. `migrations/202612120001_initial_schema.sql`
2. `migrations/202612120002_social_and_monetization.sql`

The production Neon database has these schema changes applied.

## Launch limitations

- Live payments require the owner's Paystack merchant keys and approved live account. The product catalogue intentionally has no invented prices and remains inactive until configured.
- Advertising requires a publisher account, approval and placement identifiers; no fake ad units are displayed.
- Sponsored challenges appear only when an authorized administrator creates a real campaign and a sponsor funds it.
- Real-user registration, verification email delivery, cross-device session restoration, friend requests and 1v1 match completion still require end-to-end acceptance tests with two real player accounts.
- Real-time synchronous multiplayer and advanced tournaments were deferred from the initial build scope.

## Local development

Serve the PWA shell with a static server. API routes require Vercel Functions and the environment variables above. Never expose the database URL or Paystack secret in client-side code.
