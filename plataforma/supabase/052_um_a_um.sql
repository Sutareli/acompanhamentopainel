-- 052 · 1:1 com analistas: registro de cada conversa (3 blocos: validação, acompanhamento, brainstorm e combinados).
-- Só gestores (is_manager: Analista Sr e Gerente) leem e escrevem. O analista não vê as anotações. Idempotente.
create table if not exists public.um_a_um (
  id uuid primary key default gen_random_uuid(),
  analista_id uuid not null references public.profiles(id) on delete cascade,
  data date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  periodo_ini date, periodo_fim date,
  status text not null default 'rascunho' check (status in ('rascunho','concluido')),
  conteudo jsonb not null default '{}'::jsonb,
  snapshot jsonb,
  proxima_data date,
  criado_por uuid default auth.uid() references public.profiles(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists um_a_um_analista_idx on public.um_a_um (analista_id, data desc);
alter table public.um_a_um enable row level security;
drop policy if exists uu_sel on public.um_a_um; drop policy if exists uu_ins on public.um_a_um;
drop policy if exists uu_upd on public.um_a_um; drop policy if exists uu_del on public.um_a_um;
create policy uu_sel on public.um_a_um for select to authenticated using (is_manager());
create policy uu_ins on public.um_a_um for insert to authenticated with check (is_manager());
create policy uu_upd on public.um_a_um for update to authenticated using (is_manager()) with check (is_manager());
create policy uu_del on public.um_a_um for delete to authenticated using (is_manager());
grant select, insert, update, delete on public.um_a_um to authenticated;
