-- 046 · Cadastro de chamados pela plataforma (Correção/manutenção › Chamados › Novo chamado)
-- · Novos campos em backlog_chamados (a Análise de chamados continua lendo as mesmas colunas)
-- · Chamados criados aqui têm origem 'app': a importação da planilha NÃO os apaga e o "desfazer carga" também os preserva
-- · RPC chamado_salvar (criar/editar) e anexos (bucket privado anexos-chamados)
-- · Chamado expurgado (com justificativa) sai da Análise de chamados e da lista de atividades
create sequence if not exists public.chamado_app_seq;

alter table public.backlog_chamados
  add column if not exists origem text not null default 'importado',
  add column if not exists responsavel_criacao text,
  add column if not exists descricao_sinalizacao text,
  add column if not exists visao_impacto text,
  add column if not exists impacto_uso text,
  add column if not exists tratativa text,
  add column if not exists ticket text,
  add column if not exists observacao text,
  add column if not exists data_inicio date,
  add column if not exists sla_gerado date,
  add column if not exists data_fim date,
  add column if not exists dias_tratativa integer,
  add column if not exists chamado_anterior text,
  add column if not exists expurgado boolean not null default false,
  add column if not exists justificativa_expurgo text,
  add column if not exists criado_por uuid references public.profiles(id) on delete set null,
  add column if not exists atualizado_em timestamptz,
  add column if not exists chave_fixa text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'backlog_chamados_origem_check') then
    alter table public.backlog_chamados add constraint backlog_chamados_origem_check check (origem in ('importado', 'app'));
  end if;
end $$;
create unique index if not exists backlog_chamados_chave_fixa on public.backlog_chamados (chave_fixa) where chave_fixa is not null;
create index if not exists backlog_chamados_rocco on public.backlog_chamados (responsavel_rocco);

-- nome sem acento e em minúsculas (para casar "Laís Carvalho" com "Lais Carvalho")
create or replace function public.norm_nome(t text) returns text language sql immutable as $$
  select lower(trim(translate(coalesce(t, ''), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')))
$$;

-- Importação: preserva os chamados criados na plataforma
create or replace function public.chamados_substituir(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_manager() then raise exception 'Somente o Analista Sr pode importar a base de chamados.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Nenhuma linha para importar.'; end if;
  delete from backlog_chamados where origem <> 'app';
  insert into backlog_chamados(id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente)
    select id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente
    from jsonb_to_recordset(p_rows) as x(id_chamado text,data_identificacao date,data_ref date,categoria text,subcategoria text,tipo text,item_sintoma text,sistema_ofensor text,cliente text,site text,status text,prazo text,responsavel text,empresa_responsavel text,responsavel_rocco text,fase text,reincidente boolean);
  get diagnostics n = row_count;
  insert into backlog_chamados_carga(qtd) values (n);
  perform chamados_sincronizar();
  return n;
end $$;

-- Desfazer carga: restaura a base importada anterior sem apagar o que foi criado na plataforma
create or replace function public.chamados_desfazer_carga() returns integer
language plpgsql security definer set search_path = public as $$
declare d jsonb; n int;
begin
  if not public.is_manager() then raise exception 'Somente o Analista Sr pode desfazer a carga.'; end if;
  select dados, qtd into d, n from public.backlog_chamados_anterior where id = 1;
  if d is null then raise exception 'Não há carga anterior guardada.'; end if;
  delete from public.backlog_chamados where origem <> 'app';
  insert into public.backlog_chamados(id,id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,importado_em,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente)
    select id,id_chamado,data_identificacao,data_ref,categoria,subcategoria,tipo,item_sintoma,sistema_ofensor,cliente,site,status,prazo,importado_em,responsavel,empresa_responsavel,responsavel_rocco,fase,reincidente
    from jsonb_populate_recordset(null::public.backlog_chamados, d) x where coalesce(x.origem, 'importado') <> 'app';
  insert into public.backlog_chamados_carga(qtd) values (n);
  return n;
end $$;

-- Sincronização com as atividades: chamado criado na plataforma tem chave fixa; expurgado não gera (e remove) a atividade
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

  delete from backlog_melhorias m using backlog_chamados c where c.expurgado and c.chave_fixa is not null and m.chamado_chave = c.chave_fixa;
  perform set_config('app.sync','',true);
  drop table if exists _ch;
end $$;

-- Criar / editar chamado da plataforma
create or replace function public.chamado_salvar(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text; r backlog_chamados; novo uuid;
        v_ident date; v_ini date; v_fim date; v_sla date; v_ref date; v_resp text; v_emp text; v_exp boolean; v_prazo text; v_dias int; v_st text;
begin
  if uid is null or not is_active() then raise exception 'Sem permissão.'; end if;
  select nome into me from profiles where id = uid;
  v_resp := nullif(trim(p->>'responsavel'), '');
  if v_resp is null then raise exception 'Informe o responsável pela correção.'; end if;
  v_ident := nullif(p->>'data_identificacao','')::date; v_ini := nullif(p->>'data_inicio','')::date;
  v_fim := nullif(p->>'data_fim','')::date; v_sla := nullif(p->>'sla_gerado','')::date;
  if v_ini is not null and v_fim is not null and v_fim < v_ini then raise exception 'A data fim não pode ser anterior à data de início.'; end if;
  v_ref := coalesce(v_ini, v_ident, (now() at time zone 'America/Sao_Paulo')::date);
  v_emp := case when v_resp ilike 'almawave%' then 'Almawave' when v_resp ilike 'almaviva%' then 'Almaviva' else 'Outros' end;
  v_exp := coalesce((p->>'expurgado')::boolean, false);
  if v_exp and nullif(trim(p->>'justificativa_expurgo'), '') is null then raise exception 'Informe a justificativa do expurgo.'; end if;
  v_st := coalesce(nullif(trim(p->>'status'), ''), '1 - A iniciar');
  v_prazo := nullif(trim(p->>'prazo'), '');
  if v_prazo is null and v_fim is not null and v_sla is not null then v_prazo := case when v_fim <= v_sla then 'Dentro do prazo' else 'Fora do prazo' end; end if;
  v_dias := coalesce(nullif(p->>'dias_tratativa','')::int, case when v_ini is not null and v_fim is not null then v_fim - v_ini end);

  if p_id is null then
    insert into backlog_chamados(id_chamado, data_identificacao, data_ref, categoria, subcategoria, tipo, item_sintoma, sistema_ofensor, cliente, site, status, prazo,
        responsavel, empresa_responsavel, responsavel_rocco, reincidente, origem, responsavel_criacao, descricao_sinalizacao, visao_impacto, impacto_uso, tratativa, ticket,
        observacao, data_inicio, sla_gerado, data_fim, dias_tratativa, chamado_anterior, expurgado, justificativa_expurgo, criado_por)
    values ('P' || lpad(nextval('chamado_app_seq')::text, 4, '0'), v_ident, v_ref, nullif(trim(p->>'categoria'),''), nullif(trim(p->>'subcategoria'),''), nullif(trim(p->>'tipo'),''),
        nullif(trim(p->>'item_sintoma'),''), nullif(trim(p->>'sistema_ofensor'),''), nullif(trim(p->>'cliente'),''), nullif(trim(p->>'site'),''), v_st, v_prazo,
        v_resp, v_emp, nullif(trim(p->>'responsavel_rocco'),''), (p->>'reincidente')::boolean, 'app', coalesce(nullif(trim(p->>'responsavel_criacao'),''), me),
        nullif(trim(p->>'descricao_sinalizacao'),''), nullif(trim(p->>'visao_impacto'),''), nullif(trim(p->>'impacto_uso'),''), nullif(trim(p->>'tratativa'),''), nullif(trim(p->>'ticket'),''),
        nullif(trim(p->>'observacao'),''), v_ini, v_sla, v_fim, v_dias, nullif(trim(p->>'chamado_anterior'),''), v_exp, nullif(trim(p->>'justificativa_expurgo'),''), uid)
    returning id into novo;
    update backlog_chamados set chave_fixa = 'app|' || novo where id = novo;
    p_id := novo;
  else
    select * into r from backlog_chamados where id = p_id and origem = 'app';
    if not found then raise exception 'Chamado não encontrado (só os criados na plataforma podem ser editados aqui).'; end if;
    if r.criado_por is distinct from uid and not is_manager() and public.norm_nome(r.responsavel_rocco) is distinct from public.norm_nome(me) then
      raise exception 'Somente quem criou, o Analista Rocco do chamado ou Analista Sr, Gerente e Diretor podem editar.';
    end if;
    update backlog_chamados set data_identificacao = v_ident, data_ref = v_ref, categoria = nullif(trim(p->>'categoria'),''), subcategoria = nullif(trim(p->>'subcategoria'),''),
        tipo = nullif(trim(p->>'tipo'),''), item_sintoma = nullif(trim(p->>'item_sintoma'),''), sistema_ofensor = nullif(trim(p->>'sistema_ofensor'),''),
        cliente = nullif(trim(p->>'cliente'),''), site = nullif(trim(p->>'site'),''), status = v_st, prazo = v_prazo, responsavel = v_resp, empresa_responsavel = v_emp,
        responsavel_rocco = nullif(trim(p->>'responsavel_rocco'),''), reincidente = (p->>'reincidente')::boolean,
        responsavel_criacao = coalesce(nullif(trim(p->>'responsavel_criacao'),''), responsavel_criacao),
        descricao_sinalizacao = nullif(trim(p->>'descricao_sinalizacao'),''), visao_impacto = nullif(trim(p->>'visao_impacto'),''), impacto_uso = nullif(trim(p->>'impacto_uso'),''),
        tratativa = nullif(trim(p->>'tratativa'),''), ticket = nullif(trim(p->>'ticket'),''), observacao = nullif(trim(p->>'observacao'),''),
        data_inicio = v_ini, sla_gerado = v_sla, data_fim = v_fim, dias_tratativa = v_dias, chamado_anterior = nullif(trim(p->>'chamado_anterior'),''),
        expurgado = v_exp, justificativa_expurgo = nullif(trim(p->>'justificativa_expurgo'),''), atualizado_em = now()
      where id = p_id;
  end if;
  perform chamados_sincronizar();
  return p_id;
end $$;
revoke all on function public.chamado_salvar(uuid, jsonb) from public, anon;
grant execute on function public.chamado_salvar(uuid, jsonb) to authenticated;

-- Anexos do chamado (imagens, PDF, Word e Excel até 10 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos-chamados', 'anexos-chamados', false, 10485760,
  array['image/png','image/jpeg','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.chamado_anexos (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.backlog_chamados(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 200),
  tamanho integer not null check (tamanho between 1 and 10485760),
  tipo text not null,
  caminho text not null unique,
  criado_por uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  criado_em timestamptz not null default now());
create index if not exists chamado_anexos_ch on public.chamado_anexos (chamado_id, criado_em);
alter table public.chamado_anexos enable row level security;
drop policy if exists can_sel on public.chamado_anexos; drop policy if exists can_ins on public.chamado_anexos; drop policy if exists can_del on public.chamado_anexos;
create policy can_sel on public.chamado_anexos for select to authenticated using (public.is_active());
create policy can_ins on public.chamado_anexos for insert to authenticated with check (
  public.is_active() and criado_por = auth.uid() and caminho like chamado_id::text || '/%'
  and (select count(*) from public.chamado_anexos a where a.chamado_id = chamado_anexos.chamado_id) < 30);
create policy can_del on public.chamado_anexos for delete to authenticated using (public.is_active() and (criado_por = auth.uid() or public.is_manager()));
grant select, insert, delete on public.chamado_anexos to authenticated;

drop policy if exists can_obj_sel on storage.objects; drop policy if exists can_obj_ins on storage.objects; drop policy if exists can_obj_del on storage.objects;
create policy can_obj_sel on storage.objects for select to authenticated using (bucket_id = 'anexos-chamados' and public.is_active());
create policy can_obj_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'anexos-chamados' and public.is_active()
  and exists (select 1 from public.backlog_chamados c where c.id::text = (storage.foldername(name))[1]));
create policy can_obj_del on storage.objects for delete to authenticated using (
  bucket_id = 'anexos-chamados' and public.is_active()
  and (exists (select 1 from public.chamado_anexos a where a.caminho = name and (a.criado_por = auth.uid() or public.is_manager()))
    or not exists (select 1 from public.chamado_anexos a where a.caminho = name)));
