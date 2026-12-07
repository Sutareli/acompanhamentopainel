-- 054 · A líder dos guardiões (profiles.lidera_guardioes) cria, edita, pausa e exclui as atividades fixas dos guardiões.
-- lider_ve(alvo) (migração 047) é verdadeiro só quando quem está logado é a líder e o alvo é um guardião.

drop policy if exists af2_sel on public.atividades_fixas;
create policy af2_sel on public.atividades_fixas for select
  using (is_active() and (analista_id = auth.uid() or is_viewer_all() or lider_ve(analista_id)));

drop policy if exists af2_ins on public.atividades_fixas;
create policy af2_ins on public.atividades_fixas for insert
  with check (is_manager() or lider_ve(analista_id));

drop policy if exists af2_upd on public.atividades_fixas;
create policy af2_upd on public.atividades_fixas for update
  using (is_manager() or lider_ve(analista_id))
  with check (is_manager() or lider_ve(analista_id));

drop policy if exists af2_del on public.atividades_fixas;
create policy af2_del on public.atividades_fixas for delete
  using (is_manager() or lider_ve(analista_id));

create or replace function public.fixa_editar(p_id uuid, p_descricao text, p_bloco integer, p_dias integer[], p_inicio date, p_fim date)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare hoje date := (now() at time zone 'America/Fortaleza')::date; v_desc text := trim(p_descricao); v_alvo uuid;
begin
  select analista_id into v_alvo from atividades_fixas where id = p_id;
  if v_alvo is null then raise exception 'Atividade fixa não encontrada.'; end if;
  if not (is_manager() or lider_ve(v_alvo)) then raise exception 'Somente administradores (ou a líder, para os guardiões) editam atividades fixas.'; end if;
  if v_desc is null or length(v_desc) not between 1 and 300 then raise exception 'Descrição inválida (1 a 300 caracteres).'; end if;
  if p_bloco not between 1 and 5 then raise exception 'Bloco inválido.'; end if;
  if p_dias is null or cardinality(p_dias) = 0 or exists(select 1 from unnest(p_dias) d where d not between 1 and 7) then raise exception 'Dias inválidos.'; end if;
  if p_fim is not null and p_fim < p_inicio then raise exception 'A data final não pode ser anterior ao início.'; end if;
  update atividades_fixas set descricao = v_desc, bloco_numero = p_bloco, dias = (select array_agg(distinct d order by d) from unnest(p_dias) d), data_inicio = p_inicio, data_fim = p_fim where id = p_id;
  update daily_tasks t set descricao = v_desc
    from daily_blocks b join daily_records r on r.id = b.daily_record_id
    where t.fixa_id = p_id and b.id = t.block_id and r.data >= hoje;
  delete from daily_tasks t using daily_blocks b, daily_records r
    where t.fixa_id = p_id and b.id = t.block_id and r.id = b.daily_record_id and r.data >= hoje and not t.concluida
      and not (r.data >= p_inicio and (p_fim is null or r.data <= p_fim) and extract(isodow from r.data)::int = any(p_dias));
  update daily_tasks t set block_id = nb.id
    from daily_blocks b, daily_records r, daily_blocks nb
    where t.fixa_id = p_id and b.id = t.block_id and r.id = b.daily_record_id and r.data >= hoje and not t.concluida
      and b.numero <> p_bloco and nb.daily_record_id = r.id and nb.numero = p_bloco
      and not exists(select 1 from daily_tasks x where x.block_id = nb.id and x.fixa_id = p_id);
end $function$;
