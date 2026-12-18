-- Premium Little Chess foundation (review before applying to Supabase).
-- This migration is intentionally committed to the feature branch only.
-- It is NOT applied to the live Supabase project by this change.

-- Receiving details are stored in Supabase, not source control.
-- Only authenticated players can read enabled destinations from the Premium Board panel.
create table if not exists public.premium_payment_destinations (
  payment_method text primary key check (payment_method in ('jazzcash','easypaisa')),
  display_name text not null,
  account_title text,
  iban text not null check (char_length(iban) between 15 and 34),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Owner-authorized personal receiving details are scoped to the Premium Board
-- payment panel only; no wallet PIN, OTP or password is stored.
insert into public.premium_payment_destinations
  (payment_method,display_name,account_title,iban,enabled)
values
  ('jazzcash','JazzCash',null,'PK98JCMA0205923326830870',true),
  ('easypaisa','Easypaisa',null,'PK93TMFB0000000066664435',true)
on conflict (payment_method) do nothing;

create table if not exists public.premium_payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_method text not null check (payment_method in ('jazzcash','easypaisa')),
  transaction_reference text not null check (char_length(btrim(transaction_reference)) between 4 and 100),
  amount_pkr integer not null default 10 check (amount_pkr = 10),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (payment_method, transaction_reference)
);

create table if not exists public.premium_boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  approved_payment_request_id uuid not null unique references public.premium_payment_requests(id),
  matches_used smallint not null default 0 check (matches_used between 0 and 4),
  match_limit smallint not null default 4 check (match_limit = 4),
  price_pkr integer not null default 10 check (price_pkr = 10),
  status text not null default 'active' check (status in ('active','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.game_rooms
  add column if not exists premium_board_id uuid references public.premium_boards(id),
  add column if not exists premium_match_counted boolean not null default false;

create unique index if not exists game_rooms_one_active_premium_room_per_board
  on public.game_rooms(premium_board_id)
  where premium_board_id is not null and status in ('waiting','playing');

create table if not exists public.premium_board_match_usage (
  id uuid primary key default gen_random_uuid(),
  premium_board_id uuid not null references public.premium_boards(id) on delete cascade,
  room_id uuid not null unique references public.game_rooms(id) on delete cascade,
  winner_id uuid not null references auth.users(id),
  counted_at timestamptz not null default now()
);

create table if not exists public.premium_chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists premium_chat_messages_room_created_idx
  on public.premium_chat_messages(room_id, created_at);

create table if not exists public.premium_voice_signals (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  signal jsonb not null check (pg_column_size(signal) <= 16384),
  created_at timestamptz not null default now(),
  constraint premium_voice_signal_not_self check (sender_id <> recipient_id)
);

create index if not exists premium_voice_signals_recipient_idx
  on public.premium_voice_signals(recipient_id, room_id, created_at);

alter table public.premium_payment_destinations enable row level security;
alter table public.premium_payment_requests enable row level security;
alter table public.premium_boards enable row level security;
alter table public.premium_board_match_usage enable row level security;
alter table public.premium_chat_messages enable row level security;
alter table public.premium_voice_signals enable row level security;

grant select on public.premium_payment_destinations to authenticated;
-- Explicit Data API privileges are required in addition to RLS policies.
-- Keep writes limited to chat/signalling inserts; payment and entitlement writes
-- remain available only through the SECURITY DEFINER RPCs below.
grant select on public.premium_payment_requests to authenticated;
grant select on public.premium_boards to authenticated;
grant select on public.premium_board_match_usage to authenticated;
grant select, insert on public.premium_chat_messages to authenticated;
grant select, insert on public.premium_voice_signals to authenticated;
drop policy if exists premium_payment_destinations_read_enabled on public.premium_payment_destinations;
create policy premium_payment_destinations_read_enabled
  on public.premium_payment_destinations for select to authenticated
  using (enabled = true);

-- No client write policy is created for receiving details; only an administrator
-- using the Supabase SQL editor can configure or change the bank/wallet details.

drop policy if exists premium_payment_requests_read_own on public.premium_payment_requests;
create policy premium_payment_requests_read_own
  on public.premium_payment_requests for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists premium_payment_requests_admin_read on public.premium_payment_requests;
create policy premium_payment_requests_admin_read
  on public.premium_payment_requests for select to authenticated
  using ((select auth.jwt() ->> 'email') = 'rana.aqib.0870@gmail.com');

drop policy if exists premium_boards_read_owner_or_room_player on public.premium_boards;
create policy premium_boards_read_owner_or_room_player
  on public.premium_boards for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.game_rooms r
      where r.premium_board_id = premium_boards.id
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

drop policy if exists premium_board_match_usage_read_players on public.premium_board_match_usage;
create policy premium_board_match_usage_read_players
  on public.premium_board_match_usage for select to authenticated
  using (
    exists (
      select 1 from public.game_rooms r
      where r.id = premium_board_match_usage.room_id
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

drop policy if exists premium_chat_read_room_players on public.premium_chat_messages;
create policy premium_chat_read_room_players
  on public.premium_chat_messages for select to authenticated
  using (
    exists (
      select 1 from public.game_rooms r
      where r.id = premium_chat_messages.room_id
        and r.premium_board_id is not null
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

drop policy if exists premium_chat_insert_room_players on public.premium_chat_messages;
create policy premium_chat_insert_room_players
  on public.premium_chat_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.game_rooms r
      where r.id = premium_chat_messages.room_id
        and r.premium_board_id is not null
        and r.status = 'playing'
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

drop policy if exists premium_voice_signals_read_participants on public.premium_voice_signals;
create policy premium_voice_signals_read_participants
  on public.premium_voice_signals for select to authenticated
  using (
    recipient_id = (select auth.uid())
    and exists (
      select 1 from public.game_rooms r
      where r.id = premium_voice_signals.room_id
        and r.premium_board_id is not null
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
    )
  );

drop policy if exists premium_voice_signals_insert_participants on public.premium_voice_signals;
create policy premium_voice_signals_insert_participants
  on public.premium_voice_signals for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and recipient_id <> (select auth.uid())
    and exists (
      select 1 from public.game_rooms r
      where r.id = premium_voice_signals.room_id
        and r.premium_board_id is not null
        and r.status = 'playing'
        and (r.host_id = (select auth.uid()) or r.guest_id = (select auth.uid()))
        and recipient_id in (r.host_id, r.guest_id)
    )
  );

-- A player submits a reference only. No client can approve a payment or mint a board.
create or replace function public.submit_premium_board_payment(
  p_payment_method text,
  p_transaction_reference text
) returns public.premium_payment_requests
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.premium_payment_requests;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_payment_method not in ('jazzcash','easypaisa') then
    raise exception 'Choose JazzCash or Easypaisa';
  end if;
  if p_transaction_reference is null
     or char_length(btrim(p_transaction_reference)) not between 4 and 100 then
    raise exception 'Enter a valid transaction reference';
  end if;

  insert into public.premium_payment_requests(user_id,payment_method,transaction_reference)
  values(auth.uid(),p_payment_method,btrim(p_transaction_reference))
  returning * into v_request;
  return v_request;
exception
  when unique_violation then
    raise exception 'This transaction reference has already been submitted';
end;
$function$;

-- Only the explicitly configured admin identity can approve/reject a request.
-- Approval creates exactly one board and is safe to retry.
create or replace function public.review_premium_board_payment(
  p_request_id uuid,
  p_approve boolean,
  p_admin_note text default null
) returns public.premium_payment_requests
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.premium_payment_requests;
begin
  if auth.uid() is null
     or (auth.jwt() ->> 'email') is distinct from 'rana.aqib.0870@gmail.com' then
    raise exception 'Admin access required';
  end if;

  select * into v_request
  from public.premium_payment_requests
  where id = p_request_id
  for update;

  if not found then raise exception 'Payment request not found'; end if;
  if v_request.status <> 'pending' then
    raise exception 'This payment request has already been reviewed';
  end if;

  if p_approve then
    insert into public.premium_boards(owner_id,approved_payment_request_id)
    values(v_request.user_id,v_request.id)
    on conflict(approved_payment_request_id) do nothing;
    update public.premium_payment_requests
    set status='approved',
        admin_note=left(p_admin_note,500),
        reviewed_by=auth.uid(),
        reviewed_at=now()
    where id=p_request_id returning * into v_request;
  else
    update public.premium_payment_requests
    set status='rejected',
        admin_note=left(p_admin_note,500),
        reviewed_by=auth.uid(),
        reviewed_at=now()
    where id=p_request_id returning * into v_request;
  end if;
  return v_request;
end;
$function$;

-- Attach a purchased board to its owner's waiting Little Chess room.
-- One board can only be in one active room at a time.
create or replace function public.attach_premium_board_to_room(
  p_room_id uuid,
  p_premium_board_id uuid
) returns public.game_rooms
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_room public.game_rooms;
  v_board public.premium_boards;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.host_id <> auth.uid() then raise exception 'Only the room owner can attach this board'; end if;
  if v_room.status <> 'waiting' or v_room.board_state->>'game' <> 'little-chess' then
    raise exception 'A premium board can only be attached to a waiting Little Chess room';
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

-- Call after finish_game_room(..., p_natural_finish => true).
-- The function independently checks the terminal Little Chess board and final move;
-- abandoned/forfeited rooms therefore cannot consume a match.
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
  if v_room.board_state->>'game' <> 'little-chess' then
    raise exception 'Premium boards are only for Little Chess';
  end if;

  v_player := nullif(v_room.board_state->'lastAction'->>'player','')::integer;
  if v_player is null or v_player not in (1,2) then raise exception 'Final winning move could not be verified'; end if;
  if (case when v_player=1 then v_room.host_id else v_room.guest_id end) <> v_room.winner_id then
    raise exception 'Winner does not match the final move';
  end if;
  v_opponent := case when v_player=1 then 2 else 1 end;
  if not (
    (v_room.board_state->'kingPoints'->>v_opponent::text) is null
    or coalesce(v_room.board_state->'counts'->>v_opponent::text,'') = '0'
  ) then
    raise exception 'The board is not in a verified winning state';
  end if;
  select gm.player_id into v_last_move_user
  from public.game_moves gm
  where gm.room_id=p_room_id
  order by gm.created_at desc,gm.id desc limit 1;
  if v_last_move_user is distinct from v_room.winner_id then
    raise exception 'Final move record does not match the winner';
  end if;

  select * into v_board from public.premium_boards
  where id=v_room.premium_board_id
  for update;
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

revoke all on function public.submit_premium_board_payment(text,text) from public;
revoke all on function public.review_premium_board_payment(uuid,boolean,text) from public;
revoke all on function public.attach_premium_board_to_room(uuid,uuid) from public;
revoke all on function public.record_premium_board_match(uuid) from public;
grant execute on function public.submit_premium_board_payment(text,text) to authenticated;
grant execute on function public.review_premium_board_payment(uuid,boolean,text) to authenticated;
grant execute on function public.attach_premium_board_to_room(uuid,uuid) to authenticated;
grant execute on function public.record_premium_board_match(uuid) to authenticated;

-- No direct client writes: all payment approval, board creation and match counting
-- are performed by the SECURITY DEFINER functions above.
