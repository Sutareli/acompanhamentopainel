-- (072) Também reconhece o chamado da plataforma pelo ID (P00xx), não só pelo ticket.
-- Importar a base de chamados não recria cópias:
--  1) linhas idênticas dentro da própria planilha entram uma vez só;
--  2) linha importada com o mesmo TICKET de um chamado cadastrado na plataforma (origem 'app') não entra;
--     as colunas da planilha dela são mescladas no chamado da plataforma (o que a plataforma já tem vence).
create or replace function public.chamados_substituir(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_manager() then raise exception 'Somente o Analista Sr pode importar a base de chamados.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Nenhuma linha para importar.'; end if;
  delete from backlog_chamados where origem <> 'app';
  create temp table _imp on commit drop as
    select distinct on (x.id_chamado, x.data_identificacao, x.item_sintoma, x.cliente, x.site, x.status, x.planilha::text)
           x.*, nullif(trim(x.planilha->>'TICKET'), '') as tk
    from jsonb_to_recordset(p_rows) as x(id_chamado text,data_identificacao date,data_ref date,categoria text,subcategoria text,tipo text,item_sintoma text,sistema_ofensor text,cliente text,site text,status text,prazo text,responsavel text,empresa_responsavel text,responsavel_rocco text,fase text,reincidente boolean,planilha jsonb)
    order by x.id_chamado, x.data_identificacao, x.item_sintoma, x.cliente, x.site, x.status, x.planilha::text;
  update backlog_chamados a set planilha = coalesce(i.planilha, '{}'::jsonb) || coalesce(a.planilha, '{}'::jsonb)
    from _imp i where a.origem = 'app' and i.planilha is not null
      and ((i.tk is not null and i.tk = coalesce(nullif(trim(a.ticket), ''), nullif(trim(a.planilha->>'TICKET'), '')))
        or (nullif(trim(i.id_chamado), '') is not null and lower(trim(i.id_chamado)) = lower(trim(a.id_chamado))));
  insert into backlog_chamados(id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha)
    select id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente,planilha
    from _imp i
    where not exists (select 1 from backlog_chamados a where a.origem = 'app'
      and ((i.tk is not null and i.tk = coalesce(nullif(trim(a.ticket), ''), nullif(trim(a.planilha->>'TICKET'), '')))
        or (nullif(trim(i.id_chamado), '') is not null and lower(trim(i.id_chamado)) = lower(trim(a.id_chamado)))));
  get diagnostics n = row_count;
  insert into backlog_chamados_carga(qtd) values (n);
  perform chamados_sincronizar();
  return n;
end $$;
revoke all on function public.chamados_substituir(jsonb) from public, anon;
grant execute on function public.chamados_substituir(jsonb) to authenticated;
