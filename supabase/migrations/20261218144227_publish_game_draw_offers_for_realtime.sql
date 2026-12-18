do $publication$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='game_draw_offers'
  ) then
    alter publication supabase_realtime add table public.game_draw_offers;
  end if;
end;
$publication$;