-- Jornada 1:1: um ciclo por analista por mês, em 4 etapas (Pré-jogo, Início do jogo, Vai mudar!, Fim de jogo).
create table if not exists public.ciclos_1a1 (
  id uuid primary key default gen_random_uuid(),
  analista_id uuid not null references public.profiles(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  datas jsonb not null default '{}'::jsonb,          -- {"1":{"ini":"2026-12-01","fim":"2026-12-07"}, ...}
  etapas_ok smallint[] not null default '{}',         -- etapas marcadas como concluídas
  resultado text check (resultado in ('melhorou','manteve','piorou')),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (analista_id, mes)
);
create table if not exists public.ciclos_1a1_itens (
  id uuid primary key default gen_random_uuid(),
  ciclo_id uuid not null references public.ciclos_1a1(id) on delete cascade,
  etapa smallint not null check (etapa between 1 and 4),
  tipo text not null check (tipo in ('nota','oportunidade','acao','insight','foco','imagem')),
  texto text not null default '',
  imagem text,                                         -- caminho no bucket jornada-1a1
  feito boolean not null default false,
  ordem double precision not null default extract(epoch from now()),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ciclos_1a1_itens_ciclo on public.ciclos_1a1_itens (ciclo_id, etapa, ordem);

alter table public.ciclos_1a1 enable row level security;
alter table public.ciclos_1a1_itens enable row level security;
create policy c1a1_all on public.ciclos_1a1 for all using ((select public.is_manager())) with check ((select public.is_manager()));
create policy c1a1i_all on public.ciclos_1a1_itens for all using ((select public.is_manager())) with check ((select public.is_manager()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jornada-1a1', 'jornada-1a1', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;
create policy j1a1_sel on storage.objects for select using (bucket_id = 'jornada-1a1' and (select public.is_manager()));
create policy j1a1_ins on storage.objects for insert with check (bucket_id = 'jornada-1a1' and (select public.is_manager()));
create policy j1a1_del on storage.objects for delete using (bucket_id = 'jornada-1a1' and (select public.is_manager()));
