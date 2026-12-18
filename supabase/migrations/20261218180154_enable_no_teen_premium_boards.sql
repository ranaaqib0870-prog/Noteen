create or replace function public.attach_premium_board_to_room(p_room_id uuid, p_premium_board_id uuid)
returns public.game_rooms
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_room public.game_rooms;
  v_board public.premium_boards;
  v_game text;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.host_id <> auth.uid() then raise exception 'Only the room owner can attach this board'; end if;
  v_game := coalesce(v_room.board_state->>'game', 'no-teen');
  if v_room.status <> 'waiting' or v_game not in ('little-chess','no-teen') then
    raise exception 'A premium board can only be attached to a waiting game room';
  end if;
  if v_room.premium_board_id is not null then raise exception 'This room already has a premium board'; end if;
  select * into v_board from public.premium_boards
  where id=p_premium_board_id and owner_id=auth.uid()
  for update;
  if not found then raise exception 'Premium board not found'; end if;
  if v_board.status <> 'active' or v_board.matches_used >= v_board.match_limit then
    raise exception 'This premium board has expired';
  end if;
  update public.game_rooms set premium_board_id=v_board.id, updated_at=now()
  where id=v_room.id returning * into v_room;
  return v_room;
exception
  when unique_violation then
    raise exception 'This premium board is already being used in another active room';
end;
$function$;

create or replace function public.record_premium_board_match(p_room_id uuid)
returns public.premium_boards
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_room public.game_rooms;
  v_board public.premium_boards;
  v_player integer;
  v_opponent integer;
  v_last_move_user uuid;
  v_board_state jsonb;
  v_placed jsonb;
  v_winner_symbol text;
  v_loser_symbol text;
  v_loser_count integer;
  v_has_adjacent_move boolean;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if auth.uid() is distinct from v_room.host_id and auth.uid() is distinct from v_room.guest_id then
    raise exception 'Not a player in this room';
  end if;
  if v_room.premium_board_id is null then raise exception 'This is not a premium room'; end if;
  if v_room.status <> 'finished' or v_room.winner_id is null then
    raise exception 'Only a completed match can use a premium board credit';
  end if;
  if v_room.premium_match_counted then
    select * into v_board from public.premium_boards where id=v_room.premium_board_id;
    return v_board;
  end if;

  if coalesce(v_room.board_state->>'game','') = 'little-chess' then
    v_player := nullif(v_room.board_state->'lastAction'->>'player','')::integer;
    if v_player is null or v_player not in (1,2) then raise exception 'Final winning move could not be verified'; end if;
    if (case when v_player=1 then v_room.host_id else v_room.guest_id end) <> v_room.winner_id then
      raise exception 'Winner does not match the final move';
    end if;
    v_opponent := case when v_player=1 then 2 else 1 end;
    if not (
      (v_room.board_state->'kingPoints'->>v_opponent::text) is null
      or coalesce(v_room.board_state->'counts'->>v_opponent::text,'') = '0'
    ) then raise exception 'The board is not in a verified winning state'; end if;
  elsif coalesce(v_room.board_state->>'game','') = 'no-teen' then
    v_board_state := v_room.board_state->'board';
    v_placed := v_room.board_state->'placed';
    if jsonb_typeof(v_board_state) <> 'array' or jsonb_array_length(v_board_state) <> 24
       or coalesce((v_placed->>'W')::integer,0) < 9
       or coalesce((v_placed->>'B')::integer,0) < 9
       or coalesce((v_room.board_state->>'over')::boolean,false) is not true then
      raise exception 'NO TEEN final board is incomplete';
    end if;
    if v_room.current_turn = v_room.host_id then
      v_loser_symbol := 'W'; v_winner_symbol := 'B';
      if v_room.winner_id <> v_room.guest_id then raise exception 'Winner does not match the final turn'; end if;
    else
      v_loser_symbol := 'B'; v_winner_symbol := 'W';
      if v_room.winner_id <> v_room.host_id then raise exception 'Winner does not match the final turn'; end if;
    end if;
    select count(*) into v_loser_count
    from jsonb_array_elements_text(v_board_state) piece(value)
    where piece.value=v_loser_symbol;
    if v_loser_count > 2 then
      with edges(a,b) as (
        values (0,1),(1,2),(2,3),(3,4),(4,5),(5,6),(6,7),(7,0),
               (8,9),(9,10),(10,11),(11,12),(12,13),(13,14),(14,15),(15,8),
               (16,17),(17,18),(18,19),(19,20),(20,21),(21,22),(22,23),(23,16),
               (1,9),(9,17),(3,11),(11,19),(5,13),(13,21),(7,15),(15,23)
      ),
      cells as (
        select (ord-1)::integer as idx, value
        from jsonb_array_elements_text(v_board_state) with ordinality as b(value,ord)
      )
      select exists(
        select 1 from edges e
        join cells c1 on c1.idx=e.a and c1.value=v_loser_symbol
        join cells c2 on c2.idx=e.b and c2.value is null
      ) or exists(
        select 1 from edges e
        join cells c1 on c1.idx=e.b and c1.value=v_loser_symbol
        join cells c2 on c2.idx=e.a and c2.value is null
      ) into v_has_adjacent_move;
      if coalesce(v_has_adjacent_move,false) then raise exception 'NO TEEN board is not in a verified winning state'; end if;
    end if;
  else
    raise exception 'Unsupported premium game';
  end if;

  select gm.player_id into v_last_move_user
  from public.game_moves gm
  where gm.room_id=p_room_id
  order by gm.created_at desc,gm.id desc limit 1;
  if v_last_move_user is distinct from v_room.winner_id then
    raise exception 'Final move record does not match the winner';
  end if;

  select * into v_board from public.premium_boards
  where id=v_room.premium_board_id for update;
  if not found then raise exception 'Premium board not found'; end if;
  if v_board.status <> 'active' or v_board.matches_used >= v_board.match_limit then
    raise exception 'Premium board has no matches remaining';
  end if;

  insert into public.premium_board_match_usage(premium_board_id,room_id,winner_id)
  values(v_board.id,v_room.id,v_room.winner_id)
  on conflict(room_id) do nothing;
  if found then
    update public.premium_boards
    set matches_used=matches_used+1,
        status=case when matches_used+1 >= match_limit then 'expired' else 'active' end,
        updated_at=now()
    where id=v_board.id returning * into v_board;
    update public.game_rooms set premium_match_counted=true where id=v_room.id;
  else
    select * into v_board from public.premium_boards where id=v_room.premium_board_id;
  end if;
  return v_board;
end;
$function$;
