alter table public.gaming_tournaments drop constraint if exists gaming_tournaments_game_check;
alter table public.gaming_tournaments add constraint gaming_tournaments_game_check check (game in ('little-chess','no-teen'));

drop function if exists public.create_gaming_tournament(text,smallint,text);
create or replace function public.create_gaming_tournament(p_title text,p_capacity smallint,p_display_name text,p_game text default 'little-chess')
returns public.gaming_tournaments
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_tournament public.gaming_tournaments;
begin
  if v_user is null then raise exception 'Sign in required'; end if;
  if p_capacity not in (4,8,16) then raise exception 'Choose a 4, 8 or 16 player tournament'; end if;
  if char_length(btrim(coalesce(p_title,''))) not between 3 and 48 then raise exception 'Tournament name must be 3 to 48 characters'; end if;
  if char_length(btrim(coalesce(p_display_name,''))) not between 1 and 32 then raise exception 'Enter a player name'; end if;
  if p_game not in ('little-chess','no-teen') then raise exception 'Choose NO TEEN or Little Chess'; end if;
  insert into public.gaming_tournaments(title,game,capacity,created_by)
  values(btrim(p_title),p_game,p_capacity,v_user) returning * into v_tournament;
  insert into public.gaming_tournament_players(tournament_id,user_id,display_name)
  values(v_tournament.id,v_user,btrim(p_display_name));
  return v_tournament;
end;
$function$;

create or replace function public.get_gaming_tournament_match_room(p_match_id uuid)
returns public.game_rooms
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.gaming_tournament_matches;
  v_room public.game_rooms;
  v_game text;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_match from public.gaming_tournament_matches where id=p_match_id for update;
  if not found then raise exception 'Tournament match not found'; end if;
  select game into v_game from public.gaming_tournaments where id=v_match.tournament_id;
  if auth.uid() not in (v_match.player1_id,v_match.player2_id) then raise exception 'You are not registered in this match'; end if;
  if v_match.status not in ('ready','playing') then raise exception 'This match is not ready yet'; end if;
  if v_match.room_id is not null then
    select * into v_room from public.game_rooms where id=v_match.room_id;
    if found then return v_room; end if;
  end if;
  if auth.uid() <> v_match.player1_id then
    raise exception 'The first player must open the match room. Please ask them to open it first.';
  end if;
  if v_game='little-chess' then
    v_room:=public.create_little_chess_room('hard');
  elsif v_game='no-teen' then
    v_room:=public.create_game_room(9::smallint,'easy');
  else
    raise exception 'Unsupported tournament game';
  end if;
  update public.game_rooms
  set guest_id=v_match.player2_id,status='playing',current_turn=host_id,invite_expires_at=null,
      board_state=case when v_game='no-teen' then jsonb_build_object('game','no-teen') else board_state end,
      updated_at=now()
  where id=v_room.id returning * into v_room;
  update public.gaming_tournament_matches set room_id=v_room.id,status='playing' where id=v_match.id;
  return v_room;
end;
$function$;

revoke all on function public.create_gaming_tournament(text,smallint,text,text) from public,anon;
grant execute on function public.create_gaming_tournament(text,smallint,text,text) to authenticated;