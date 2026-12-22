-- 067 · Ranking de analistas: regra da nota única para todos os gestores e contagem só de tarefa avulsa.
--
-- Só ACRESCENTA (uma tabela e uma função). Nada existente é alterado; o ranking anterior continua funcionando com esta migração aplicada.
-- Desfazer: drop function public.ranking_entregas(date, date); drop table public.ranking_config;
-- Idempotente.

create table if not exists public.ranking_config (
  id boolean primary key default true check (id),          -- uma única linha
  regra jsonb check (regra is null or jsonb_typeof(regra) = 'object'),   -- null = regra sugerida (src/ranking/regra.ts)
  alterado_por uuid references public.profiles(id) on delete set null,
  alterado_em timestamptz not null default now());
insert into public.ranking_config default values on conflict do nothing;
alter table public.ranking_config enable row level security;
drop policy if exists rkc_sel on public.ranking_config;
create policy rkc_sel on public.ranking_config for select to authenticated using ((select is_viewer_all()));
drop policy if exists rkc_upd on public.ranking_config;
create policy rkc_upd on public.ranking_config for update to authenticated using ((select is_manager())) with check ((select is_manager()));
revoke all on public.ranking_config from anon, authenticated;
grant select, update on public.ranking_config to authenticated;

-- Entregas por analista no período: só tarefa avulsa ('micro'). Projetos, recorrentes e o que a pessoa marcou como rotina ficam fora.
-- total = com data-alvo até hoje (canceladas fora); vencidas = ainda abertas com a data já passada. Mesma conta de cockpit_resumo.
create or replace function public.ranking_entregas(p_ini date, p_fim date) returns table (id uuid, total bigint, vencidas bigint)
language plpgsql stable security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini then raise exception 'Período inválido.'; end if;
  return query
    select p.id, coalesce(sum(m.quantidade - m.cancelado), 0)::bigint,
           coalesce(sum(m.a_iniciar + m.em_andamento) filter (where m.data_target < hoje), 0)::bigint
      from profiles p left join microdeliveries m on m.responsavel_id = p.id and m.tipo_projeto = 'micro' and m.criticidade <> 'recorrente'
           and not coalesce(m.rotina, false) and m.data_target between p_ini and least(p_fim, hoje)
     where p.ativo and p.perfil = 'analista' group by p.id;
end $$;
revoke all on function public.ranking_entregas(date, date) from public, anon;
grant execute on function public.ranking_entregas(date, date) to authenticated;
