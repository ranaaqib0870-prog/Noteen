create or replace function public.get_gaming_club_leaderboard(p_limit integer default 20)
returns table(player_name text, total_wins integer, best_win_streak integer, player_rank bigint)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce(
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      'Player'
    ) as player_name,
    coalesce(a.total_wins, 0)::integer as total_wins,
    coalesce(a.best_win_streak, 0)::integer as best_win_streak,
    row_number() over (
      order by coalesce(a.total_wins, 0) desc,
               coalesce(a.best_win_streak, 0) desc,
               a.updated_at asc nulls last
    ) as player_rank
  from auth.users u
  left join public.player_achievements a on a.user_id = u.id
  where auth.uid() is not null
    and coalesce(a.total_wins, 0) > 0
  order by coalesce(a.total_wins, 0) desc,
           coalesce(a.best_win_streak, 0) desc,
           a.updated_at asc nulls last
  limit greatest(1, least(coalesce(p_limit, 20), 50));
$function$;

create or replace function public.get_online_room_coin_balances(p_room_id uuid)
returns table(host_coins integer, guest_coins integer)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce(hw.earned_coins, 0) + coalesce(hw.purchased_coins, 0) as host_coins,
    coalesce(gw.earned_coins, 0) + coalesce(gw.purchased_coins, 0) as guest_coins
  from public.game_rooms r
  left join public.player_wallets hw on hw.user_id = r.host_id
  left join public.player_wallets gw on gw.user_id = r.guest_id
  where r.id = p_room_id
    and auth.uid() is not null
    and auth.uid() in (r.host_id, r.guest_id);
$function$;

revoke all on function public.get_gaming_club_leaderboard(integer) from public, anon;
grant execute on function public.get_gaming_club_leaderboard(integer) to authenticated;
revoke all on function public.get_online_room_coin_balances(uuid) from public, anon;
grant execute on function public.get_online_room_coin_balances(uuid) to authenticated;
