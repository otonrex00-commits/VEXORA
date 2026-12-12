# VEXORA

**Challenge. Compete. Conquer.**

VEXORA is a mobile-first quick-game and social competition platform.

## Current production stack

- Static mobile-first PWA hosted on Vercel.
- Dedicated Neon Postgres project: `vexora`.
- Neon Managed Better Auth for email/password accounts and email verification.
- Vercel serverless API routes for profile and game operations.
- XP and game results are persisted in Postgres; guest progress stays on the device.

## Account and game APIs

- `GET /api/profile` — restore the signed-in player's profile.
- `PATCH /api/profile` — update display name and unique username.
- `POST /api/game-start` — issue a server-side five-question round.
- `POST /api/game-finish` — calculate the score on the server and award XP once.
- `GET /api/leaderboard` — public rankings from real profiles.

All profile and game mutation routes require a valid Neon Auth bearer token. Database credentials remain server-side in Vercel environment variables. The frontend never receives the database connection string.

## Local development

Serve the repository with a static server for the PWA shell. API routes require Vercel Functions and the configured environment variables:

- `DATABASE_URL`
- `NEON_AUTH_BASE_URL`
- `NEON_AUTH_JWKS_URL`

Do not commit secret values.

## Current limitations

- Real-time player-to-player challenges, friend graph, payments, ads, moderation and tournaments are not implemented yet.
- Global rankings populate as registered players choose usernames and complete verified rounds.
- Guest scores are local-only and are not included in global rankings.
- A real-user sign-up, email verification and cross-device session test is still required before treating account onboarding as fully acceptance-tested.
