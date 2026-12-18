do $patch$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def:=pg_get_functiondef('public.finish_game_room(uuid,uuid,boolean)'::regprocedure);
  v_old:='if p_winner_id not in (v_room.host_id,v_room.guest_id) then raise exception ''Invalid winner''; end if;';
  v_new:='if p_winner_id is null or p_winner_id not in (v_room.host_id,v_room.guest_id) then raise exception ''Invalid winner. Draws require both players to agree.''; end if;';
  if position(v_old in v_def)=0 then raise exception 'Winner validation point not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
end;
$patch$;