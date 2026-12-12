-- VEXORA account and game progress schema for Neon Managed Auth.
-- The Neon Auth provider owns neon_auth."user"; this migration only creates app data.
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  username text UNIQUE,
  display_name text NOT NULL DEFAULT 'Player',
  avatar_url text,
  xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  rounds_played integer NOT NULL DEFAULT 0 CHECK (rounds_played >= 0),
  best_score integer NOT NULL DEFAULT 0 CHECK (best_score BETWEEN 0 AND 5),
  streak integer NOT NULL DEFAULT 0 CHECK (streak >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.game_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  game_type text NOT NULL CHECK (game_type IN ('trivia','math','words','truefalse','emoji')),
  questions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '20 minutes')
);
CREATE TABLE IF NOT EXISTS public.game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL UNIQUE REFERENCES public.game_rounds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  game_type text NOT NULL,
  questions_count integer NOT NULL CHECK (questions_count = 5),
  correct_count integer NOT NULL CHECK (correct_count BETWEEN 0 AND 5),
  xp_earned integer NOT NULL CHECK (xp_earned >= 0),
  duration_ms integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_sessions_user_created_idx ON public.game_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS game_rounds_user_expiry_idx ON public.game_rounds(user_id, expires_at);
