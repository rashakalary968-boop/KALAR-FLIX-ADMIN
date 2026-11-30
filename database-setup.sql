

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  role text not null default 'user'
    check (role in ('user','admin')),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.movies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  poster_url text,
  video_url text,
  genre text,
  release_year integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.movies enable row level security;

create or replace function public.is_kalar_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

revoke all on function public.is_kalar_admin() from public;
grant execute on function public.is_kalar_admin() to authenticated;

drop policy if exists "profile_read_policy" on public.profiles;
create policy "profile_read_policy"
on public.profiles for select to authenticated
using (auth.uid() = id or public.is_kalar_admin());

drop policy if exists "movie_read_policy" on public.movies;
create policy "movie_read_policy"
on public.movies for select to authenticated
using (is_active = true or public.is_kalar_admin());

drop policy if exists "movie_admin_insert" on public.movies;
create policy "movie_admin_insert"
on public.movies for insert to authenticated
with check (public.is_kalar_admin());

drop policy if exists "movie_admin_update" on public.movies;
create policy "movie_admin_update"
on public.movies for update to authenticated
using (public.is_kalar_admin())
with check (public.is_kalar_admin());

drop policy if exists "movie_admin_delete" on public.movies;
create policy "movie_admin_delete"
on public.movies for delete to authenticated
using (public.is_kalar_admin());

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.movies to authenticated;
