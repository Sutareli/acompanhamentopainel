-- 059 · Cadastro de metas: replica a meta para campanhas sem meta.
-- Origem válida: MESMO produto, EXATAMENTE o mesmo indicador e o mesmo cliente no início do nome da campanha
-- (1ª palavra; evita, p.ex., campanhas GOL cadastradas com produto KEETA). Só replica quando TODAS as campanhas
-- de origem têm a mesma meta (metas divergentes ficam em branco para definir à mão). Sem meta = vazio ou traço.
-- p_simular = true só conta o que mudaria. Cada linha preenchida entra no histórico (marcada como replicada).
create or replace function public.cadmetas_replicar(p_simular boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_linhas int; v_ind int; v_div int;
begin
  if not pode_cadmetas() then raise exception 'Você não tem permissão para alterar metas.'; end if;
  drop table if exists _rep;
  create temp table _rep on commit drop as
  with base as (
    select id, trim(produto) p, trim(kpi) k, upper(split_part(trim(coalesce(campanha, '')), ' ', 1)) w, meta_num, meta_txt, meta_fmt,
           (meta_num is null and (meta_txt is null or trim(meta_txt) in ('', '—', '–', '-'))) as vazia
    from cadmetas_base where nullif(trim(produto), '') is not null and nullif(trim(kpi), '') is not null
  ), grupos as (
    select p, k, w, count(distinct (meta_num, meta_txt, meta_fmt)) metas,
           (array_agg(meta_num))[1] meta_num, (array_agg(meta_txt))[1] meta_txt, (array_agg(meta_fmt))[1] meta_fmt
    from base where not vazia group by p, k, w
  )
  select b.id, g.p, g.k, g.w, g.metas, g.meta_num, g.meta_txt, g.meta_fmt
  from base b join grupos g on g.p = b.p and g.k = b.k and g.w = b.w where b.vazia;
  select count(*) filter (where metas = 1), count(distinct (p, k, w)) filter (where metas = 1), count(*) filter (where metas > 1)
    into v_linhas, v_ind, v_div from _rep;
  if not p_simular and v_linhas > 0 then
    insert into cadmetas_historico(base_id, campanha, kpi, produto, de, para, usuario)
      select c.id, c.campanha, c.kpi, c.produto, jsonb_build_object('num', c.meta_num, 'txt', c.meta_txt, 'fmt', c.meta_fmt),
             jsonb_build_object('num', r.meta_num, 'txt', r.meta_txt, 'fmt', r.meta_fmt, 'replicada', true), auth.uid()
      from cadmetas_base c join _rep r on r.id = c.id where r.metas = 1;
    update cadmetas_base c set meta_num = r.meta_num, meta_txt = r.meta_txt, meta_fmt = r.meta_fmt, atualizado_em = now(), atualizado_por = auth.uid()
      from _rep r where r.id = c.id and r.metas = 1;
  end if;
  return jsonb_build_object('linhas', v_linhas, 'indicadores', v_ind, 'divergentes', v_div);
end $$;
revoke all on function public.cadmetas_replicar(boolean) from public, anon;
grant execute on function public.cadmetas_replicar(boolean) to authenticated;
