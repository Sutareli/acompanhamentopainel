-- Desfaz a 066 no banco (To do unificado). NÃO é migração: rode à mão, só se decidir abandonar de vez a versão nova.
-- Para apenas voltar às telas antigas basta o botão em Configurações (chave 'desligado').
-- Não apaga nenhum registro: o que foi criado na lista nova continua em microdeliveries (Atividades) e em daily_tasks (To do).
-- As colunas novas ficam no banco, sem uso, para não perder informação.
begin;
update public.todo_unificado_config set modo = 'desligado', alterado_em = now();
drop trigger if exists zy_unif_task on public.daily_tasks;
drop trigger if exists zy_unif_md on public.microdeliveries;
drop trigger if exists zy_unif_md_del on public.microdeliveries;
drop trigger if exists md_bu1_concluido_em on public.microdeliveries;
drop policy if exists md_sel on public.microdeliveries;
create policy md_sel on public.microdeliveries for select to authenticated using ((select is_active()));
drop policy if exists mh_sel on public.microdelivery_history;
create policy mh_sel on public.microdelivery_history for select to authenticated using ((select is_active()));
drop function if exists public.unificado_incorporar(date);
drop function if exists public.tarefa_para_entrega(uuid);
drop function if exists public.tg_unif_task();
drop function if exists public.tg_unif_md();
drop function if exists public.tg_md_concluido_em();
drop function if exists public.unificado_por_no_dia(uuid, date);
commit;
