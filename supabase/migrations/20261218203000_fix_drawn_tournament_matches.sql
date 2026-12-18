create or replace function public.handle_gaming_tournament_match_finish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match public.gaming_tournament_matches;
begin
  if new.status <> 'finished' or old.status = 'finished' then
    return new;
  end if;

  select * into v_match
  from public.gaming_tournament_matches
  where room_id = new.id
  for update;

  if not found then
    return new;
  end if;

  -- A mutually accepted draw is a replay, not a tournament win.
  -- Release the finished room and make the same pairing playable again.
  if new.winner_id is null then
    update public.gaming_tournament_matches
    set room_id = null,
        winner_id = null,
        status = 'ready'
    where id = v_match.id;

    return new;
  end if;

  update public.gaming_tournament_matches
  set winner_id = new.winner_id,
      status = 'completed'
  where id = v_match.id;

  if v_match.next_match_id is not null then
    update public.gaming_tournament_matches
    set player1_id = case when v_match.next_slot = 'player1' then new.winner_id else player1_id end,
        player2_id = case when v_match.next_slot = 'player2' then new.winner_id else player2_id end,
        status = case
          when (case when v_match.next_slot = 'player1' then player2_id else player1_id end) is not null then 'ready'
          else 'waiting'
        end
    where id = v_match.next_match_id;
  else
    update public.gaming_tournaments
    set status = 'completed',
        completed_at = now()
    where id = v_match.tournament_id;
  end if;

  return new;
end;
$function$;

-- Repair any tournament draw that finished before this trigger fix.
update public.gaming_tournament_matches tm
set room_id = null,
    winner_id = null,
    status = 'ready'
from public.game_rooms gr
where tm.room_id = gr.id
  and tm.status = 'playing'
  and gr.status = 'finished'
  and gr.winner_id is null;
