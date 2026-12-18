revoke execute on function public.attach_premium_board_to_room(uuid, uuid) from public, anon;
revoke execute on function public.record_premium_board_match(uuid) from public, anon;
revoke execute on function public.submit_premium_board_payment(text, text) from public, anon;
revoke execute on function public.review_premium_board_payment(uuid, boolean, text) from public, anon;
grant execute on function public.attach_premium_board_to_room(uuid, uuid) to authenticated;
grant execute on function public.record_premium_board_match(uuid) to authenticated;
grant execute on function public.submit_premium_board_payment(text, text) to authenticated;
grant execute on function public.review_premium_board_payment(uuid, boolean, text) to authenticated;