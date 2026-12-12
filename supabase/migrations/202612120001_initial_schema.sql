-- VEXORA initial production data model.
-- Apply only to the dedicated VEXORA Supabase project after it is provisioned.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 24),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "Profiles are publicly readable" on public.profiles for select to anon, authenticated using (true);
create policy "Users create their own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "Users update their own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_type text not null check (game_type in ('trivia','math','words','truefalse','emoji')),
  questions_count smallint not null default 5 check (questions_count between 1 and 50),
  correct_count smallint not null check (correct_count between 0 and questions_count),
  xp_earned integer not null default 0 check (xp_earned between 0 and 1000),
  duration_seconds integer check (duration_seconds is null or duration_seconds between 0 and 86400),
  created_at timestamptz not null default now()
);
alter table public.game_sessions enable row level security;
create policy "Users read own game sessions" on public.game_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create own game sessions" on public.game_sessions for insert to authenticated with check ((select auth.uid()) = user_id);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_distinct_users check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);
alter table public.friendships enable row level security;
create policy "Participants read friendships" on public.friendships for select to authenticated using ((select auth.uid()) in (requester_id, addressee_id));
create policy "Users send friend requests" on public.friendships for insert to authenticated with check ((select auth.uid()) = requester_id);
create policy "Recipient or requester updates friendship" on public.friendships for update to authenticated using ((select auth.uid()) in (requester_id, addressee_id)) with check ((select auth.uid()) in (requester_id, addressee_id));

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  opponent_id uuid not null references auth.users(id) on delete cascade,
  game_type text not null check (game_type in ('trivia','math','words','truefalse','emoji')),
  status text not null default 'pending' check (status in ('pending','accepted','declined','completed','expired')),
  challenger_session_id uuid references public.game_sessions(id) on delete set null,
  opponent_session_id uuid references public.game_sessions(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  constraint challenges_distinct_users check (challenger_id <> opponent_id)
);
alter table public.challenges enable row level security;
create policy "Challenge participants read" on public.challenges for select to authenticated using ((select auth.uid()) in (challenger_id, opponent_id));
create policy "Challenger creates challenge" on public.challenges for insert to authenticated with check ((select auth.uid()) = challenger_id);
create policy "Participants update challenge" on public.challenges for update to authenticated using ((select auth.uid()) in (challenger_id, opponent_id)) with check ((select auth.uid()) in (challenger_id, opponent_id));

create index if not exists game_sessions_user_created_idx on public.game_sessions(user_id, created_at desc);
create index if not exists game_sessions_created_idx on public.game_sessions(created_at desc);
create index if not exists friendships_addressee_status_idx on public.friendships(addressee_id, status);
create index if not exists challenges_opponent_status_idx on public.challenges(opponent_id, status);

create or replace view public.global_leaderboard with (security_invoker = true) as
select p.id, p.username, p.display_name, p.avatar_url,
       coalesce(sum(gs.xp_earned),0)::bigint as total_xp,
       count(gs.id)::bigint as games_played
from public.profiles p
left join public.game_sessions gs on gs.user_id = p.id
group by p.id, p.username, p.display_name, p.avatar_url;
grant select on public.global_leaderboard to anon, authenticated;
