alter table public.coin_stake_escrows enable row level security;
revoke all on public.coin_stake_escrows from anon,authenticated;
create index if not exists coin_stake_escrows_status_idx on public.coin_stake_escrows(status,held_at);