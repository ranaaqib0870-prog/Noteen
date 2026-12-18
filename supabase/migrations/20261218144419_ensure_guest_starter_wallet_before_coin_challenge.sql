do $patch$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def:=pg_get_functiondef('public.reserve_coin_stake_before_room_start()'::regprocedure);
  v_old:='if auth.uid() is distinct from new.guest_id then raise exception ''Only the invited opponent can accept this coin challenge''; end if;'||E'\n    select * into v_escrow';
  v_new:='if auth.uid() is distinct from new.guest_id then raise exception ''Only the invited opponent can accept this coin challenge''; end if;'||E'\n    perform public.ensure_starter_coin_wallet();'||E'\n    select * into v_escrow';
  if position(v_old in v_def)=0 then raise exception 'Guest starter-wallet insertion point not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
end;
$patch$;