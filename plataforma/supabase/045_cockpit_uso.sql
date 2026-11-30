-- 045 · Indicadores de comportamento de uso (lê log_atividade, migração 044). Consulta: Diretor, Gerente e Analista Sr.
-- Fuso fixo America/Sao_Paulo; só dias úteis (seg-sex); só ações do próprio analista no próprio item.
-- Faixas (padrão): manhã < 12h · tarde 12h–15h59 · fim do dia ≥ 16h · "última hora" ≥ 17h. Ajustáveis pelos parâmetros.
create or replace function public.cockpit_uso(p_ini date, p_fim date, p_h_tarde int default 12, p_h_fim int default 16, p_h_ultima int default 17) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb; tz constant text := 'America/Sao_Paulo';
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 120 then raise exception 'Período inválido (máx. 120 dias).'; end if;
  with base as (
    select l.usuario_id u, l.tipo, l.em, l.entidade_id, (l.em at time zone tz) loc
    from log_atividade l join profiles p on p.id = l.usuario_id and p.ativo and p.perfil in ('analista', 'guardiao')
    where l.em >= (p_ini::timestamp at time zone tz) and l.em < ((p_fim + 1)::timestamp at time zone tz)
      and extract(isodow from l.em at time zone tz) < 6 and l.tipo <> 'sessao' and (l.dono_id is null or l.dono_id = l.usuario_id)
  ), chk as (
    select u, em, entidade_id, loc::date dia, extract(hour from loc)::int h from base where tipo = 'check'
  ), win as (
    select c.*, (select count(*) from chk c2 where c2.u = c.u and c2.dia = c.dia and c2.em >= c.em and c2.em <= c.em + interval '3 minutes') n3 from chk c
  ), flag as (
    select w.* from win w where exists (select 1 from win s where s.u = w.u and s.dia = w.dia and s.n3 >= 5 and w.em >= s.em and w.em <= s.em + interval '3 minutes')
  ), clus as (
    select u, dia, sum(case when em - lag(em) over (partition by u, dia order by em) > interval '3 minutes' then 1 else 0 end) over (partition by u, dia order by em) g from flag
  ), horas as (
    select u, loc::date dia, extract(hour from loc)::int h, count(*) n from base group by 1, 2, 3
  ), jan as (
    select c.u, (b.iniciado_em is not null) com_bloco,
           (b.iniciado_em is not null and (c.em < b.iniciado_em or (b.finalizado_em is not null and c.em > b.finalizado_em))) fora
    from chk c join daily_tasks t on t.id = c.entidade_id join daily_blocks b on b.id = t.block_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome,
    'dias_uteis', dias_uteis_entre(p_ini, least(p_fim, (now() at time zone tz)::date)),
    'acoes', (select count(*) from base b where b.u = p.id),
    'dias_ativos', (select count(distinct dia) from horas h where h.u = p.id),
    'manha', (select coalesce(sum(n), 0) from horas h where h.u = p.id and h.h < p_h_tarde),
    'tarde', (select coalesce(sum(n), 0) from horas h where h.u = p.id and h.h >= p_h_tarde and h.h < p_h_fim),
    'fim', (select coalesce(sum(n), 0) from horas h where h.u = p.id and h.h >= p_h_fim),
    'checks', (select count(*) from chk c where c.u = p.id),
    'checks_ultima_hora', (select count(*) from chk c where c.u = p.id and c.h >= p_h_ultima),
    'checks_em_rajada', (select count(*) from flag f where f.u = p.id),
    'rajadas', (select count(distinct (dia, g)) from clus k where k.u = p.id),
    'janelas_media', (select round(avg(c), 1) from (select dia, count(*) c from horas h where h.u = p.id group by dia) q),
    'checks_com_bloco', (select count(*) from jan j where j.u = p.id and j.com_bloco),
    'checks_fora_janela', (select count(*) from jan j where j.u = p.id and j.fora),
    'primeiro_acesso_min', (select round(avg(extract(hour from a.primeiro_em at time zone tz) * 60 + extract(minute from a.primeiro_em at time zone tz)))
                            from acessos a where a.usuario_id = p.id and a.dia between p_ini and p_fim and a.origem = 'app' and extract(isodow from a.dia) < 6),
    'ultimo_acesso_min', (select round(avg(extract(hour from a.ultimo_em at time zone tz) * 60 + extract(minute from a.ultimo_em at time zone tz)))
                          from acessos a where a.usuario_id = p.id and a.dia between p_ini and p_fim and a.origem = 'app' and extract(isodow from a.dia) < 6)
  ) order by p.nome), '[]'::jsonb) into res
  from profiles p where p.ativo and p.perfil in ('analista', 'guardiao');
  return res;
end $$;

-- mapa de calor: ações por dia × hora de um analista
create or replace function public.cockpit_calor(p_user uuid, p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb; tz constant text := 'America/Sao_Paulo';
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 120 then raise exception 'Período inválido (máx. 120 dias).'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'hora', h, 'n', n, 'checks', ck) order by dia, h), '[]'::jsonb) into res from (
    select (em at time zone tz)::date dia, extract(hour from em at time zone tz)::int h, count(*) n, count(*) filter (where tipo = 'check') ck
    from log_atividade
    where usuario_id = p_user and tipo <> 'sessao' and (dono_id is null or dono_id = usuario_id)
      and em >= (p_ini::timestamp at time zone tz) and em < ((p_fim + 1)::timestamp at time zone tz)
    group by 1, 2) x;
  return res;
end $$;
revoke all on function public.cockpit_uso(date, date, int, int, int), public.cockpit_calor(uuid, date, date) from public, anon;
grant execute on function public.cockpit_uso(date, date, int, int, int), public.cockpit_calor(uuid, date, date) to authenticated;
