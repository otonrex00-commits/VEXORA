-- VEXORA social, progression and commerce extension.
-- Applied to the dedicated VEXORA Neon database.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code text UNIQUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_active_date date;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS current_streak integer NOT NULL DEFAULT 0 CHECK(current_streak>=0);

CREATE TABLE IF NOT EXISTS public.friendships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requester_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 addressee_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','blocked')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(requester_id<>addressee_id),UNIQUE(requester_id,addressee_id)
);
CREATE INDEX IF NOT EXISTS friendships_addressee_status_idx ON public.friendships(addressee_id,status);
CREATE TABLE IF NOT EXISTS public.player_groups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(char_length(name) BETWEEN 3 AND 40),
 description text NOT NULL DEFAULT '',invite_code text NOT NULL UNIQUE,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.group_members (
 group_id uuid NOT NULL REFERENCES public.player_groups(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 role text NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','member')),
 joined_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(group_id,user_id)
);
CREATE INDEX IF NOT EXISTS group_members_user_idx ON public.group_members(user_id);
CREATE TABLE IF NOT EXISTS public.player_challenges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 challenger_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 opponent_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 game_type text NOT NULL CHECK(game_type IN ('trivia','math','words','truefalse','emoji')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','completed','expired')),
 challenger_score integer CHECK(challenger_score BETWEEN 0 AND 5),
 opponent_score integer CHECK(opponent_score BETWEEN 0 AND 5),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '48 hours',
 created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,
 CHECK(challenger_id<>opponent_id)
);
CREATE INDEX IF NOT EXISTS player_challenges_opponent_status_idx ON public.player_challenges(opponent_id,status);
CREATE INDEX IF NOT EXISTS player_challenges_challenger_status_idx ON public.player_challenges(challenger_id,status);
ALTER TABLE public.game_rounds ADD COLUMN IF NOT EXISTS challenge_id uuid REFERENCES public.player_challenges(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS public.daily_challenges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),challenge_date date NOT NULL UNIQUE,
 game_type text NOT NULL CHECK(game_type IN ('trivia','math','words','truefalse','emoji')),
 title text NOT NULL,description text NOT NULL,xp_reward integer NOT NULL DEFAULT 25 CHECK(xp_reward BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.daily_challenge_completions (
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 daily_challenge_id uuid NOT NULL REFERENCES public.daily_challenges(id) ON DELETE CASCADE,
 game_session_id uuid NOT NULL UNIQUE REFERENCES public.game_sessions(id) ON DELETE CASCADE,
 completed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,daily_challenge_id)
);
CREATE TABLE IF NOT EXISTS public.achievements (
 id text PRIMARY KEY,title text NOT NULL,description text NOT NULL,
 xp_reward integer NOT NULL DEFAULT 0 CHECK(xp_reward>=0),rule_key text NOT NULL UNIQUE
);
INSERT INTO public.achievements(id,title,description,xp_reward,rule_key) VALUES
 ('first-round','First Round','Complete your first verified game round.',20,'first_round'),
 ('perfect-round','Perfect Score','Get all five questions correct in one round.',30,'perfect_round'),
 ('five-rounds','Getting Started','Complete five verified game rounds.',50,'five_rounds'),
 ('ten-rounds','Committed Player','Complete ten verified game rounds.',100,'ten_rounds'),
 ('hundred-xp','Century Club','Earn at least 100 XP.',50,'hundred_xp')
ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.user_achievements (
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 achievement_id text NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
 unlocked_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,achievement_id)
);
CREATE TABLE IF NOT EXISTS public.player_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 type text NOT NULL,title text NOT NULL,body text NOT NULL,payload jsonb NOT NULL DEFAULT '{}'::jsonb,
 read_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_notifications_user_created_idx ON public.player_notifications(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.referral_codes (
 user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.referrals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 inviter_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 invited_id uuid NOT NULL UNIQUE REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),CHECK(inviter_id<>invited_id)
);
CREATE TABLE IF NOT EXISTS public.billing_catalog (
 sku text PRIMARY KEY,name text NOT NULL,description text NOT NULL DEFAULT '',
 item_type text NOT NULL CHECK(item_type IN ('premium_subscription','cosmetic')),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency text NOT NULL DEFAULT 'NGN' CHECK(currency IN ('NGN','GHS','KES','ZAR','USD')),
 billing_interval text CHECK(billing_interval IN ('monthly','annually')),paystack_plan_code text,
 duration_days integer NOT NULL DEFAULT 30 CHECK(duration_days>0),active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.billing_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 sku text NOT NULL REFERENCES public.billing_catalog(sku),amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency text NOT NULL,provider text NOT NULL DEFAULT 'paystack',provider_reference text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failed','refunded')),
 paid_at timestamptz,provider_payload jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_orders_user_created_idx ON public.billing_orders(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.user_entitlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 entitlement text NOT NULL,source_order_id uuid REFERENCES public.billing_orders(id) ON DELETE SET NULL,
 starts_at timestamptz NOT NULL DEFAULT now(),ends_at timestamptz,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_entitlements_source_entitlement_uidx ON public.user_entitlements(source_order_id,entitlement);
CREATE INDEX IF NOT EXISTS user_entitlements_active_idx ON public.user_entitlements(user_id,entitlement,ends_at);
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 sku text NOT NULL REFERENCES public.billing_catalog(sku),paystack_subscription_code text UNIQUE,paystack_email_token text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','non_renewing','cancelled','past_due')),
 current_period_start timestamptz,current_period_end timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.sponsor_campaigns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sponsor_name text NOT NULL,title text NOT NULL,description text NOT NULL,
 game_type text CHECK(game_type IN ('trivia','math','words','truefalse','emoji')),
 reward_xp integer NOT NULL DEFAULT 0 CHECK(reward_xp>=0),starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','active','completed','cancelled')),
 destination_url text,created_at timestamptz NOT NULL DEFAULT now(),CHECK(ends_at>starts_at)
);
CREATE TABLE IF NOT EXISTS public.sponsor_campaign_completions (
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 campaign_id uuid NOT NULL REFERENCES public.sponsor_campaigns(id) ON DELETE CASCADE,
 game_session_id uuid NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
 completed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,campaign_id),UNIQUE(game_session_id,campaign_id)
);
CREATE INDEX IF NOT EXISTS game_rounds_challenge_idx ON public.game_rounds(challenge_id) WHERE challenge_id IS NOT NULL;
