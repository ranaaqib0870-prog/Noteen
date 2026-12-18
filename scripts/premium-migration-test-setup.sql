-- Minimal Supabase-compatible schema for exercising the Premium Board migration in CI.
create extension if not exists pgcrypto;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text unique not null);
create or replace function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb
language sql stable
as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;

create table public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id),
  guest_id uuid references auth.users(id),
  status text not null default 'waiting',
  board_state jsonb not null default '{}'::jsonb,
  winner_id uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
create table public.game_moves (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.game_rooms(id),
  player_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
