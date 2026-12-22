-- 066 · To do + Atividades em uma lista só, com chave para ligar e voltar.
--
-- Só ACRESCENTA: nenhuma tabela, coluna ou registro existente é apagado ou reescrito.
--   · A entrega continua sendo um registro de microdeliveries (tipo 'micro'); a linha do dia em daily_tasks passa a apontar para ele (micro_id).
--     Por isso Cockpit, Equipe, histórico e a tela antiga "Atividades" enxergam tudo o que for criado na lista nova.
--   · A chave nasce DESLIGADA: aplicar esta migração não muda nada para ninguém.
-- Voltar: todo_unificado_config.modo = 'desligado' (botão em Configurações). Para desfazer também o banco: 066_reverter.sql.
-- Idempotente.

-- ---------- Chave ----------
create table if not exists public.todo_unificado_config (
  id boolean primary key default true check (id),                                          -- uma única linha
  modo text not null default 'desligado' check (modo in ('desligado','piloto','todos')),   -- piloto: só quem está em pilotos
  pilotos uuid[] not null default '{}',
  alterado_por uuid references public.profiles(id) on delete set null,
  alterado_em timestamptz not null default now());
insert into public.todo_unificado_config default values on conflict do nothing;
alter table public.todo_unificado_config enable row level security;
drop policy if exists tuc_sel on public.todo_unificado_config;
create policy tuc_sel on public.todo_unificado_config for select to authenticated using (is_active());
drop policy if exists tuc_upd on public.todo_unificado_config;
create policy tuc_upd on public.todo_unificado_config for update to authenticated using (is_manager()) with check (is_manager());
revoke all on public.todo_unificado_config from anon, authenticated;
grant select, update on public.todo_unificado_config to authenticated;

create or replace function public.todo_unificado_ativo(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select modo = 'todos' or (modo = 'piloto' and p_uid = any(pilotos)) from todo_unificado_config), false) $$;

-- ---------- Colunas novas (todas opcionais: a versão anterior as ignora) ----------
alter table public.daily_tasks add column if not exists micro_id uuid references public.microdeliveries(id) on delete set null;
create index if not exists daily_tasks_micro_idx on public.daily_tasks (micro_id) where micro_id is not null;
create unique index if not exists daily_tasks_micro_unica on public.daily_tasks (block_id, micro_id) where micro_id is not null;
alter table public.microdeliveries add column if not exists concluido_em timestamptz;        -- quando foi encerrada (vazio nos registros antigos: usar data_target)
alter table public.microdeliveries add column if not exists rotina boolean default false;    -- avulsa que a pessoa tirou da conta de entregas

create or replace view public.v_microdeliveries with (security_invoker = true) as
 SELECT m.id, m.criticidade, m.responsavel_id, m.criado_por, m.demanda, m.resumo, m.data_target, m.quantidade,
    m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.observacoes, m.criado_em, m.atualizado_em,
    m.mes_referencia, m.tipo_projeto, m.com_quem_id,
    p.nome AS responsavel_nome, c.nome AS com_quem_nome,
    md_status(m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.quantidade) AS status_geral,
    COALESCE(m.data_target < (now() AT TIME ZONE 'America/Fortaleza'::text)::date AND (m.a_iniciar + m.em_andamento) > 0, false) AS atrasada,
    CASE WHEN (m.quantidade - m.cancelado) = 0 THEN NULL::numeric
         ELSE round(100.0 * m.concluido::numeric / (m.quantidade - m.cancelado)::numeric) END AS pct_conclusao,
    m.fase, m.fases_datas, m.escopo, m.concluido_em, coalesce(m.rotina, false) AS rotina
   FROM microdeliveries m
     JOIN profiles p ON p.id = m.responsavel_id
     LEFT JOIN profiles c ON c.id = m.com_quem_id;

-- ---------- Entrega → linha do dia ----------
-- Põe a entrega na lista do dia da pessoa (se o dia já foi aberto e ela ainda não está lá). Bloco 1: a lista nova não mostra blocos.
create or replace function public.unificado_por_no_dia(p_micro uuid, p_data date) returns void
language plpgsql security definer set search_path = public as $$
declare m microdeliveries%rowtype; v_dia uuid; v_bloco uuid; v_feita boolean;
begin
  select * into m from microdeliveries where id = p_micro;
  select id into v_dia from daily_records where user_id = m.responsavel_id and data = p_data for update;   -- trava o dia: duas abas não duplicam
  if v_dia is null then return; end if;
  if exists (select 1 from daily_tasks t join daily_blocks b on b.id = t.block_id where b.daily_record_id = v_dia and t.micro_id = p_micro) then return; end if;
  select id into v_bloco from daily_blocks where daily_record_id = v_dia order by numero limit 1;
  if v_bloco is null then return; end if;
  v_feita := m.a_iniciar + m.em_andamento = 0 and m.concluido > 0;
  insert into daily_tasks (user_id, block_id, descricao, pontual, ordem, micro_id, concluida, concluida_em)
    values (m.responsavel_id, v_bloco, m.demanda, true, coalesce((select max(ordem) + 1 from daily_tasks where block_id = v_bloco), 0), p_micro,
            v_feita, case when v_feita then coalesce(m.concluido_em, now()) end)
    on conflict (block_id, micro_id) where micro_id is not null do nothing;
end $$;
revoke all on function public.unificado_por_no_dia(uuid, date) from public, anon, authenticated;

-- Data de encerramento: acompanha o status. Vale também com a chave desligada (é só informação).
create or replace function public.tg_md_concluido_em() returns trigger language plpgsql set search_path = public as $$
begin
  if new.a_iniciar + new.em_andamento > 0 then new.concluido_em := null;
  elsif old.a_iniciar + old.em_andamento > 0 and new.concluido_em is not distinct from old.concluido_em then new.concluido_em := now(); end if;
  return new;
end $$;
drop trigger if exists md_bu1_concluido_em on public.microdeliveries;
create trigger md_bu1_concluido_em before update on public.microdeliveries for each row execute function public.tg_md_concluido_em();

create or replace function public.tg_unif_md() returns trigger language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Fortaleza')::date; v_task daily_tasks%rowtype; v_dia date; v_aberta boolean; v_era_aberta boolean;
begin
  if tg_op = 'DELETE' then
    -- sai da lista do dia mais recente; os dias anteriores ficam como estavam (o vínculo só é desfeito)
    delete from daily_tasks where id = (select t.id from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
                                         where t.micro_id = old.id order by r.data desc limit 1);
    return old;
  end if;
  if new.tipo_projeto <> 'micro' then return new; end if;
  v_aberta := new.a_iniciar + new.em_andamento > 0;

  if tg_op = 'INSERT' then
    if coalesce(current_setting('app.sem_dia', true), '') = '1' or not todo_unificado_ativo(new.responsavel_id) then return new; end if;
    if v_aberta and new.data_target <= hoje then perform unificado_por_no_dia(new.id, hoje);
    elsif not v_aberta and new.concluido > 0 and new.concluido_em is not null and new.responsavel_id = auth.uid() then   -- "Já fiz": entra pronta no dia informado
      perform unificado_por_no_dia(new.id, (new.concluido_em at time zone 'America/Fortaleza')::date);
    end if;
    return new;
  end if;

  v_era_aberta := old.a_iniciar + old.em_andamento > 0;
  select t.* into v_task from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
   where t.micro_id = new.id and t.user_id = old.responsavel_id order by r.data desc limit 1;
  if v_task.id is not null then
    select r.data into v_dia from daily_blocks b join daily_records r on r.id = b.daily_record_id where b.id = v_task.block_id;
    if new.demanda is distinct from old.demanda and v_task.descricao is distinct from new.demanda then update daily_tasks set descricao = new.demanda where id = v_task.id; end if;
    if not v_aberta and new.concluido > 0 then
      if not v_task.concluida then update daily_tasks set concluida = true where id = v_task.id; end if;
    elsif v_aberta and v_task.concluida and v_dia = hoje then
      update daily_tasks set concluida = false where id = v_task.id;
    end if;
    -- cancelada, adiada ou passada para outra pessoa: não pesa mais na execução de hoje
    if v_dia >= hoje and ((not v_aberta and new.concluido = 0) or (v_aberta and new.data_target > hoje) or new.responsavel_id <> old.responsavel_id) then
      delete from daily_tasks where id = v_task.id and not (concluida and new.responsavel_id = old.responsavel_id);
    end if;
  end if;
  if v_aberta and new.data_target <= hoje and todo_unificado_ativo(new.responsavel_id)
     and (not v_era_aberta or new.data_target is distinct from old.data_target or new.responsavel_id <> old.responsavel_id) then
    perform unificado_por_no_dia(new.id, hoje);
  end if;
  return new;
end $$;
drop trigger if exists zy_unif_md on public.microdeliveries;
create trigger zy_unif_md after insert or update on public.microdeliveries for each row execute function public.tg_unif_md();
drop trigger if exists zy_unif_md_del on public.microdeliveries;
create trigger zy_unif_md_del before delete on public.microdeliveries for each row execute function public.tg_unif_md();

-- ---------- Linha do dia → entrega (marcar, desmarcar ou reescrever a tarefa; só linhas com micro_id) ----------
create or replace function public.tg_unif_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.descricao is distinct from old.descricao then
    update microdeliveries set demanda = new.descricao where id = new.micro_id and demanda is distinct from new.descricao;
  end if;
  if new.concluida and not old.concluida then
    update microdeliveries set concluido = concluido + a_iniciar + em_andamento, a_iniciar = 0, em_andamento = 0 where id = new.micro_id and a_iniciar + em_andamento > 0;
  elsif old.concluida and not new.concluida then   -- reabre uma unidade; o que já tinha sido feito continua contado
    update microdeliveries set concluido = concluido - 1, a_iniciar = case when quantidade = 1 then 1 else 0 end, em_andamento = case when quantidade = 1 then 0 else 1 end
     where id = new.micro_id and a_iniciar + em_andamento = 0 and concluido > 0;
  end if;
  return new;
end $$;
drop trigger if exists zy_unif_task on public.daily_tasks;
create trigger zy_unif_task after update of concluida, descricao on public.daily_tasks for each row when (new.micro_id is not null) execute function public.tg_unif_task();

-- ---------- Chamadas da tela ----------
-- Tarefa do dia (rotina, agendada…) passa a contar como entrega: cria o registro e liga os dois.
create or replace function public.tarefa_para_entrega(p_task uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare t daily_tasks%rowtype; v_data date; v_id uuid;
begin
  select * into t from daily_tasks where id = p_task and user_id = auth.uid() for update;
  if not found or not is_active() then raise exception 'Tarefa não encontrada.'; end if;
  if t.micro_id is not null then return t.micro_id; end if;
  if t.fixa_id is not null then raise exception 'Atividade definida pelo gestor: só dá para marcar como feita.'; end if;
  select r.data into v_data from daily_blocks b join daily_records r on r.id = b.daily_record_id where b.id = t.block_id;
  perform set_config('app.sem_dia', '1', true);
  insert into microdeliveries (tipo_projeto, criticidade, responsavel_id, criado_por, demanda, data_target, quantidade, a_iniciar, concluido, concluido_em)
    values ('micro', 'media', t.user_id, auth.uid(), t.descricao, v_data, 1, case when t.concluida then 0 else 1 end, case when t.concluida then 1 else 0 end, t.concluida_em)
    returning id into v_id;
  perform set_config('app.sem_dia', '', true);
  update daily_tasks set micro_id = v_id, pontual = true where id = t.id;
  return v_id;
end $$;

-- Ao abrir o dia: as agendadas que chegaram viram entrega e as entregas pendentes (hoje e atrasadas) entram na lista. Pode rodar quantas vezes for.
create or replace function public.unificado_incorporar(p_data date) returns int language plpgsql security definer set search_path = public as $$
declare v record; n int := 0;
begin
  if not is_active() or not todo_unificado_ativo() then return 0; end if;
  if p_data <> (now() at time zone 'America/Fortaleza')::date then raise exception 'só para o dia de hoje'; end if;
  for v in select t.id from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id
            where r.user_id = auth.uid() and r.data = p_data and t.futura_id is not null and t.micro_id is null and t.fixa_id is null and not t.concluida loop
    perform tarefa_para_entrega(v.id); n := n + 1;
  end loop;
  for v in select m.id from microdeliveries m where m.responsavel_id = auth.uid() and m.tipo_projeto = 'micro' and m.a_iniciar + m.em_andamento > 0 and m.data_target <= p_data
              and not exists (select 1 from daily_tasks t join daily_blocks b on b.id = t.block_id join daily_records r on r.id = b.daily_record_id where t.micro_id = m.id and r.data = p_data)
            order by m.data_target, m.criado_em loop
    perform unificado_por_no_dia(v.id, p_data); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.tarefa_para_entrega(uuid), public.unificado_incorporar(date), public.todo_unificado_ativo(uuid) from public, anon;
grant execute on function public.tarefa_para_entrega(uuid), public.unificado_incorporar(date), public.todo_unificado_ativo(uuid) to authenticated;

-- ---------- Quem vê o quê ----------
-- Com a chave ligada, cada um vê as próprias atividades (gestores veem todas; a líder vê as dos guardiões). Projetos ('macro') seguem abertos a todos.
-- Com a chave desligada a regra é a de sempre.
drop policy if exists md_sel on public.microdeliveries;
create policy md_sel on public.microdeliveries for select to authenticated using (
  (select is_active()) and (tipo_projeto = 'macro' or not (select todo_unificado_ativo()) or responsavel_id = (select auth.uid()) or criado_por = (select auth.uid())
    or (select is_viewer_all()) or lider_ve(responsavel_id)));
drop policy if exists mh_sel on public.microdelivery_history;
create policy mh_sel on public.microdelivery_history for select to authenticated using (
  (select is_active()) and (not (select todo_unificado_ativo()) or exists (select 1 from microdeliveries m where m.id = microdelivery_id)));
