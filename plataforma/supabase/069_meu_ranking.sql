-- 069 · O analista vê a própria posição e a própria pontuação no ranking, sem nenhum dado dos colegas.
--
-- ranking_posicoes: uso INTERNO (ninguém da API executa). Medidas, nota e posição de todos, com a mesma conta de src/ranking/regra.ts.
-- meu_ranking: devolve só a linha de quem pergunta (posição, medidas) e quantas pessoas têm nota. A gestão pode pedir a de um analista (modo "Ver como").
-- Só ACRESCENTA. Desfazer: drop function public.meu_ranking(date, uuid); drop function public.ranking_posicoes(date, date);
-- Idempotente.

create or replace function public.ranking_posicoes(p_ini date, p_fim date)
returns table (id uuid, tem_carteira boolean, medidas jsonb, nota double precision, pos bigint)
language sql stable security definer set search_path = public as $$
  with lim as (select p_ini ini, least(p_fim, (now() at time zone 'America/Sao_Paulo')::date) fim, (now() at time zone 'America/Sao_Paulo')::date hoje),
  -- padrões iguais aos de REGRA em src/ranking/regra.ts; valem quando não há regra salva ou falta um campo
  pilares as (
    select k, greatest(0, least(100, coalesce(case when jsonb_typeof(c.regra #> array['peso', k]) = 'number' then (c.regra #>> array['peso', k])::float8 end, peso))) peso,
           greatest(0, least(100, coalesce(case when jsonb_typeof(c.regra #> array['meta', k]) = 'number' then (c.regra #>> array['meta', k])::float8 end, meta))) meta,
           greatest(0, least(9999, coalesce(case when jsonb_typeof(c.regra #> array['min', k]) = 'number' then (c.regra #>> array['min', k])::float8 end, minimo))) minimo
    from (values ('csat', 50::float8, 85::float8, 10::float8), ('entregas', 20, 95, 5), ('chamados', 15, 90, 5), ('jornada', 15, 95, 3)) d(k, peso, meta, minimo)
    left join ranking_config c on true
  ), cobertura as (
    select greatest(0, least(100, coalesce((select case when jsonb_typeof(regra -> 'cobertura') = 'number' then (regra ->> 'cobertura')::float8 end from ranking_config), 75))) v
  ), pessoas as (
    select p.id, p.nome, exists (select 1 from analista_clientes c where c.analista_id = p.id) tem_carteira from profiles p where p.ativo and p.perfil = 'analista'
  ), csat as (
    select c.analista_id, count(*) n, count(*) filter (where (b.linha->>'Avaliação CSAT')::numeric >= 4) ok
    from csat_base b join analista_clientes c on lower(trim(c.cliente)) = lower(trim(b.linha->>'Operação')), lim
    where (b.linha->>'Dia da pesquisa') ~ '^\d{2}/\d{2}/\d{4}' and coalesce(b.linha->>'Avaliação CSAT', '') ~ '^[1-5]$'
      and lower(trim(b.linha->>'Módulo')) = 'performance'
      and to_date(substr(b.linha->>'Dia da pesquisa', 1, 10), 'DD/MM/YYYY') between lim.ini and lim.fim
    group by 1
  ), entregas as (
    select m.responsavel_id, sum(m.quantidade - m.cancelado) n, coalesce(sum(m.a_iniciar + m.em_andamento) filter (where m.data_target < lim.hoje), 0) vencidas
    from microdeliveries m, lim
    where m.tipo_projeto = 'micro' and m.criticidade <> 'recorrente' and not coalesce(m.rotina, false) and m.data_target between lim.ini and lim.fim group by 1
  ), chamados as (
    select c.analista_id, count(*) n, count(*) filter (where ch.prazo = 'Fora do prazo') fora
    from backlog_chamados ch join analista_clientes c on lower(trim(c.cliente)) = lower(trim(ch.cliente)), lim
    where ch.data_ref between lim.ini and lim.fim group by 1
  ), jornada as (
    select r.user_id, count(distinct r.data) ok from daily_records r, lim where r.data between lim.ini and lim.fim and extract(isodow from r.data) < 6 group by 1
  ), medidas as (
    select p.id, x.k, x.n::float8 n, x.ok::float8 ok
    from pessoas p cross join lim
    left join csat s on s.analista_id = p.id left join entregas e on e.responsavel_id = p.id
    left join chamados h on h.analista_id = p.id left join jornada j on j.user_id = p.id
    cross join lateral (values ('csat', coalesce(s.n, 0), coalesce(s.ok, 0)), ('entregas', coalesce(e.n, 0), coalesce(e.n, 0) - coalesce(e.vencidas, 0)),
      ('chamados', coalesce(h.n, 0), coalesce(h.n, 0) - coalesce(h.fora, 0)), ('jornada', dias_uteis_entre(lim.ini, lim.fim), coalesce(j.ok, 0))) x(k, n, ok)
  ), pontuadas as (
    select m.*, i.peso, case when m.n > 0 and m.n >= i.minimo then
        case when i.meta > 0 then greatest(0, least(1, (greatest(0, least(100, m.ok / m.n * 100)) - i.meta / 2) / (i.meta / 2))) * 100 else 100 end end pts
    from medidas m join pilares i using (k)
  ), notas as (
    select q.id, jsonb_object_agg(q.k, jsonb_build_object('n', q.n, 'ok', q.ok)) medidas,
      case when sum(q.peso) filter (where q.pts is not null) > 0
            and sum(q.peso) filter (where q.pts is not null) / sum(q.peso) * 100 + 1e-9 >= (select v from cobertura)
           then sum(q.peso * q.pts) / sum(q.peso) filter (where q.pts is not null) end nota
    from pontuadas q group by q.id
  )
  select p.id, p.tem_carteira, n.medidas, n.nota,
         case when n.nota is not null then row_number() over (order by round(n.nota::numeric, 9) desc nulls last, p.nome) end
  from pessoas p join notas n on n.id = p.id;
$$;
revoke all on function public.ranking_posicoes(date, date) from public, anon, authenticated;

create or replace function public.meu_ranking(p_mes date, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare alvo uuid := auth.uid(); mes date := date_trunc('month', p_mes)::date; primeiro constant date := date '2026-11-01'; res jsonb;
begin
  if p_id is not null and p_id is distinct from alvo then
    if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
    alvo := p_id;
  end if;
  if not exists (select 1 from profiles where id = alvo and ativo and perfil = 'analista') then raise exception 'Sem permissão.'; end if;
  if mes is null or mes < primeiro or mes > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Mês inválido.'; end if;
  select jsonb_build_object('regra', (select regra from ranking_config),
    'atual', (select jsonb_build_object('tem_carteira', r.tem_carteira, 'medidas', r.medidas, 'pos', r.pos, 'com_nota', r.com_nota)
              from (select x.*, count(x.nota) over () com_nota from ranking_posicoes(mes, (mes + interval '1 month - 1 day')::date) x) r where r.id = alvo),
    'anterior', case when mes > primeiro then (select jsonb_build_object('tem_carteira', r.tem_carteira, 'medidas', r.medidas, 'pos', r.pos)
              from ranking_posicoes((mes - interval '1 month')::date, mes - 1) r where r.id = alvo) end) into res;
  return res;
end $$;
revoke all on function public.meu_ranking(date, uuid) from public, anon;
grant execute on function public.meu_ranking(date, uuid) to authenticated;
