-- End-to-end checks for payment approval, board issuance and four-match expiry.
do $test$
declare
  v_user uuid := '10000000-0000-4000-8000-000000000001';
  v_admin uuid := '20000000-0000-4000-8000-000000000002';
  v_request uuid;
  v_board uuid;
  v_room uuid;
  v_state public.premium_boards;
  v_destinations integer;
  i integer;
begin
  select count(*) into v_destinations from public.premium_payment_destinations
  where enabled and payment_method in ('jazzcash','easypaisa') and iban is not null;
  if v_destinations <> 2 then raise exception 'Expected both Premium Board payment destinations'; end if;

  insert into auth.users(id,email) values
    (v_user,'player@example.test'),
    (v_admin,'rana.aqib.0870@gmail.com');
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user,'email','player@example.test')::text,true);
  select (public.submit_premium_board_payment('jazzcash','TEST-TXN-1001')).id into v_request;

  -- A duplicate transaction reference must be rejected.
  begin
    perform public.submit_premium_board_payment('jazzcash','TEST-TXN-1001');
    raise exception 'Duplicate transaction reference was accepted';
  exception when others then
    if sqlerrm = 'Duplicate transaction reference was accepted' then raise; end if;
  end;

  -- A normal player must not be able to approve their own payment.
  begin
    perform public.review_premium_board_payment(v_request,true,'unauthorized');
    raise exception 'Non-admin approval was accepted';
  exception when others then
    if sqlerrm = 'Non-admin approval was accepted' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'email','rana.aqib.0870@gmail.com')::text,true);
  perform public.review_premium_board_payment(v_request,true,'CI test approval');
  select id into v_board from public.premium_boards where approved_payment_request_id=v_request;
  if v_board is null then raise exception 'Approved payment did not issue a board'; end if;

  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user,'email','player@example.test')::text,true);

  -- An abandoned match cannot consume a credit.
  insert into public.game_rooms(host_id,status,board_state)
  values(v_user,'waiting','{"game":"little-chess"}'::jsonb) returning id into v_room;
  perform public.attach_premium_board_to_room(v_room,v_board);
  update public.game_rooms set status='finished',winner_id=null where id=v_room;
  begin
    perform public.record_premium_board_match(v_room);
    raise exception 'An abandoned match was incorrectly counted';
  exception when others then
    if sqlerrm = 'An abandoned match was incorrectly counted' then raise; end if;
  end;

  for i in 1..4 loop
    insert into public.game_rooms(host_id,status,board_state)
    values(v_user,'waiting','{"game":"little-chess"}'::jsonb) returning id into v_room;
    perform public.attach_premium_board_to_room(v_room,v_board);
    update public.game_rooms set status='finished',winner_id=v_user,
      board_state=jsonb_build_object('game','little-chess','lastAction',jsonb_build_object('player',1))
      where id=v_room;
    insert into public.game_moves(room_id,player_id) values(v_room,v_user);
    select * into v_state from public.record_premium_board_match(v_room);
    if v_state.matches_used <> i then raise exception 'Expected % used matches, got %',i,v_state.matches_used; end if;
    -- Repeated completion callbacks for the same room must not double-count.
    select * into v_state from public.record_premium_board_match(v_room);
    if v_state.matches_used <> i then raise exception 'Repeated completion callback double-counted a match'; end if;
  end loop;

  if v_state.status <> 'expired' then raise exception 'Board did not expire after four matches'; end if;
  if (select count(*) from public.premium_board_match_usage where premium_board_id=v_board) <> 4 then
    raise exception 'Expected exactly four unique match usage records';
  end if;
end;
$test$;
