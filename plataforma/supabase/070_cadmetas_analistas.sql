-- Analistas (perfil "analista") podem alterar metas e criar indicadores no Cadastro de metas.
-- Subir nova base, replicar, excluir e "indicadores sem meta nativa" continuam só com gestores / quem tem a marca edita_metas.
create or replace function public.pode_cadmetas_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select pode_cadmetas() or exists (select 1 from profiles where id = auth.uid() and ativo and perfil = 'analista')
$$;
grant execute on function public.pode_cadmetas_editar() to authenticated;

create or replace function public.cadmetas_definir(p_ids bigint[], p_num double precision, p_txt text, p_fmt text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_cadmetas_editar() then raise exception 'Você não tem permissão para alterar metas.'; end if;
  p_txt := nullif(trim(p_txt), '');
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Selecione no máximo 5.000 linhas por vez.'; end if;
  insert into cadmetas_historico(base_id, campanha, kpi, produto, de, para, usuario)
    select id, campanha, kpi, produto,
           jsonb_build_object('num', meta_num, 'txt', meta_txt, 'fmt', meta_fmt),
           jsonb_build_object('num', p_num, 'txt', p_txt, 'fmt', p_fmt), auth.uid()
    from cadmetas_base
    where id = any(p_ids) and (meta_num, meta_txt, meta_fmt) is distinct from (p_num, p_txt, p_fmt);
  update cadmetas_base set meta_num = p_num, meta_txt = p_txt, meta_fmt = p_fmt, atualizado_em = now(), atualizado_por = auth.uid()
    where id = any(p_ids) and (meta_num, meta_txt, meta_fmt) is distinct from (p_num, p_txt, p_fmt);
  get diagnostics n = row_count;
  return n;
end $$;

-- Cria linhas novas (campanha × indicador) já com a meta. Ignora as que já existem (mesma campanha, indicador, produto, mês e período).
create or replace function public.cadmetas_criar(p_linhas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare base int; validas int; n int;
begin
  if not pode_cadmetas_editar() then raise exception 'Você não tem permissão para criar indicadores.'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'Nenhuma linha para criar.'; end if;
  if jsonb_array_length(p_linhas) > 2000 then raise exception 'Crie no máximo 2.000 linhas por vez.'; end if;
  select coalesce(max(linha), 0) into base from cadmetas_base;
  create temp table _novas on commit drop as
    select row_number() over () as rn, nullif(trim(x.campanha), '') campanha, nullif(trim(x.kpi), '') kpi, x.meta_num, nullif(x.meta_txt, '') meta_txt, x.meta_fmt,
           nullif(x.mes, '') mes, nullif(x.periodo, '') periodo, nullif(trim(x.produto), '') produto, nullif(trim(x.tipo), '') tipo
    from jsonb_to_recordset(p_linhas) as x(campanha text, kpi text, meta_num double precision, meta_txt text, meta_fmt text, mes text, periodo text, produto text, tipo text);
  delete from _novas where campanha is null or kpi is null;
  select count(*) into validas from _novas;
  delete from _novas z where exists (select 1 from cadmetas_base b
    where lower(trim(coalesce(b.campanha, ''))) = lower(z.campanha) and lower(trim(coalesce(b.kpi, ''))) = lower(z.kpi)
      and lower(trim(coalesce(b.produto, ''))) = lower(coalesce(z.produto, '')) and coalesce(b.mes, '') = coalesce(z.mes, '') and coalesce(b.periodo, '') = coalesce(z.periodo, ''));
  with ins as (
    insert into cadmetas_base(linha, campanha, kpi, meta_num, meta_txt, meta_fmt, mes, periodo, produto, tipo, atualizado_por)
      select base + row_number() over (order by rn), campanha, kpi, meta_num, meta_txt, meta_fmt, mes, periodo, produto, tipo, auth.uid() from _novas
      returning id, campanha, kpi, produto, meta_num, meta_txt, meta_fmt
  ), h as (
    insert into cadmetas_historico(base_id, campanha, kpi, produto, de, para, usuario)
      select id, campanha, kpi, produto, jsonb_build_object('num', null, 'txt', null, 'fmt', null),
             jsonb_build_object('num', meta_num, 'txt', meta_txt, 'fmt', meta_fmt, 'criada', true), auth.uid() from ins
  )
  select count(*) into n from ins;
  return jsonb_build_object('criadas', n, 'ignoradas', validas - n);
end $$;
revoke all on function public.cadmetas_criar(jsonb) from public, anon;
grant execute on function public.cadmetas_criar(jsonb) to authenticated;
