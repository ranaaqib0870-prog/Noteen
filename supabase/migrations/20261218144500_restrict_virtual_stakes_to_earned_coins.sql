do $patch$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def:=pg_get_functiondef('public.set_room_coin_stake(uuid,integer)'::regprocedure);
  v_old:='select earned_coins+purchased_coins into v_balance from public.player_wallets where user_id=auth.uid();';
  v_new:='select earned_coins into v_balance from public.player_wallets where user_id=auth.uid();';
  if position(v_old in v_def)=0 then raise exception 'Host earned-coin balance check not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_old:='Not enough coins for this challenge level';
  v_new:='Not enough earned coins for this virtual challenge level';
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;

  v_def:=pg_get_functiondef('public.reserve_coin_stake_before_room_start()'::regprocedure);
  v_old:='v_host_balance:=coalesce(v_host_earned,0)+coalesce(v_host_purchased,0);';
  v_new:='v_host_balance:=coalesce(v_host_earned,0);';
  if position(v_old in v_def)=0 then raise exception 'Host challenge balance calculation not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_old:='v_guest_balance:=coalesce(v_guest_earned,0)+coalesce(v_guest_purchased,0);';
  v_new:='v_guest_balance:=coalesce(v_guest_earned,0);';
  if position(v_old in v_def)=0 then raise exception 'Guest challenge balance calculation not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_old:='The host no longer has enough coins for this challenge';
  v_new:='The host no longer has enough earned coins for this virtual challenge';
  v_def:=replace(v_def,v_old,v_new);
  v_old:='You do not have enough coins to accept this challenge';
  v_new:='You do not have enough earned coins to accept this virtual challenge';
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
end;
$patch$;