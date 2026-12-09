-- 057 · Módulo "Cadastro de metas": base de metas (campanha × KPI), resumo calculado na tela,
-- edição por filtro (uma ou várias linhas), nova base pelo próprio módulo e histórico de alterações.

-- Quem pode editar metas além dos gestores, e quem enxerga só este módulo.
alter table public.profiles add column if not exists edita_metas boolean not null default false;
alter table public.profiles add column if not exists so_metas boolean not null default false;

create or replace function public.pode_cadmetas() returns boolean
language sql stable security definer set search_path = public as $$
  select is_manager() or exists (select 1 from profiles where id = auth.uid() and ativo and (edita_metas or so_metas))
$$;

-- Base: uma linha por campanha × KPI, na ordem da planilha. Meta guardada com valor + formato do Excel
-- (meta_num = número/serial de hora; meta_txt = texto digitado; meta_fmt = formato numérico da célula).
create table if not exists public.cadmetas_base (
  id bigint generated always as identity primary key,
  linha int not null,
  campanha text, kpi text,
  meta_num double precision, meta_txt text, meta_fmt text,
  mes text, periodo text, produto text, tipo text,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.profiles(id)
);
create index if not exists cadmetas_base_linha on public.cadmetas_base(linha);
create index if not exists cadmetas_base_produto on public.cadmetas_base(produto, kpi);

create table if not exists public.cadmetas_importacoes (
  id bigint generated always as identity primary key,
  arquivo text, linhas int not null,
  criado_por uuid references public.profiles(id),
  criado_em timestamptz not null default now()
);

create table if not exists public.cadmetas_historico (
  id bigint generated always as identity primary key,
  base_id bigint, campanha text, kpi text, produto text,
  de jsonb, para jsonb,
  usuario uuid references public.profiles(id),
  em timestamptz not null default now()
);
create index if not exists cadmetas_historico_em on public.cadmetas_historico(em desc);

alter table public.cadmetas_base enable row level security;
alter table public.cadmetas_importacoes enable row level security;
alter table public.cadmetas_historico enable row level security;

drop policy if exists cmb_sel on public.cadmetas_base;
create policy cmb_sel on public.cadmetas_base for select using (is_active());
drop policy if exists cmi_sel on public.cadmetas_importacoes;
create policy cmi_sel on public.cadmetas_importacoes for select using (is_active());
drop policy if exists cmh_sel on public.cadmetas_historico;
create policy cmh_sel on public.cadmetas_historico for select using (is_active());
-- gravações só pelas funções abaixo (que conferem pode_cadmetas)

-- Define a meta de uma ou várias linhas (edição em lote pelo filtro). Devolve quantas mudaram.
create or replace function public.cadmetas_definir(p_ids bigint[], p_num double precision, p_txt text, p_fmt text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_cadmetas() then raise exception 'Você não tem permissão para alterar metas.'; end if;
  p_txt := nullif(trim(p_txt), '');
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Selecione no máximo 5.000 linhas por vez.'; end if;
  insert into cadmetas_historico(base_id, campanha, kpi, produto, de, para, usuario)
    select id, campanha, kpi, produto,
           jsonb_build_object('num', meta_num, 'txt', meta_txt, 'fmt', meta_fmt),
           jsonb_build_object('num', p_num, 'txt', p_txt, 'fmt', p_fmt), auth.uid()
    from cadmetas_base
    where id = any(p_ids) and (meta_num, meta_txt, meta_fmt) is distinct from (p_num, p_txt, p_fmt);
  update cadmetas_base set meta_num = p_num, meta_txt = p_txt, meta_fmt = p_fmt, atualizado_em = now(), atualizado_por = auth.uid()
    where id = any(p_ids) and (meta_num, meta_txt, meta_fmt) is distinct from (p_num, p_txt, p_fmt);
  get diagnostics n = row_count;
  return n;
end $$;

-- Substitui a base inteira por uma planilha nova (tudo ou nada).
create or replace function public.cadmetas_substituir(p_arquivo text, p_linhas jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_cadmetas() then raise exception 'Você não tem permissão para subir a base de metas.'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'A planilha não tem linhas.'; end if;
  if jsonb_array_length(p_linhas) > 50000 then raise exception 'A planilha passou de 50.000 linhas.'; end if;
  delete from cadmetas_base where true;
  insert into cadmetas_base(linha, campanha, kpi, meta_num, meta_txt, meta_fmt, mes, periodo, produto, tipo, atualizado_por)
    select x.linha, nullif(trim(x.campanha), ''), nullif(trim(x.kpi), ''), x.meta_num, nullif(x.meta_txt, ''), x.meta_fmt,
           nullif(x.mes, ''), nullif(x.periodo, ''), nullif(trim(x.produto), ''), nullif(trim(x.tipo), ''), auth.uid()
    from jsonb_to_recordset(p_linhas) as x(linha int, campanha text, kpi text, meta_num double precision, meta_txt text, meta_fmt text, mes text, periodo text, produto text, tipo text);
  get diagnostics n = row_count;
  insert into cadmetas_importacoes(arquivo, linhas, criado_por) values (left(p_arquivo, 200), n, auth.uid());
  return n;
end $$;

revoke all on function public.cadmetas_definir(bigint[], double precision, text, text) from public, anon;
revoke all on function public.cadmetas_substituir(text, jsonb) from public, anon;
grant execute on function public.cadmetas_definir(bigint[], double precision, text, text) to authenticated;
grant execute on function public.cadmetas_substituir(text, jsonb) to authenticated;
grant execute on function public.pode_cadmetas() to authenticated;
