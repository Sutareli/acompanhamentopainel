-- 044 · Log de atividade dos analistas (RASCUNHO PARA REVISÃO — ainda não aplicado)
-- Objetivo: saber QUANDO cada analista usa a ferramenta ao longo do dia (uso contínuo x marcação em lote).
-- Grava, via triggers, uma linha por ação: check/desmarcar, tarefa criada/editada/excluída, bloco iniciado/finalizado,
-- atividade (projetos) criada/editada/status, comentário e início de sessão. Guarda 180 dias.
-- Só registra ações feitas por pessoas logadas (auth.uid() não nulo): importações e rotinas do servidor não entram.
-- O indicador serve para puxar conversa, não como veredito (ver README).

create table if not exists public.log_atividade (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  usuario_id uuid not null references public.profiles(id) on delete cascade,   -- quem agiu
  dono_id uuid references public.profiles(id) on delete set null,              -- de quem é o item (difere se um gestor mexe no item de outro)
  tipo text not null check (tipo in ('check','uncheck','tarefa_criada','tarefa_editada','tarefa_excluida','bloco_iniciado','bloco_finalizado',
                                      'atividade_criada','atividade_editada','atividade_status','comentario','sessao')),
  entidade text,           -- tabela de origem
  entidade_id uuid,
  detalhe jsonb,           -- contexto curto (descrição truncada, nº do bloco, status anterior/novo)
  origem text not null default 'trigger' check (origem in ('trigger','historico')));   -- 'historico' = reconstruído de dados antigos
create index if not exists log_atividade_usuario_em on public.log_atividade (usuario_id, em desc);
create index if not exists log_atividade_em on public.log_atividade (em);
alter table public.log_atividade enable row level security;
drop policy if exists la_sel on public.log_atividade;
create policy la_sel on public.log_atividade for select to authenticated using (is_active() and (is_viewer_all() or usuario_id = auth.uid()));   -- cada um vê o próprio log
-- sem política de escrita: só os triggers (security definer) gravam

create or replace function public.log_atv(p_tipo text, p_entidade text, p_id uuid, p_dono uuid, p_det jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists (select 1 from profiles where id = u) then return; end if;
  insert into log_atividade (usuario_id, dono_id, tipo, entidade, entidade_id, detalhe) values (u, p_dono, p_tipo, p_entidade, p_id, p_det);
  if random() < 0.01 then delete from log_atividade where em < now() - interval '180 days'; end if;
end $$;
revoke all on function public.log_atv(text, text, uuid, uuid, jsonb) from public, anon, authenticated;

-- To do diário: check / desmarcar / criar / editar / excluir (tarefas fixas geradas automaticamente não entram como "criada")
create or replace function public.tg_log_daily_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.fixa_id is null then perform log_atv('tarefa_criada', 'daily_tasks', new.id, new.user_id, jsonb_build_object('descricao', left(new.descricao, 80))); end if;
  elsif tg_op = 'UPDATE' then
    if new.concluida is distinct from old.concluida then
      perform log_atv(case when new.concluida then 'check' else 'uncheck' end, 'daily_tasks', new.id, new.user_id,
        jsonb_build_object('descricao', left(new.descricao, 80), 'fixa', new.fixa_id is not null,
          'bloco', (select numero from daily_blocks where id = new.block_id)));
    elsif new.descricao is distinct from old.descricao then
      perform log_atv('tarefa_editada', 'daily_tasks', new.id, new.user_id, jsonb_build_object('descricao', left(new.descricao, 80)));
    end if;
  elsif tg_op = 'DELETE' then
    if old.fixa_id is null then perform log_atv('tarefa_excluida', 'daily_tasks', old.id, old.user_id, jsonb_build_object('descricao', left(old.descricao, 80))); end if;
    return old;
  end if;
  return new;
end $$;
drop trigger if exists zz_log_daily_tasks on public.daily_tasks;
create trigger zz_log_daily_tasks after insert or update or delete on public.daily_tasks for each row execute function public.tg_log_daily_tasks();

-- Blocos da jornada: início e fim
create or replace function public.tg_log_daily_blocks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.iniciado_em is not null and old.iniciado_em is null then
    perform log_atv('bloco_iniciado', 'daily_blocks', new.id, new.user_id, jsonb_build_object('bloco', new.numero, 'nome', new.nome));
  end if;
  if new.finalizado_em is not null and old.finalizado_em is null then
    perform log_atv('bloco_finalizado', 'daily_blocks', new.id, new.user_id, jsonb_build_object('bloco', new.numero, 'nome', new.nome));
  end if;
  return new;
end $$;
drop trigger if exists zz_log_daily_blocks on public.daily_blocks;
create trigger zz_log_daily_blocks after update on public.daily_blocks for each row execute function public.tg_log_daily_blocks();

-- Projetos e atividades (microdeliveries): criar, mudar status (a iniciar / em andamento / concluído / cancelado) e editar
create or replace function public.tg_log_microdeliveries() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform log_atv('atividade_criada', 'microdeliveries', new.id, new.responsavel_id, jsonb_build_object('demanda', left(new.demanda, 80)));
  elsif (new.a_iniciar, new.em_andamento, new.concluido, new.cancelado) is distinct from (old.a_iniciar, old.em_andamento, old.concluido, old.cancelado) then
    perform log_atv('atividade_status', 'microdeliveries', new.id, new.responsavel_id, jsonb_build_object('demanda', left(new.demanda, 80),
      'de', jsonb_build_array(old.a_iniciar, old.em_andamento, old.concluido, old.cancelado), 'para', jsonb_build_array(new.a_iniciar, new.em_andamento, new.concluido, new.cancelado)));
  elsif (new.demanda, new.resumo, new.data_target, new.quantidade, new.responsavel_id, new.criticidade) is distinct from (old.demanda, old.resumo, old.data_target, old.quantidade, old.responsavel_id, old.criticidade) then
    perform log_atv('atividade_editada', 'microdeliveries', new.id, new.responsavel_id, jsonb_build_object('demanda', left(new.demanda, 80)));
  end if;
  return new;
end $$;
drop trigger if exists zz_log_microdeliveries on public.microdeliveries;
create trigger zz_log_microdeliveries after insert or update on public.microdeliveries for each row execute function public.tg_log_microdeliveries();

-- Comentários
create or replace function public.tg_log_comentarios() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_atv('comentario', 'comentarios', null, new.autor_id, jsonb_build_object('entidade', new.entidade));   -- o texto do comentário NÃO é copiado
  return new;
end $$;
drop trigger if exists zz_log_comentarios on public.comentarios;
create trigger zz_log_comentarios after insert on public.comentarios for each row execute function public.tg_log_comentarios();

-- Sessão: marca quando o analista abre a plataforma ou volta depois de mais de 25 min sem sinal
create or replace function public.registrar_acesso() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; ult timestamptz;
begin
  if uid is null or not exists (select 1 from profiles where id = uid and ativo) then return; end if;
  select max(em) into ult from acesso_pings where usuario_id = uid and em > now() - interval '1 day';
  insert into acessos (usuario_id, dia, primeiro_em, ultimo_em, pings, origem) values (uid, hoje, now(), now(), 1, 'app')
  on conflict (usuario_id, dia) do update set ultimo_em = now(), pings = acessos.pings + 1, origem = 'app',
    primeiro_em = case when acessos.origem = 'historico' then least(acessos.primeiro_em, now()) else acessos.primeiro_em end;
  insert into acesso_pings (usuario_id, em) values (uid, now()) on conflict do nothing;
  if ult is null or now() - ult > interval '25 minutes' then perform log_atv('sessao', 'acessos', null, uid, null); end if;
  if random() < 0.02 then delete from acesso_pings where em < now() - interval '120 days'; end if;
end $$;
revoke all on function public.registrar_acesso() from public, anon;
grant execute on function public.registrar_acesso() to authenticated;

-- Reconstrução do que já existe (roda uma vez): checks (concluida_em), blocos, histórico de atividades e comentários.
-- Limitação: desmarcações antigas, criações de tarefa e edições antigas não têm horário guardado e não entram.
do $$ begin
  if not exists (select 1 from log_atividade where origem = 'historico') then
    insert into log_atividade (em, usuario_id, dono_id, tipo, entidade, entidade_id, detalhe, origem)
      select t.concluida_em, t.user_id, t.user_id, 'check', 'daily_tasks', t.id, jsonb_build_object('descricao', left(t.descricao, 80), 'fixa', t.fixa_id is not null, 'bloco', b.numero), 'historico'
      from daily_tasks t left join daily_blocks b on b.id = t.block_id where t.concluida_em is not null and exists (select 1 from profiles p where p.id = t.user_id);
    insert into log_atividade (em, usuario_id, dono_id, tipo, entidade, entidade_id, detalhe, origem)
      select b.iniciado_em, b.user_id, b.user_id, 'bloco_iniciado', 'daily_blocks', b.id, jsonb_build_object('bloco', b.numero, 'nome', b.nome), 'historico'
      from daily_blocks b where b.iniciado_em is not null and exists (select 1 from profiles p where p.id = b.user_id);
    insert into log_atividade (em, usuario_id, dono_id, tipo, entidade, entidade_id, detalhe, origem)
      select b.finalizado_em, b.user_id, b.user_id, 'bloco_finalizado', 'daily_blocks', b.id, jsonb_build_object('bloco', b.numero, 'nome', b.nome), 'historico'
      from daily_blocks b where b.finalizado_em is not null and exists (select 1 from profiles p where p.id = b.user_id);
    insert into log_atividade (em, usuario_id, dono_id, tipo, entidade, entidade_id, detalhe, origem)
      select h.data_hora, h.usuario_id, m.responsavel_id, case when h.campo_alterado = 'criacao' then 'atividade_criada' when h.campo_alterado in ('a_iniciar','em_andamento','concluido','cancelado') then 'atividade_status' else 'atividade_editada' end,
             'microdeliveries', h.microdelivery_id, jsonb_build_object('campo', h.campo_alterado), 'historico'
      from microdelivery_history h join microdeliveries m on m.id = h.microdelivery_id
      where h.usuario_id = m.responsavel_id   -- só ações do próprio responsável (importações e ajustes de gestor não são comportamento do analista)
        and exists (select 1 from profiles p where p.id = h.usuario_id);
    insert into log_atividade (em, usuario_id, dono_id, tipo, entidade, detalhe, origem)
      select c.criado_em, c.autor_id, c.autor_id, 'comentario', 'comentarios', jsonb_build_object('entidade', c.entidade), 'historico'
      from comentarios c where exists (select 1 from profiles p where p.id = c.autor_id);
  end if;
end $$;
