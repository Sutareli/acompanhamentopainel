-- 058 · Cadastro de metas: indicadores sem meta nativa (contam como informados no cálculo) e exclusão de linhas.

create table if not exists public.cadmetas_isentos (
  id bigint generated always as identity primary key,
  kpi text not null check (length(trim(kpi)) > 0),
  produto text,                         -- null = vale para todos os clientes
  criado_por uuid references public.profiles(id),
  criado_em timestamptz not null default now()
);
create unique index if not exists cadmetas_isentos_unico on public.cadmetas_isentos (lower(trim(kpi)), coalesce(lower(trim(produto)), ''));
alter table public.cadmetas_isentos enable row level security;
drop policy if exists cmi2_sel on public.cadmetas_isentos;
create policy cmi2_sel on public.cadmetas_isentos for select using (is_active());
drop policy if exists cmi2_ins on public.cadmetas_isentos;
create policy cmi2_ins on public.cadmetas_isentos for insert with check (pode_cadmetas() and criado_por = auth.uid());
drop policy if exists cmi2_del on public.cadmetas_isentos;
create policy cmi2_del on public.cadmetas_isentos for delete using (pode_cadmetas());

-- Exclui linhas da base (uma ou todas as do filtro), registrando cada uma no histórico.
create or replace function public.cadmetas_excluir(p_ids bigint[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_cadmetas() then raise exception 'Você não tem permissão para excluir indicadores.'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Exclua no máximo 5.000 linhas por vez.'; end if;
  insert into cadmetas_historico(base_id, campanha, kpi, produto, de, para, usuario)
    select id, campanha, kpi, produto, jsonb_build_object('num', meta_num, 'txt', meta_txt, 'fmt', meta_fmt), jsonb_build_object('excluida', true), auth.uid()
    from cadmetas_base where id = any(p_ids);
  delete from cadmetas_base where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cadmetas_excluir(bigint[]) from public, anon;
grant execute on function public.cadmetas_excluir(bigint[]) to authenticated;
