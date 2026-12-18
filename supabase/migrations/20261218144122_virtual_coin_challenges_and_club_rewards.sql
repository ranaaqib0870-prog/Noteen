alter table public.game_rooms add column if not exists coin_stake integer not null default 0;
alter table public.game_rooms drop constraint if exists game_rooms_coin_stake_check;
alter table public.game_rooms add constraint game_rooms_coin_stake_check check (coin_stake in (0,10,25,50,100));
alter table public.game_invites add column if not exists coin_stake integer not null default 0;
alter table public.game_invites drop constraint if exists game_invites_coin_stake_check;
alter table public.game_invites add constraint game_invites_coin_stake_check check (coin_stake in (0,10,25,50,100));
alter table public.coin_transactions drop constraint if exists coin_transactions_source_check;
alter table public.coin_transactions add constraint coin_transactions_source_check check (source = any(array['daily_login','match_win','item_purchase','admin_adjustment','purchase_credit','starter_wallet','daily_mission','challenge_stake','challenge_win','challenge_draw_refund']::text[]));

create table if not exists public.coin_stake_escrows (
  room_id uuid primary key references public.game_rooms(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  guest_id uuid references auth.users(id) on delete set null,
  stake_per_player integer not null check (stake_per_player in (10,25,50,100)),
  host_earned_deducted integer not null default 0 check (host_earned_deducted >= 0),
  host_purchased_deducted integer not null default 0 check (host_purchased_deducted >= 0),
  guest_earned_deducted integer not null default 0 check (guest_earned_deducted >= 0),
  guest_purchased_deducted integer not null default 0 check (guest_purchased_deducted >= 0),
  status text not null default 'pending' check (status in ('pending','held','settled','refunded')),
  winner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  held_at timestamptz,
  settled_at timestamptz
);

create table if not exists public.game_draw_offers (
  room_id uuid primary key references public.game_rooms(id) on delete cascade,
  offered_by uuid not null references auth.users(id) on delete cascade,
  accepted_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 seconds')
);
alter table public.game_draw_offers enable row level security;
drop policy if exists "Players can read draw offers in their rooms" on public.game_draw_offers;
create policy "Players can read draw offers in their rooms" on public.game_draw_offers for select to authenticated
using (exists (select 1 from public.game_rooms r where r.id=game_draw_offers.room_id and auth.uid() in (r.host_id,r.guest_id)));
revoke all on public.game_draw_offers from anon,authenticated;
grant select on public.game_draw_offers to authenticated;

CREATE OR REPLACE FUNCTION public.claim_daily_coin_reward()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_day text := (now() at time zone 'Asia/Karachi')::date::text;
  v_wallet public.player_wallets%rowtype;
  v_claim public.coin_reward_claims%rowtype;
begin
  if v_user is null then raise exception 'Please sign in to collect daily coins.'; end if;
  perform public.ensure_starter_coin_wallet();
  perform public.refund_stale_coin_stakes();
  insert into public.coin_reward_claims(user_id,reward_type,claim_key,coins)
  values(v_user,'daily_login',v_day,20)
  on conflict(user_id,reward_type,claim_key) do nothing
  returning * into v_claim;
  if v_claim.id is not null then
    update public.player_wallets set earned_coins=earned_coins+20,updated_at=now() where user_id=v_user;
    insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
    values(v_user,'earned',20,'daily_login','Daily login reward',v_day);
  end if;
  select * into v_wallet from public.player_wallets where user_id=v_user;
  return jsonb_build_object('claimed',v_claim.id is not null,'reward',case when v_claim.id is null then 0 else 20 end,
    'earned_coins',v_wallet.earned_coins,'purchased_coins',v_wallet.purchased_coins,
    'total_coins',v_wallet.earned_coins+v_wallet.purchased_coins);
end;
$function$


CREATE OR REPLACE FUNCTION public.ensure_starter_coin_wallet()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_claim public.coin_reward_claims%rowtype;
  v_wallet public.player_wallets%rowtype;
begin
  if v_user is null then raise exception 'Please sign in to use your shared coin wallet.'; end if;
  insert into public.player_wallets(user_id) values(v_user) on conflict(user_id) do nothing;
  insert into public.coin_reward_claims(user_id,reward_type,claim_key,coins)
  values(v_user,'starter_wallet','club-launch-5000',5000)
  on conflict(user_id,reward_type,claim_key) do nothing
  returning * into v_claim;
  if v_claim.id is not null then
    update public.player_wallets set earned_coins=earned_coins+5000,updated_at=now() where user_id=v_user;
    insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
    values(v_user,'earned',5000,'starter_wallet','NO TEEN Club shared-wallet launch bonus','club-launch-5000');
  end if;
  select * into v_wallet from public.player_wallets where user_id=v_user;
  return jsonb_build_object('granted',v_claim.id is not null,'earned_coins',v_wallet.earned_coins,
    'purchased_coins',v_wallet.purchased_coins,'total_coins',v_wallet.earned_coins+v_wallet.purchased_coins);
end;
$function$


CREATE OR REPLACE FUNCTION public.finish_game_room(p_room_id uuid, p_winner_id uuid, p_natural_finish boolean DEFAULT false)
 RETURNS game_rooms
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_room public.game_rooms;
  v_player integer;
  v_opponent integer;
  v_last_move_user uuid;
  v_wins integer;
  v_streak integer;
  v_reward integer := 0;
  v_claim public.coin_reward_claims%rowtype;
  v_winner_symbol text;
  v_loser_symbol text;
  v_loser_count integer;
  v_placed jsonb;
  v_board jsonb;
  v_has_adjacent_move boolean;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if auth.uid() not in (v_room.host_id,v_room.guest_id) then raise exception 'Not a player in this room'; end if;
  if p_winner_id not in (v_room.host_id,v_room.guest_id) then raise exception 'Invalid winner'; end if;
  if v_room.status <> 'playing' then
    if v_room.status = 'finished' then return v_room; end if;
    raise exception 'Game is not active';
  end if;

  if p_natural_finish then
    if coalesce(v_room.board_state->>'game','') = 'little-chess' then
      v_player := nullif(v_room.board_state->'lastAction'->>'player','')::integer;
      if v_player is null or v_player not in (1,2) then raise exception 'Winning move could not be verified'; end if;
      if (case when v_player=1 then v_room.host_id else v_room.guest_id end) <> p_winner_id then
        raise exception 'Winner does not match the recorded final move';
      end if;
      v_opponent := case when v_player=1 then 2 else 1 end;
      if not (
        (v_room.board_state->'kingPoints'->>v_opponent::text) is null
        or coalesce(v_room.board_state->'counts'->>v_opponent::text,'') = '0'
      ) then
        raise exception 'The recorded board is not in a verified winning state';
      end if;
    elsif coalesce(v_room.board_state->>'game','') = 'no-teen' then
      v_board := v_room.board_state->'board';
      v_placed := v_room.board_state->'placed';
      if jsonb_typeof(v_board) <> 'array' or jsonb_array_length(v_board) <> 24
         or coalesce((v_placed->>'W')::integer,0) < 9
         or coalesce((v_placed->>'B')::integer,0) < 9
         or coalesce((v_room.board_state->>'over')::boolean,false) is not true then
        raise exception 'NO TEEN final board is incomplete';
      end if;
      if v_room.current_turn = v_room.host_id then
        v_loser_symbol := 'W'; v_winner_symbol := 'B';
        if p_winner_id <> v_room.guest_id then raise exception 'Winner does not match the final turn'; end if;
      else
        v_loser_symbol := 'B'; v_winner_symbol := 'W';
        if p_winner_id <> v_room.host_id then raise exception 'Winner does not match the final turn'; end if;
      end if;
      select count(*) into v_loser_count
      from jsonb_array_elements_text(v_board) piece(value)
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
          from jsonb_array_elements_text(v_board) with ordinality as b(value,ord)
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
        if coalesce(v_has_adjacent_move,false) then
          raise exception 'NO TEEN board is not in a verified winning state';
        end if;
      end if;
    else
      raise exception 'Verified win rewards are not enabled for this game';
    end if;

    select gm.player_id into v_last_move_user
    from public.game_moves gm
    where gm.room_id=p_room_id
    order by gm.created_at desc,gm.id desc limit 1;
    if v_last_move_user is distinct from p_winner_id then
      raise exception 'Final move record does not match the winner';
    end if;
  end if;

  update public.game_rooms set status='finished',winner_id=p_winner_id,updated_at=now()
  where id=p_room_id returning * into v_room;

  if p_natural_finish then
    insert into public.player_wallets(user_id) values(p_winner_id) on conflict(user_id) do nothing;
    insert into public.coin_reward_claims(user_id,reward_type,claim_key,coins)
    values(p_winner_id,'match_win',p_room_id::text,50)
    on conflict(user_id,reward_type,claim_key) do nothing returning * into v_claim;

    insert into public.player_achievements(user_id,total_wins,current_win_streak,best_win_streak)
    values(p_winner_id,1,1,1)
    on conflict(user_id) do update set
      total_wins=public.player_achievements.total_wins+1,
      current_win_streak=public.player_achievements.current_win_streak+1,
      best_win_streak=greatest(public.player_achievements.best_win_streak,public.player_achievements.current_win_streak+1),
      updated_at=now()
    returning total_wins,current_win_streak into v_wins,v_streak;

    if v_claim.id is not null then
      update public.player_wallets set earned_coins=earned_coins+50,updated_at=now() where user_id=p_winner_id;
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(p_winner_id,'earned',50,'match_win','Online match victory',p_room_id::text);
    end if;
    if v_wins in (3,10) then
      v_reward := case when v_wins=3 then 50 else 100 end;
      insert into public.coin_reward_claims(user_id,reward_type,claim_key,coins)
      values(p_winner_id,'achievement','wins-'||v_wins,v_reward)
      on conflict(user_id,reward_type,claim_key) do nothing returning * into v_claim;
      if v_claim.id is not null then
        update public.player_wallets set earned_coins=earned_coins+v_reward,updated_at=now() where user_id=p_winner_id;
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(p_winner_id,'earned',v_reward,'achievement',v_wins||' wins achievement bonus','wins-'||v_wins);
      end if;
    end if;
    update public.player_achievements set current_win_streak=0,updated_at=now()
    where user_id=case when p_winner_id=v_room.host_id then v_room.guest_id else v_room.host_id end;
  else
    update public.player_achievements set current_win_streak=0,updated_at=now() where user_id=auth.uid();
  end if;
  return v_room;
end;
$function$


CREATE OR REPLACE FUNCTION public.get_coin_wallet()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_wallet public.player_wallets%rowtype;
begin
  if v_user is null then raise exception 'Please sign in to use your coin wallet.'; end if;
  perform public.ensure_starter_coin_wallet();
  perform public.refund_stale_coin_stakes();
  select * into v_wallet from public.player_wallets where user_id=v_user;
  return jsonb_build_object('earned_coins',v_wallet.earned_coins,
    'purchased_coins',v_wallet.purchased_coins,
    'total_coins',v_wallet.earned_coins+v_wallet.purchased_coins);
end;
$function$


CREATE OR REPLACE FUNCTION public.offer_game_draw(p_room_id uuid)
 RETURNS game_draw_offers
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_room public.game_rooms;
  v_offer public.game_draw_offers;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found or v_room.status<>'playing' then raise exception 'This match is not active'; end if;
  if auth.uid() not in (v_room.host_id,v_room.guest_id) then raise exception 'Not a player in this match'; end if;
  select * into v_offer from public.game_draw_offers where room_id=p_room_id for update;
  if found and v_offer.status='pending' and v_offer.expires_at>now() then
    raise exception 'A draw offer is already waiting for the other player';
  end if;
  insert into public.game_draw_offers(room_id,offered_by,status,created_at,expires_at)
  values(p_room_id,auth.uid(),'pending',now(),now()+interval '90 seconds')
  on conflict(room_id) do update set offered_by=excluded.offered_by,accepted_by=null,status='pending',
    created_at=now(),expires_at=now()+interval '90 seconds'
  returning * into v_offer;
  return v_offer;
end;
$function$


CREATE OR REPLACE FUNCTION public.refund_stale_coin_stakes()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_escrow public.coin_stake_escrows%rowtype;
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  for v_escrow in
    select e.* from public.coin_stake_escrows e
    join public.game_rooms r on r.id=e.room_id
    where e.status='held' and r.status='playing' and r.updated_at < now()-interval '24 hours'
    for update of e
  loop
    update public.player_wallets
      set earned_coins=earned_coins+v_escrow.host_earned_deducted,
          purchased_coins=purchased_coins+v_escrow.host_purchased_deducted,updated_at=now()
      where user_id=v_escrow.host_id;
    if v_escrow.host_earned_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(v_escrow.host_id,'earned',v_escrow.host_earned_deducted,'challenge_draw_refund','Stale match stake refund',v_escrow.room_id::text);
    end if;
    if v_escrow.host_purchased_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(v_escrow.host_id,'purchased',v_escrow.host_purchased_deducted,'challenge_draw_refund','Stale match stake refund',v_escrow.room_id::text);
    end if;
    if v_escrow.guest_id is not null then
      update public.player_wallets
        set earned_coins=earned_coins+v_escrow.guest_earned_deducted,
            purchased_coins=purchased_coins+v_escrow.guest_purchased_deducted,updated_at=now()
        where user_id=v_escrow.guest_id;
      if v_escrow.guest_earned_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.guest_id,'earned',v_escrow.guest_earned_deducted,'challenge_draw_refund','Stale match stake refund',v_escrow.room_id::text);
      end if;
      if v_escrow.guest_purchased_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.guest_id,'purchased',v_escrow.guest_purchased_deducted,'challenge_draw_refund','Stale match stake refund',v_escrow.room_id::text);
      end if;
    end if;
    update public.coin_stake_escrows set status='refunded',settled_at=now() where room_id=v_escrow.room_id;
    v_count := v_count+1;
  end loop;
  return v_count;
end;
$function$


CREATE OR REPLACE FUNCTION public.reserve_coin_stake_before_room_start()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_escrow public.coin_stake_escrows%rowtype;
  v_host_earned integer;
  v_host_purchased integer;
  v_guest_earned integer;
  v_guest_purchased integer;
  v_host_balance integer;
  v_guest_balance integer;
begin
  if old.status='waiting' and new.status='playing' and new.coin_stake>0 then
    if auth.uid() is distinct from new.guest_id then raise exception 'Only the invited opponent can accept this coin challenge'; end if;
    select * into v_escrow from public.coin_stake_escrows where room_id=new.id for update;
    if not found or v_escrow.status<>'pending' or v_escrow.host_id<>new.host_id or v_escrow.stake_per_player<>new.coin_stake then
      raise exception 'This coin challenge is no longer available';
    end if;
    insert into public.player_wallets(user_id) values(new.host_id),(new.guest_id) on conflict(user_id) do nothing;
    select earned_coins,purchased_coins into v_host_earned,v_host_purchased from public.player_wallets where user_id=new.host_id for update;
    select earned_coins,purchased_coins into v_guest_earned,v_guest_purchased from public.player_wallets where user_id=new.guest_id for update;
    v_host_balance:=coalesce(v_host_earned,0)+coalesce(v_host_purchased,0);
    v_guest_balance:=coalesce(v_guest_earned,0)+coalesce(v_guest_purchased,0);
    if v_host_balance<new.coin_stake then raise exception 'The host no longer has enough coins for this challenge'; end if;
    if v_guest_balance<new.coin_stake then raise exception 'You do not have enough coins to accept this challenge'; end if;
    v_escrow.host_earned_deducted:=least(v_host_earned,new.coin_stake);
    v_escrow.host_purchased_deducted:=new.coin_stake-v_escrow.host_earned_deducted;
    v_escrow.guest_earned_deducted:=least(v_guest_earned,new.coin_stake);
    v_escrow.guest_purchased_deducted:=new.coin_stake-v_escrow.guest_earned_deducted;
    update public.player_wallets set earned_coins=earned_coins-v_escrow.host_earned_deducted,
      purchased_coins=purchased_coins-v_escrow.host_purchased_deducted,updated_at=now() where user_id=new.host_id;
    update public.player_wallets set earned_coins=earned_coins-v_escrow.guest_earned_deducted,
      purchased_coins=purchased_coins-v_escrow.guest_purchased_deducted,updated_at=now() where user_id=new.guest_id;
    if v_escrow.host_earned_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(new.host_id,'earned',-v_escrow.host_earned_deducted,'challenge_stake','Virtual challenge stake reserved',new.id::text);
    end if;
    if v_escrow.host_purchased_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(new.host_id,'purchased',-v_escrow.host_purchased_deducted,'challenge_stake','Virtual challenge stake reserved',new.id::text);
    end if;
    if v_escrow.guest_earned_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(new.guest_id,'earned',-v_escrow.guest_earned_deducted,'challenge_stake','Virtual challenge stake accepted',new.id::text);
    end if;
    if v_escrow.guest_purchased_deducted>0 then
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(new.guest_id,'purchased',-v_escrow.guest_purchased_deducted,'challenge_stake','Virtual challenge stake accepted',new.id::text);
    end if;
    update public.coin_stake_escrows set guest_id=new.guest_id,
      host_earned_deducted=v_escrow.host_earned_deducted,host_purchased_deducted=v_escrow.host_purchased_deducted,
      guest_earned_deducted=v_escrow.guest_earned_deducted,guest_purchased_deducted=v_escrow.guest_purchased_deducted,
      status='held',held_at=now() where room_id=new.id;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.respond_game_draw(p_room_id uuid, p_accept boolean)
 RETURNS game_rooms
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_room public.game_rooms;
  v_offer public.game_draw_offers;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found or v_room.status<>'playing' then raise exception 'This match is not active'; end if;
  if auth.uid() not in (v_room.host_id,v_room.guest_id) then raise exception 'Not a player in this match'; end if;
  select * into v_offer from public.game_draw_offers where room_id=p_room_id for update;
  if not found or v_offer.status<>'pending' or v_offer.expires_at<=now() then raise exception 'The draw offer has expired'; end if;
  if auth.uid()=v_offer.offered_by then raise exception 'Only the opponent can respond to a draw offer'; end if;
  if not p_accept then
    update public.game_draw_offers set status='declined',accepted_by=auth.uid() where room_id=p_room_id;
    return v_room;
  end if;
  update public.game_draw_offers set status='accepted',accepted_by=auth.uid() where room_id=p_room_id;
  update public.game_rooms set status='finished',winner_id=null,updated_at=now()
  where id=p_room_id returning * into v_room;
  return v_room;
end;
$function$


CREATE OR REPLACE FUNCTION public.set_room_coin_stake(p_room_id uuid, p_stake integer)
 RETURNS game_rooms
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_room public.game_rooms;
  v_balance integer;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_stake not in (0,10,25,50,100) then raise exception 'Choose a challenge level of 0, 10, 25, 50 or 100 coins'; end if;
  select * into v_room from public.game_rooms where id=p_room_id for update;
  if not found then raise exception 'Room not found'; end if;
  if v_room.host_id is distinct from auth.uid() then raise exception 'Only the room host can choose the challenge level'; end if;
  if v_room.status <> 'waiting' then raise exception 'Challenge level must be chosen before the opponent joins'; end if;
  if v_room.coin_stake > 0 then
    if v_room.coin_stake=p_stake then return v_room; end if;
    raise exception 'A challenge level has already been selected for this room';
  end if;
  if p_stake=0 then return v_room; end if;
  perform public.ensure_starter_coin_wallet();
  select earned_coins+purchased_coins into v_balance from public.player_wallets where user_id=auth.uid();
  if coalesce(v_balance,0)<p_stake then raise exception 'Not enough coins for this challenge level'; end if;
  insert into public.coin_stake_escrows(room_id,host_id,stake_per_player)
  values(v_room.id,v_room.host_id,p_stake)
  on conflict(room_id) do update set stake_per_player=excluded.stake_per_player
  where public.coin_stake_escrows.status='pending';
  update public.game_rooms set coin_stake=p_stake,updated_at=now() where id=v_room.id returning * into v_room;
  return v_room;
end;
$function$


CREATE OR REPLACE FUNCTION public.settle_coin_stake_and_daily_mission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_escrow public.coin_stake_escrows%rowtype;
  v_user uuid;
  v_day text := (now() at time zone 'Asia/Karachi')::date::text;
  v_claim public.coin_reward_claims%rowtype;
begin
  if new.status<>'finished' or old.status='finished' then return new; end if;

  select * into v_escrow from public.coin_stake_escrows where room_id=new.id and status='held' for update;
  if found then
    if new.winner_id is null then
      update public.player_wallets set earned_coins=earned_coins+v_escrow.host_earned_deducted,
        purchased_coins=purchased_coins+v_escrow.host_purchased_deducted,updated_at=now() where user_id=v_escrow.host_id;
      update public.player_wallets set earned_coins=earned_coins+v_escrow.guest_earned_deducted,
        purchased_coins=purchased_coins+v_escrow.guest_purchased_deducted,updated_at=now() where user_id=v_escrow.guest_id;
      if v_escrow.host_earned_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.host_id,'earned',v_escrow.host_earned_deducted,'challenge_draw_refund','Draw refund',new.id::text);
      end if;
      if v_escrow.host_purchased_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.host_id,'purchased',v_escrow.host_purchased_deducted,'challenge_draw_refund','Draw refund',new.id::text);
      end if;
      if v_escrow.guest_earned_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.guest_id,'earned',v_escrow.guest_earned_deducted,'challenge_draw_refund','Draw refund',new.id::text);
      end if;
      if v_escrow.guest_purchased_deducted>0 then
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_escrow.guest_id,'purchased',v_escrow.guest_purchased_deducted,'challenge_draw_refund','Draw refund',new.id::text);
      end if;
      update public.coin_stake_escrows set status='refunded',settled_at=now() where room_id=new.id;
    else
      update public.player_wallets set earned_coins=earned_coins+(v_escrow.stake_per_player*2),updated_at=now()
      where user_id=new.winner_id;
      insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
      values(new.winner_id,'earned',v_escrow.stake_per_player*2,'challenge_win','Virtual challenge pot won',new.id::text);
      update public.coin_stake_escrows set status='settled',winner_id=new.winner_id,settled_at=now() where room_id=new.id;
    end if;
  end if;

  foreach v_user in array array[new.host_id,new.guest_id] loop
    if v_user is not null then
      insert into public.player_wallets(user_id) values(v_user) on conflict(user_id) do nothing;
      insert into public.coin_reward_claims(user_id,reward_type,claim_key,coins)
      values(v_user,'daily_mission',v_day,10)
      on conflict(user_id,reward_type,claim_key) do nothing returning * into v_claim;
      if v_claim.id is not null then
        update public.player_wallets set earned_coins=earned_coins+10,updated_at=now() where user_id=v_user;
        insert into public.coin_transactions(user_id,balance_type,amount,source,description,reference_id)
        values(v_user,'earned',10,'daily_mission','Daily mission: complete an online match',new.id::text);
      end if;
    end if;
  end loop;
  return new;
end;
$function$


drop trigger if exists reserve_coin_stake_before_room_start on public.game_rooms;
create trigger reserve_coin_stake_before_room_start before update of status on public.game_rooms
for each row execute function public.reserve_coin_stake_before_room_start();
drop trigger if exists settle_coin_stake_after_room_finish on public.game_rooms;
create trigger settle_coin_stake_after_room_finish after update of status on public.game_rooms
for each row execute function public.settle_coin_stake_and_daily_mission();

revoke all on function public.ensure_starter_coin_wallet() from public,anon;
grant execute on function public.ensure_starter_coin_wallet() to authenticated;
revoke all on function public.refund_stale_coin_stakes() from public,anon;
grant execute on function public.refund_stale_coin_stakes() to authenticated;
revoke all on function public.set_room_coin_stake(uuid,integer) from public,anon;
grant execute on function public.set_room_coin_stake(uuid,integer) to authenticated;
revoke all on function public.offer_game_draw(uuid) from public,anon;
grant execute on function public.offer_game_draw(uuid) to authenticated;
revoke all on function public.respond_game_draw(uuid,boolean) from public,anon;
grant execute on function public.respond_game_draw(uuid,boolean) to authenticated;
revoke all on function public.reserve_coin_stake_before_room_start() from public,anon,authenticated;
revoke all on function public.settle_coin_stake_and_daily_mission() from public,anon,authenticated;
