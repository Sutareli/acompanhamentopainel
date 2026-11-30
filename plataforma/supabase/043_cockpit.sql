-- 043 · Cockpit de acompanhamento dos analistas
--  · carteira de clientes por analista (cada cliente tem um responsável)
--  · registro de horários de uso (pings) para a linha do tempo
--  · RPCs: cockpit_resumo, cockpit_dias, cockpit_csat, cockpit_timeline  (consulta: Diretor, Gerente e Analista Sr)
-- Idempotente; não apaga dados.

create table if not exists public.analista_clientes (
  cliente text not null check (length(trim(cliente)) between 1 and 120),
  analista_id uuid not null references public.profiles(id) on delete cascade,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.profiles(id) on delete set null);
create unique index if not exists analista_clientes_cliente on public.analista_clientes (lower(trim(cliente)));
create index if not exists analista_clientes_analista on public.analista_clientes (analista_id);
alter table public.analista_clientes enable row level security;
drop policy if exists ac_sel on public.analista_clientes; drop policy if exists ac_ins on public.analista_clientes;
drop policy if exists ac_upd on public.analista_clientes; drop policy if exists ac_del on public.analista_clientes;
create policy ac_sel on public.analista_clientes for select to authenticated using (is_active() and (is_viewer_all() or analista_id = auth.uid()));
create policy ac_ins on public.analista_clientes for insert to authenticated with check (is_manager());
create policy ac_upd on public.analista_clientes for update to authenticated using (is_manager()) with check (is_manager());
create policy ac_del on public.analista_clientes for delete to authenticated using (is_manager());

-- Horários de uso: um registro a cada "ping" da plataforma aberta (a cada ~10 min com a aba visível). Guarda 120 dias.
create table if not exists public.acesso_pings (
  usuario_id uuid not null references public.profiles(id) on delete cascade,
  em timestamptz not null default now(),
  primary key (usuario_id, em));
create index if not exists acesso_pings_em on public.acesso_pings (em);
alter table public.acesso_pings enable row level security;
drop policy if exists ap_sel on public.acesso_pings;
create policy ap_sel on public.acesso_pings for select to authenticated using (is_viewer_all() or usuario_id = auth.uid());
-- sem política de escrita: somente registrar_acesso() grava

create or replace function public.registrar_acesso() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if uid is null or not exists (select 1 from profiles where id = uid and ativo) then return; end if;
  insert into acessos (usuario_id, dia, primeiro_em, ultimo_em, pings, origem) values (uid, hoje, now(), now(), 1, 'app')
  on conflict (usuario_id, dia) do update set ultimo_em = now(), pings = acessos.pings + 1, origem = 'app',
    primeiro_em = case when acessos.origem = 'historico' then least(acessos.primeiro_em, now()) else acessos.primeiro_em end;
  insert into acesso_pings (usuario_id, em) values (uid, now()) on conflict do nothing;
  if random() < 0.02 then delete from acesso_pings where em < now() - interval '120 days'; end if;
end $$;
revoke all on function public.registrar_acesso() from public, anon;
grant execute on function public.registrar_acesso() to authenticated;

-- dias úteis (seg-sex, fora feriados) entre duas datas
create or replace function public.dias_uteis_entre(p_ini date, p_fim date) returns int
language sql stable set search_path = public as $$
  select count(*)::int from generate_series(p_ini, p_fim, interval '1 day') d
  where extract(isodow from d) < 6 and not exists (select 1 from feriados f where f.data = d::date)
$$;

-- time analisado: analistas e guardiões ativos
create or replace function public.cockpit_resumo(p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; fim date; res jsonb;
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini then raise exception 'Período inválido.'; end if;
  if p_fim - p_ini > 400 then raise exception 'Período muito longo (máx. 400 dias).'; end if;
  fim := least(p_fim, hoje);
  select coalesce(jsonb_agg(x order by x->>'nome'), '[]'::jsonb) into res from (
    select jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'perfil', p.perfil,
      'dias_uteis', dias_uteis_entre(p_ini, fim),
      'dias_com_acesso', (select count(*) from acessos a where a.usuario_id = p.id and a.dia between p_ini and fim and extract(isodow from a.dia) < 6
                          and not exists (select 1 from feriados f where f.data = a.dia)),
      'dias_com_jornada', (select count(distinct r.data) from daily_records r where r.user_id = p.id and r.data between p_ini and fim and extract(isodow from r.data) < 6),
      'tarefas', (select count(*) from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                  where t.user_id = p.id and r.data between p_ini and fim),
      'feitas', (select count(*) from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                 where t.user_id = p.id and t.concluida and r.data between p_ini and fim),
      'fixas', (select count(*) from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                where t.user_id = p.id and t.fixa_id is not null and r.data between p_ini and fim),
      'fixas_feitas', (select count(*) from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                       where t.user_id = p.id and t.fixa_id is not null and t.concluida and r.data between p_ini and fim),
      'blocos_finalizados', (select count(*) from daily_blocks b join daily_records r on r.id = b.daily_record_id
                             where b.user_id = p.id and b.finalizado_em is not null and r.data between p_ini and fim),
      'primeiro_acesso_min', (select round(avg(extract(hour from a.primeiro_em at time zone 'America/Sao_Paulo') * 60 + extract(minute from a.primeiro_em at time zone 'America/Sao_Paulo')))
                              from acessos a where a.usuario_id = p.id and a.dia between p_ini and fim and a.origem = 'app'),
      'primeiro_check_min', (select round(avg(m)) from (select min(extract(hour from t.concluida_em at time zone 'America/Sao_Paulo') * 60 + extract(minute from t.concluida_em at time zone 'America/Sao_Paulo')) m
                              from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                              where t.user_id = p.id and t.concluida_em is not null and r.data between p_ini and fim group by r.data) q),
      'ativ_prazo', (select coalesce(sum(m.quantidade - m.cancelado), 0) from microdeliveries m where m.responsavel_id = p.id and m.data_target between p_ini and fim and m.data_target <= hoje),
      'ativ_perdidas', (select coalesce(sum(m.a_iniciar + m.em_andamento), 0) from microdeliveries m where m.responsavel_id = p.id and m.data_target between p_ini and fim and m.data_target < hoje),
      'ativ_abertas', (select coalesce(sum(m.a_iniciar + m.em_andamento), 0) from microdeliveries m where m.responsavel_id = p.id),
      'ativ_atrasadas_total', (select coalesce(sum(m.a_iniciar + m.em_andamento), 0) from microdeliveries m where m.responsavel_id = p.id and m.data_target < hoje),
      'melhorias_abertas', (select count(*) from backlog_melhorias b where b.responsavel_id = p.id and b.status <> 'Concluído'),
      'melhorias_atrasadas', (select count(*) from backlog_melhorias b where b.responsavel_id = p.id and b.status <> 'Concluído' and b.data_termino < hoje),
      'clientes', (select coalesce(jsonb_agg(c.cliente order by c.cliente), '[]'::jsonb) from analista_clientes c where c.analista_id = p.id),
      'chamados_carteira_abertos', (select count(*) from backlog_chamados ch join analista_clientes c on lower(trim(c.cliente)) = lower(trim(ch.cliente))
                                    where c.analista_id = p.id and ch.status not in ('3 - Concluído','4 - Suspenso','5 - Cancelado','6 - Improcedente')),
      'chamados_carteira_periodo', (select count(*) from backlog_chamados ch join analista_clientes c on lower(trim(c.cliente)) = lower(trim(ch.cliente))
                                    where c.analista_id = p.id and ch.data_ref between p_ini and fim),
      'chamados_carteira_fora', (select count(*) from backlog_chamados ch join analista_clientes c on lower(trim(c.cliente)) = lower(trim(ch.cliente))
                                 where c.analista_id = p.id and ch.data_ref between p_ini and fim and ch.prazo = 'Fora do prazo')
    ) x from profiles p where p.ativo and p.perfil in ('analista', 'guardiao')) s;
  return res;
end $$;

-- um registro por analista por dia útil: acesso, tarefas e checks (faixa de dias da semana do cockpit)
create or replace function public.cockpit_dias(p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; res jsonb;
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini or p_fim - p_ini > 60 then raise exception 'Período inválido (máx. 60 dias).'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'dia', d.dia,
      'acessou', a.usuario_id is not null,
      'primeiro', a.primeiro_em, 'ultimo', a.ultimo_em,
      'tarefas', coalesce(t.n, 0), 'feitas', coalesce(t.feitas, 0),
      'primeiro_check', t.primeiro_check, 'ultimo_check', t.ultimo_check,
      'feriado', exists (select 1 from feriados f where f.data = d.dia)
    ) order by p.nome, d.dia), '[]'::jsonb) into res
  from profiles p
  cross join (select g::date dia from generate_series(p_ini, least(p_fim, hoje), interval '1 day') g where extract(isodow from g) < 6) d
  left join acessos a on a.usuario_id = p.id and a.dia = d.dia
  left join lateral (
    select count(*) n, count(*) filter (where tk.concluida) feitas, min(tk.concluida_em) primeiro_check, max(tk.concluida_em) ultimo_check
    from daily_records r join daily_blocks b on b.daily_record_id = r.id join daily_tasks tk on tk.block_id = b.id
    where r.user_id = p.id and r.data = d.dia) t on true
  where p.ativo and p.perfil in ('analista', 'guardiao');
  return res;
end $$;

-- C-SAT (notas 4 e 5 ÷ total de respostas) por carteira de cada analista
create or replace function public.cockpit_csat(p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini then raise exception 'Período inválido.'; end if;
  with r as (
    select trim(linha->>'Operação') cliente, (linha->>'Avaliação CSAT')::numeric nota
    from csat_base
    where (linha->>'Dia da pesquisa') ~ '^\d{2}/\d{2}/\d{4}' and coalesce(linha->>'Avaliação CSAT', '') ~ '^[1-5]$'
      and to_date(substr(linha->>'Dia da pesquisa', 1, 10), 'DD/MM/YYYY') between p_ini and p_fim
  ), por_cliente as (
    select r.cliente, c.analista_id, count(*) n, count(*) filter (where nota >= 4) prom
    from r left join analista_clientes c on lower(trim(c.cliente)) = lower(r.cliente) group by 1, 2
  )
  select jsonb_build_object(
    'geral', jsonb_build_object('n', (select count(*) from r), 'prom', (select count(*) filter (where nota >= 4) from r)),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente', cliente, 'analista_id', analista_id, 'n', n, 'prom', prom) order by n desc) from por_cliente), '[]'::jsonb),
    'carteira_sem_resposta', coalesce((select jsonb_agg(jsonb_build_object('cliente', c.cliente, 'analista_id', c.analista_id)) from analista_clientes c
        where not exists (select 1 from r where lower(r.cliente) = lower(trim(c.cliente)))), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- linha do tempo de um analista em um dia
create or replace function public.cockpit_timeline(p_user uuid, p_dia date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ini timestamptz; fim timestamptz; res jsonb;
begin
  if not is_viewer_all() then raise exception 'Sem permissão.'; end if;
  ini := (p_dia::text || ' 00:00:00')::timestamp at time zone 'America/Sao_Paulo';
  fim := ini + interval '1 day';
  select jsonb_build_object(
    'acesso', (select jsonb_build_object('primeiro', a.primeiro_em, 'ultimo', a.ultimo_em, 'origem', a.origem, 'pings', a.pings) from acessos a where a.usuario_id = p_user and a.dia = p_dia),
    'sessoes', coalesce((select jsonb_agg(jsonb_build_object('ini', s.ini, 'fim', s.fim, 'pings', s.n) order by s.ini) from (
        select min(em) ini, max(em) fim, count(*) n from (
          select em, sum(novo) over (order by em) g from (
            select em, case when em - lag(em) over (order by em) > interval '25 minutes' then 1 else 0 end novo from acesso_pings
            where usuario_id = p_user and em >= ini and em < fim) q) q2 group by g) s), '[]'::jsonb),
    'blocos', coalesce((select jsonb_agg(jsonb_build_object('numero', b.numero, 'nome', b.nome, 'iniciado_em', b.iniciado_em, 'finalizado_em', b.finalizado_em,
        'em_execucao_desde', b.em_execucao_desde, 'acumulado_seg', b.acumulado_seg, 'planejado_min', b.duracao_planejada_min) order by b.numero)
        from daily_blocks b join daily_records r on r.id = b.daily_record_id where r.user_id = p_user and r.data = p_dia), '[]'::jsonb),
    'checks', coalesce((select jsonb_agg(jsonb_build_object('em', t.concluida_em, 'descricao', t.descricao, 'bloco', b.numero, 'fixa', t.fixa_id is not null) order by t.concluida_em)
        from daily_tasks t join daily_blocks b on b.id = t.block_id where t.user_id = p_user and t.concluida_em >= ini and t.concluida_em < fim), '[]'::jsonb),
    'tarefas_dia', (select jsonb_build_object('total', count(*), 'feitas', count(*) filter (where t.concluida))
        from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id where r.user_id = p_user and r.data = p_dia),
    'acoes', coalesce((select jsonb_agg(jsonb_build_object('em', a.em, 'tabela', a.tabela, 'acao', a.acao) order by a.em) from audit_log a
        where a.usuario_id = p_user and a.em >= ini and a.em < fim), '[]'::jsonb)
  ) into res;
  return res;
end $$;

revoke all on function public.cockpit_resumo(date, date), public.cockpit_dias(date, date), public.cockpit_csat(date, date), public.cockpit_timeline(uuid, date) from public, anon;
grant execute on function public.cockpit_resumo(date, date), public.cockpit_dias(date, date), public.cockpit_csat(date, date), public.cockpit_timeline(uuid, date) to authenticated;
revoke all on function public.dias_uteis_entre(date, date) from public, anon; grant execute on function public.dias_uteis_entre(date, date) to authenticated;
