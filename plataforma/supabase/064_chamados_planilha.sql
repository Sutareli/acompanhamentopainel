-- Base de chamados: guarda as colunas da planilha que o painel não usa nos gráficos (SOLICITANTE, DESCRIÇÃO DO SINTOMA,
-- AMBIENTES, PRIORIZAÇÃO, DATA INÍCIO, TICKET, EXPURGO, DATA_FIM, Laboratório Rocco, STATUS REAL, SYSAID ID) para a exportação completa.
-- Ficam num jsonb separado e não alteram nenhum cálculo (EXPURGO da planilha NÃO expurga o chamado na plataforma).
alter table public.backlog_chamados add column if not exists planilha jsonb;

create or replace function public.chamados_substituir(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_manager() then raise exception 'Somente o Analista Sr pode importar a base de chamados.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Nenhuma linha para importar.'; end if;
  delete from backlog_chamados where origem <> 'app';
  insert into backlog_chamados(id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha)
    select id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha
    from jsonb_to_recordset(p_rows) as x(id_chamado text,data_identificacao date,data_ref date,categoria text,subcategoria text,tipo text,item_sintoma text,sistema_ofensor text,cliente text,site text,status text,prazo text,responsavel text,empresa_responsavel text,responsavel_rocco text,fase text,reincidente boolean,planilha jsonb);
  get diagnostics n = row_count;
  insert into backlog_chamados_carga(qtd) values (n);
  perform chamados_sincronizar();
  return n;
end $$;
revoke all on function public.chamados_substituir(jsonb) from public, anon;
grant execute on function public.chamados_substituir(jsonb) to authenticated;

create or replace function public.chamados_desfazer_carga() returns integer
language plpgsql security definer set search_path = public as $$
declare d jsonb; n int;
begin
  if not public.is_manager() then raise exception 'Somente o Analista Sr pode desfazer a carga.'; end if;
  select dados, qtd into d, n from public.backlog_chamados_anterior where id = 1;
  if d is null then raise exception 'Não há carga anterior guardada.'; end if;
  delete from public.backlog_chamados where origem <> 'app';
  insert into public.backlog_chamados(id,id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,importado_em,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha)
    select id,id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,importado_em,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha
    from jsonb_populate_recordset(null::public.backlog_chamados, d) x where coalesce(x.origem, 'importado') <> 'app';
  insert into public.backlog_chamados_carga(qtd) values (n);
  return n;
end $$;
revoke all on function public.chamados_desfazer_carga() from public, anon;
grant execute on function public.chamados_desfazer_carga() to authenticated;
