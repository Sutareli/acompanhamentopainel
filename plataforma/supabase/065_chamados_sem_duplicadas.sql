-- Reimportar a base não deixa mais atividades duplicadas: sobras de importações antigas (sem etapas nem andamento parcial) são removidas.
create or replace function public.chamados_sincronizar() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.sync','1',true);
  drop table if exists _ch;
  create temp table _ch on commit drop as
  select x.*,
    regexp_replace(x.status,'^\s*\d+\s*-\s*','') as st_norm,
    case when x.status ~* 'conclu' then 'Concluído' when x.status ~* 'andamento' then 'Em andamento'
         when x.status ~* 'suspens' then 'Novo Prazo' else 'A Iniciar' end as st_mel
  from (select c.*, coalesce(c.chave_fixa, concat_ws('|', coalesce(c.id_chamado,''), c.data_ref::text,
          md5(coalesce(c.item_sintoma,'')||'|'||coalesce(c.cliente,'')||'|'||coalesce(c.subcategoria,'')))
          || '#' || row_number() over (partition by coalesce(c.id_chamado,''), c.data_ref,
               md5(coalesce(c.item_sintoma,'')||'|'||coalesce(c.cliente,'')||'|'||coalesce(c.subcategoria,'')) order by c.id)) as chave
        from backlog_chamados c) x
  where x.status is not null and x.status ~* '(a iniciar|andamento|suspens|conclu)' and x.status !~* '(cancel|improced)' and not x.expurgado;

  insert into backlog_melhorias(modulo, melhoria, descricao, prioridade, status, percentual_concluido, responsavel, data_inicio, criado_por, origem, chamado_chave, chamado_status)
  select coalesce(nullif(trim(categoria),''),'Chamados'),
         left(coalesce(nullif(trim(item_sintoma),''), nullif(trim(subcategoria),''), 'Chamado '||coalesce(id_chamado,'s/n')), 200),
         concat_ws(' · ', 'Chamado '||nullif(id_chamado,''), nullif(trim(cliente),''), nullif(trim(site),''), nullif(trim(subcategoria),'')),
         3, st_mel, case when st_mel='Concluído' then 100 else 0 end,
         coalesce(nullif(trim(responsavel_rocco),''), nullif(trim(empresa_responsavel),'')),
         coalesce(data_ref, data_identificacao), coalesce(auth.uid(), criado_por), 'chamado', chave, st_norm
  from _ch
  on conflict (chamado_chave) do nothing;

  update backlog_melhorias m
     set status = c.st_mel,
         percentual_concluido = case when c.st_mel='Concluído' then 100 when m.percentual_concluido = 100 then 0 else m.percentual_concluido end,
         chamado_status = c.st_norm
    from _ch c
   where m.chamado_chave = c.chave and m.chamado_status is distinct from c.st_norm;

  -- chamados criados aqui: acompanham edição de responsável e de texto
  update backlog_melhorias m
     set responsavel = coalesce(nullif(trim(c.responsavel_rocco),''), nullif(trim(c.empresa_responsavel),'')),
         modulo = coalesce(nullif(trim(c.categoria),''),'Chamados'),
         melhoria = left(coalesce(nullif(trim(c.item_sintoma),''), nullif(trim(c.subcategoria),''), 'Chamado '||coalesce(c.id_chamado,'s/n')), 200),
         descricao = concat_ws(' · ', 'Chamado '||nullif(c.id_chamado,''), nullif(trim(c.cliente),''), nullif(trim(c.site),''), nullif(trim(c.subcategoria),''))
    from _ch c
   where m.chamado_chave = c.chave and c.chave_fixa is not null;

  -- Atividades de chamados que não existem mais na base (importações antigas com data/texto diferentes): saem se ninguém mexeu nelas (sem etapas, 0% ou 100%)
  delete from backlog_melhorias m
   where m.origem = 'chamado' and not exists (select 1 from _ch c where c.chave = m.chamado_chave)
     and not exists (select 1 from backlog_etapas e where e.melhoria_id = m.id) and m.percentual_concluido in (0, 100);
  delete from backlog_melhorias m using backlog_chamados c where c.expurgado and c.chave_fixa is not null and m.chamado_chave = c.chave_fixa;
  perform set_config('app.sync','',true);
  drop table if exists _ch;
end $$;
