-- 048 · Caixa de ideias: anotações rápidas do post-it, que cada pessoa distribui depois no To do diário.
-- Só o dono vê e mexe nas próprias ideias. Idempotente.
create table if not exists public.caixa_ideias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  texto text not null check (length(btrim(texto)) between 1 and 500),
  criado_em timestamptz not null default now()
);
create index if not exists caixa_ideias_user_idx on public.caixa_ideias (user_id, criado_em);
alter table public.caixa_ideias enable row level security;
drop policy if exists ci_sel on public.caixa_ideias;
create policy ci_sel on public.caixa_ideias for select to authenticated using (is_active() and user_id = auth.uid());
drop policy if exists ci_ins on public.caixa_ideias;
create policy ci_ins on public.caixa_ideias for insert to authenticated with check (is_active() and user_id = auth.uid());
drop policy if exists ci_upd on public.caixa_ideias;
create policy ci_upd on public.caixa_ideias for update to authenticated using (is_active() and user_id = auth.uid()) with check (is_active() and user_id = auth.uid());
drop policy if exists ci_del on public.caixa_ideias;
create policy ci_del on public.caixa_ideias for delete to authenticated using (is_active() and user_id = auth.uid());
grant select, insert, update, delete on public.caixa_ideias to authenticated;
