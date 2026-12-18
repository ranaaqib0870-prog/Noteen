create table if not exists public.gaming_tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 48),
  game text not null default 'little-chess' check (game = 'little-chess'),
  capacity smallint not null check (capacity in (4, 8, 16)),
  status text not null default 'open' check (status in ('open', 'active', 'completed', 'cancelled')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table if not exists public.gaming_tournament_players (
  tournament_id uuid not null references public.gaming_tournaments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 32),
  seed smallint,
  joined_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

create table if not exists public.gaming_tournament_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.gaming_tournaments(id) on delete cascade,
  round_number smallint not null check (round_number between 1 and 4),
  match_number smallint not null check (match_number > 0),
  player1_id uuid references auth.users(id) on delete set null,
  player2_id uuid references auth.users(id) on delete set null,
  room_id uuid unique references public.game_rooms(id) on delete set null,
  winner_id uuid references auth.users(id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'playing', 'completed')),
  next_match_id uuid references public.gaming_tournament_matches(id) on delete set null,
  next_slot text check (next_slot in ('player1', 'player2')),
  created_at timestamptz not null default now(),
  unique (tournament_id, round_number, match_number)
);

create index if not exists gaming_tournaments_status_created_idx
  on public.gaming_tournaments(status, created_at desc);
create index if not exists gaming_tournament_matches_room_idx
  on public.gaming_tournament_matches(room_id);

alter table public.gaming_tournaments enable row level security;
alter table public.gaming_tournament_players enable row level security;
alter table public.gaming_tournament_matches enable row level security;

drop policy if exists "Authenticated users can read tournaments" on public.gaming_tournaments;
create policy "Authenticated users can read tournaments"
  on public.gaming_tournaments for select to authenticated using (true);
drop policy if exists "Authenticated users can read tournament players" on public.gaming_tournament_players;
create policy "Authenticated users can read tournament players"
  on public.gaming_tournament_players for select to authenticated using (true);
drop policy if exists "Authenticated users can read tournament matches" on public.gaming_tournament_matches;
create policy "Authenticated users can read tournament matches"
  on public.gaming_tournament_matches for select to authenticated using (true);

revoke all on public.gaming_tournaments from anon, authenticated;
revoke all on public.gaming_tournament_players from anon, authenticated;
revoke all on public.gaming_tournament_matches from anon, authenticated;
grant select on public.gaming_tournaments to authenticated;
grant select on public.gaming_tournament_players to authenticated;
grant select on public.gaming_tournament_matches to authenticated;

create or replace function public.create_gaming_tournament(p_title text, p_capacity smallint, p_display_name text)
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
  insert into public.gaming_tournaments(title, capacity, created_by)
  values (btrim(p_title), p_capacity, v_user) returning * into v_tournament;
  insert into public.gaming_tournament_players(tournament_id,user_id,display_name)
  values(v_tournament.id,v_user,btrim(p_display_name));
  return v_tournament;
end;
$function$;

create or replace function public.join_gaming_tournament(p_tournament_id uuid, p_display_name text)
returns public.gaming_tournaments
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_tournament public.gaming_tournaments;
  v_count integer;
  v_rounds integer;
  v_round integer;
  v_match integer;
  v_match_id uuid;
  v_next_id uuid;
  v_players uuid[];
begin
  if v_user is null then raise exception 'Sign in required'; end if;
  if char_length(btrim(coalesce(p_display_name,''))) not between 1 and 32 then raise exception 'Enter a player name'; end if;
  select * into v_tournament from public.gaming_tournaments where id=p_tournament_id for update;
  if not found then raise exception 'Tournament not found'; end if;
  if v_tournament.status <> 'open' then raise exception 'Registration is closed for this tournament'; end if;
  insert into public.gaming_tournament_players(tournament_id,user_id,display_name)
  values(v_tournament.id,v_user,btrim(p_display_name)) on conflict(tournament_id,user_id) do nothing;
  select count(*) into v_count from public.gaming_tournament_players where tournament_id=v_tournament.id;
  if v_count > v_tournament.capacity then raise exception 'Tournament is full'; end if;

  if v_count = v_tournament.capacity then
    with ranked as (
      select user_id, row_number() over(order by random())::smallint as seed
      from public.gaming_tournament_players where tournament_id=v_tournament.id
    )
    update public.gaming_tournament_players p set seed=r.seed
    from ranked r where p.tournament_id=v_tournament.id and p.user_id=r.user_id;

    v_rounds := case v_tournament.capacity when 4 then 2 when 8 then 3 else 4 end;
    for v_round in 1..v_rounds loop
      for v_match in 1..(v_tournament.capacity / (2 ^ v_round)) loop
        insert into public.gaming_tournament_matches(tournament_id,round_number,match_number,status)
        values(v_tournament.id,v_round,v_match,'waiting');
      end loop;
    end loop;

    select array_agg(user_id order by seed) into v_players
    from public.gaming_tournament_players where tournament_id=v_tournament.id;
    for v_match in 1..(v_tournament.capacity / 2) loop
      update public.gaming_tournament_matches
      set player1_id=v_players[(v_match*2)-1],
          player2_id=v_players[v_match*2],
          status='ready'
      where tournament_id=v_tournament.id and round_number=1 and match_number=v_match;
    end loop;

    for v_round in 1..(v_rounds-1) loop
      for v_match in 1..(v_tournament.capacity / (2 ^ v_round)) loop
        select id into v_match_id from public.gaming_tournament_matches
        where tournament_id=v_tournament.id and round_number=v_round and match_number=v_match;
        select id into v_next_id from public.gaming_tournament_matches
        where tournament_id=v_tournament.id and round_number=v_round+1 and match_number=((v_match+1)/2);
        update public.gaming_tournament_matches
        set next_match_id=v_next_id,
            next_slot=case when mod(v_match,2)=1 then 'player1' else 'player2' end
        where id=v_match_id;
      end loop;
    end loop;
    update public.gaming_tournaments set status='active',started_at=now()
    where id=v_tournament.id returning * into v_tournament;
  end if;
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
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_match from public.gaming_tournament_matches where id=p_match_id for update;
  if not found then raise exception 'Tournament match not found'; end if;
  if auth.uid() not in (v_match.player1_id,v_match.player2_id) then raise exception 'You are not registered in this match'; end if;
  if v_match.status not in ('ready','playing') then raise exception 'This match is not ready yet'; end if;
  if v_match.room_id is not null then
    select * into v_room from public.game_rooms where id=v_match.room_id;
    if found then return v_room; end if;
  end if;
  if auth.uid() <> v_match.player1_id then
    raise exception 'The first player must open the match room. Please ask them to open it first.';
  end if;
  v_room := public.create_little_chess_room('hard');
  update public.game_rooms
  set guest_id=v_match.player2_id,status='playing',current_turn=host_id,invite_expires_at=null,updated_at=now()
  where id=v_room.id returning * into v_room;
  update public.gaming_tournament_matches set room_id=v_room.id,status='playing' where id=v_match.id;
  return v_room;
end;
$function$;

create or replace function public.handle_gaming_tournament_match_finish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.gaming_tournament_matches;
begin
  if new.status <> 'finished' or old.status = 'finished' or new.winner_id is null then return new; end if;
  select * into v_match from public.gaming_tournament_matches where room_id=new.id for update;
  if not found then return new; end if;
  update public.gaming_tournament_matches set winner_id=new.winner_id,status='completed' where id=v_match.id;
  if v_match.next_match_id is not null then
    update public.gaming_tournament_matches
    set player1_id=case when v_match.next_slot='player1' then new.winner_id else player1_id end,
        player2_id=case when v_match.next_slot='player2' then new.winner_id else player2_id end,
        status=case when (case when v_match.next_slot='player1' then player2_id else player1_id end) is not null then 'ready' else 'waiting' end
    where id=v_match.next_match_id;
  else
    update public.gaming_tournaments set status='completed',completed_at=now() where id=v_match.tournament_id;
  end if;
  return new;
end;
$function$;

drop trigger if exists gaming_tournament_match_finish on public.game_rooms;
create trigger gaming_tournament_match_finish after update of status on public.game_rooms
for each row execute function public.handle_gaming_tournament_match_finish();

revoke all on function public.create_gaming_tournament(text,smallint,text) from public,anon;
grant execute on function public.create_gaming_tournament(text,smallint,text) to authenticated;
revoke all on function public.join_gaming_tournament(uuid,text) from public,anon;
grant execute on function public.join_gaming_tournament(uuid,text) to authenticated;
revoke all on function public.get_gaming_tournament_match_room(uuid) from public,anon;
grant execute on function public.get_gaming_tournament_match_room(uuid) to authenticated;
revoke all on function public.handle_gaming_tournament_match_finish() from public,anon,authenticated;
