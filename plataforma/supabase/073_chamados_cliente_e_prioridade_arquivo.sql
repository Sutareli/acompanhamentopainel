-- (073) 1) Coluna H (AMBIENTES QUE DEVE APLICADO) e BO (CLIENTE) sempre iguais.
--       2) Importação com a opção "arquivo prevalece": os chamados da plataforma (P00xx) que casam com uma linha
--          do arquivo (ticket ou ID) passam a ter os dados do arquivo (status etc.). Uso pontual: o padrão segue como antes.
create or replace function public.chamados_cliente_igual() returns trigger language plpgsql as $$
begin
  new.cliente := coalesce(nullif(trim(new.cliente), ''), nullif(trim(new.planilha->>'CLIENTE'), ''), nullif(trim(new.planilha->>'AMBIENTES QUE DEVE APLICADO'), ''));
  if new.cliente is not null then
    new.planilha := coalesce(new.planilha, '{}'::jsonb) || jsonb_build_object('CLIENTE', new.cliente, 'AMBIENTES QUE DEVE APLICADO', new.cliente);
  end if;
  return new;
end $$;
drop trigger if exists bc_cliente_igual on public.backlog_chamados;
create trigger bc_cliente_igual before insert or update on public.backlog_chamados for each row execute function public.chamados_cliente_igual();
update public.backlog_chamados set cliente = cliente;

drop function if exists public.chamados_substituir(jsonb);
create or replace function public.chamados_substituir(p_rows jsonb, p_arquivo_prevalece boolean default false) returns integer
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
  if p_arquivo_prevalece then
    update backlog_chamados a set
        data_identificacao = coalesce(i.data_identificacao, a.data_identificacao), data_ref = coalesce(i.data_ref, a.data_ref),
        categoria = coalesce(i.categoria, a.categoria), subcategoria = coalesce(i.subcategoria, a.subcategoria), tipo = coalesce(i.tipo, a.tipo),
        item_sintoma = coalesce(i.item_sintoma, a.item_sintoma), sistema_ofensor = coalesce(i.sistema_ofensor, a.sistema_ofensor),
        cliente = coalesce(i.cliente, a.cliente), site = coalesce(i.site, a.site), status = coalesce(i.status, a.status), prazo = coalesce(i.prazo, a.prazo),
        responsavel = coalesce(i.responsavel, a.responsavel), empresa_responsavel = coalesce(i.empresa_responsavel, a.empresa_responsavel),
        responsavel_rocco = coalesce(i.responsavel_rocco, a.responsavel_rocco), fase = coalesce(i.fase, a.fase),
        reincidente = coalesce(i.reincidente, a.reincidente),
        planilha = coalesce(a.planilha, '{}'::jsonb) || coalesce(i.planilha, '{}'::jsonb)
      from _imp i where a.origem = 'app'
        and ((i.tk is not null and i.tk = coalesce(nullif(trim(a.ticket), ''), nullif(trim(a.planilha->>'TICKET'), '')))
          or (nullif(trim(i.id_chamado), '') is not null and lower(trim(i.id_chamado)) = lower(trim(a.id_chamado))));
  else
    update backlog_chamados a set planilha = coalesce(i.planilha, '{}'::jsonb) || coalesce(a.planilha, '{}'::jsonb)
      from _imp i where a.origem = 'app' and i.planilha is not null
        and ((i.tk is not null and i.tk = coalesce(nullif(trim(a.ticket), ''), nullif(trim(a.planilha->>'TICKET'), '')))
          or (nullif(trim(i.id_chamado), '') is not null and lower(trim(i.id_chamado)) = lower(trim(a.id_chamado))));
  end if;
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
revoke all on function public.chamados_substituir(jsonb, boolean) from public, anon;
grant execute on function public.chamados_substituir(jsonb, boolean) to authenticated;
