alter table public.game_invites
  add column if not exists game text not null default 'no-teen';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.game_invites'::regclass
      and conname = 'game_invites_game_check'
  ) then
    alter table public.game_invites
      add constraint game_invites_game_check
      check (game in ('no-teen', 'little-chess'));
  end if;
end
$$;

create table if not exists public.game_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

alter table public.game_push_subscriptions enable row level security;
grant select, insert, update, delete on public.game_push_subscriptions to authenticated;

drop policy if exists "Users read own game push subscriptions" on public.game_push_subscriptions;
create policy "Users read own game push subscriptions"
  on public.game_push_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users add own game push subscriptions" on public.game_push_subscriptions;
create policy "Users add own game push subscriptions"
  on public.game_push_subscriptions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own game push subscriptions" on public.game_push_subscriptions;
create policy "Users update own game push subscriptions"
  on public.game_push_subscriptions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own game push subscriptions" on public.game_push_subscriptions;
create policy "Users delete own game push subscriptions"
  on public.game_push_subscriptions for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.get_game_invite_push_targets(p_invite_id uuid)
returns table (
  endpoint text,
  p256dh text,
  auth_secret text,
  sender_name text,
  room_code text,
  game text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select s.endpoint, s.p256dh, s.auth_secret, i.sender_name, i.room_code, i.game
  from public.game_invites as i
  join public.game_push_subscriptions as s on s.user_id = i.recipient_id
  where i.id = p_invite_id
    and i.sender_id = (select auth.uid())
    and i.status = 'pending';
$function$;

revoke all on function public.get_game_invite_push_targets(uuid) from public;
revoke all on function public.get_game_invite_push_targets(uuid) from anon;
grant execute on function public.get_game_invite_push_targets(uuid) to authenticated;
