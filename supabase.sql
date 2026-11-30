-- Cifra Studio: tabelas e regras de segurança.
-- Pode rodar no mesmo projeto de outro app: as tabelas têm o prefixo cifra_ e não mexem em nada que já existe.
-- Cole tudo no Supabase em SQL Editor > New query > Run.

create table if not exists public.cifra_folders (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  name       text not null,
  parent_id  text,
  created_at bigint,
  primary key (user_id, id)
);

create table if not exists public.cifra_songs (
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
alter table public.cifra_folders enable row level security;
alter table public.cifra_songs   enable row level security;

drop policy if exists "cifra: dono das pastas" on public.cifra_folders;
create policy "cifra: dono das pastas" on public.cifra_folders
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "cifra: dono das musicas" on public.cifra_songs;
create policy "cifra: dono das musicas" on public.cifra_songs
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- atualização em tempo real entre aparelhos
alter table public.cifra_folders replica identity full;
alter table public.cifra_songs   replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.cifra_folders, public.cifra_songs;
exception when duplicate_object then null; end $$;
