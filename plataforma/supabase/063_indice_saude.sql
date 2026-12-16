-- 063 · Índice de Saúde do ROCCO
--  · saude_registros: o que o analista registra por operação e mês (assertividade, aderência, engajamento, fase, observação)
--  · saude_indice(p_mes): junta o registro com o C-SAT (Performance e Executiva) e os chamados do mês, por operação da carteira
--  O cálculo da nota fica no app (src/lib/saude.ts), para que pesos e limites possam ser calibrados sem nova migração.
-- Idempotente; não apaga dados.

create table if not exists public.saude_registros (
  id uuid primary key default gen_random_uuid(),
  cliente text not null check (length(trim(cliente)) between 1 and 120),
  mes date not null check (extract(day from mes) = 1),
  assertividade numeric(5,2) check (assertividade between 0 and 100),
  aderencia numeric(5,2) check (aderencia between 0 and 100),
  embaixador_participou boolean,
  foi_aos_labs boolean,
  fase text check (fase in ('laboratorio', 'assistida', 'sustentacao')),
  observacao text check (length(observacao) <= 1000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.profiles(id) on delete set null);
create unique index if not exists saude_registros_cliente_mes on public.saude_registros (lower(trim(cliente)), mes);

-- Quem cuida da operação: o analista da carteira (ou a gestão)
create or replace function public.saude_pode_editar(p_cliente text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_active() and (is_manager() or exists (
    select 1 from analista_clientes c where lower(trim(c.cliente)) = lower(trim(p_cliente)) and c.analista_id = auth.uid()))
$$;

create or replace function public.saude_registros_carimbo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now(); new.atualizado_por := auth.uid();
  return new;
end $$;
drop trigger if exists saude_registros_carimbo on public.saude_registros;
create trigger saude_registros_carimbo before insert or update on public.saude_registros
  for each row execute function public.saude_registros_carimbo();

alter table public.saude_registros enable row level security;
drop policy if exists sr_sel on public.saude_registros; drop policy if exists sr_ins on public.saude_registros;
drop policy if exists sr_upd on public.saude_registros; drop policy if exists sr_del on public.saude_registros;
create policy sr_sel on public.saude_registros for select to authenticated using (is_active() and (is_viewer_all() or saude_pode_editar(cliente)));
create policy sr_ins on public.saude_registros for insert to authenticated with check (saude_pode_editar(cliente));
create policy sr_upd on public.saude_registros for update to authenticated using (saude_pode_editar(cliente)) with check (saude_pode_editar(cliente));
create policy sr_del on public.saude_registros for delete to authenticated using (is_manager());

-- Dados do mês por operação da carteira. Gestão vê todas; o analista vê as dele.
create or replace function public.saude_indice(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ini date := date_trunc('month', p_mes)::date; fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date; res jsonb;
begin
  if not is_active() then raise exception 'Sem permissão.'; end if;
  with carteira as (
    select c.cliente, c.analista_id, p.nome analista_nome from analista_clientes c left join profiles p on p.id = c.analista_id
    where is_viewer_all() or c.analista_id = auth.uid()
  ), cs as (
    select lower(trim(linha->>'Operação')) k, lower(coalesce(linha->>'Módulo', '')) modulo, (linha->>'Avaliação CSAT')::int nota
    from csat_base
    where (linha->>'Dia da pesquisa') ~ '^\d{2}/\d{2}/\d{4}' and coalesce(linha->>'Avaliação CSAT', '') ~ '^[1-5]$'
      and to_date(substr(linha->>'Dia da pesquisa', 1, 10), 'DD/MM/YYYY') between ini and fim
  ), ch as (
    select lower(trim(cliente)) k, prazo, coalesce(reincidente, false) reinc
    from backlog_chamados
    where data_identificacao between ini and fim and not coalesce(expurgado, false)
      and coalesce(status, '') not in ('5 - Cancelado', '6 - Improcedente')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', ca.cliente, 'analista_id', ca.analista_id, 'analista_nome', ca.analista_nome,
      'registro', (select to_jsonb(r) - 'id' from saude_registros r where lower(trim(r.cliente)) = lower(trim(ca.cliente)) and r.mes = ini),
      'csat_perf_n', (select count(*) from cs where cs.k = lower(trim(ca.cliente)) and cs.modulo = 'performance'),
      'csat_perf_prom', (select count(*) from cs where cs.k = lower(trim(ca.cliente)) and cs.modulo = 'performance' and nota >= 4),
      'csat_exec_n', (select count(*) from cs where cs.k = lower(trim(ca.cliente)) and cs.modulo = 'executive'),
      'csat_exec_prom', (select count(*) from cs where cs.k = lower(trim(ca.cliente)) and cs.modulo = 'executive' and nota >= 4),
      'ch_total', (select count(*) from ch where ch.k = lower(trim(ca.cliente))),
      'ch_com_prazo', (select count(*) from ch where ch.k = lower(trim(ca.cliente)) and ch.prazo is not null),
      'ch_no_prazo', (select count(*) from ch where ch.k = lower(trim(ca.cliente)) and ch.prazo = 'Dentro do prazo'),
      'ch_reincidentes', (select count(*) from ch where ch.k = lower(trim(ca.cliente)) and ch.reinc)
    ) order by ca.cliente), '[]'::jsonb) into res
  from carteira ca;
  return res;
end $$;
revoke all on function public.saude_indice(date) from public;
grant execute on function public.saude_indice(date) to authenticated;
