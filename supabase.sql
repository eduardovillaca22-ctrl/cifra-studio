-- Cifra Studio: tabelas e regras de segurança.
-- Cole tudo no Supabase em SQL Editor > New query > Run.

create table if not exists public.folders (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  name       text not null,
  parent_id  text,
  created_at bigint,
  primary key (user_id, id)
);

create table if not exists public.songs (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  folder_id  text,
  title      text,
  artist     text,
  data       jsonb not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

-- cada pessoa só enxerga e altera as próprias cifras
alter table public.folders enable row level security;
alter table public.songs   enable row level security;

drop policy if exists "dono das pastas" on public.folders;
create policy "dono das pastas" on public.folders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "dono das musicas" on public.songs;
create policy "dono das musicas" on public.songs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- atualização em tempo real entre aparelhos
alter table public.folders replica identity full;
alter table public.songs   replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.folders, public.songs;
exception when duplicate_object then null; end $$;
