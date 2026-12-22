-- 068 · C-SAT da carteira igual ao painel C-SAT Rocco: só respostas de operadores (módulo Performance).
-- Antes, o Cockpit (Visão geral, Ranking, C-SAT por carteira) e a 1:1 somavam também as respostas de gestores (módulo Executive),
-- enquanto o painel abre em Performance. A assinatura e o formato da resposta não mudam. Para voltar: retire a linha do 'Módulo' e rode de novo.
create or replace function public.cockpit_csat(p_ini date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not cockpit_acesso() then raise exception 'Sem permissão.'; end if;
  if p_ini is null or p_fim is null or p_fim < p_ini then raise exception 'Período inválido.'; end if;
  with r as (
    select trim(linha->>'Operação') cliente, (linha->>'Avaliação CSAT')::numeric nota
    from csat_base
    where (linha->>'Dia da pesquisa') ~ '^\d{2}/\d{2}/\d{4}' and coalesce(linha->>'Avaliação CSAT', '') ~ '^[1-5]$'
      and lower(trim(linha->>'Módulo')) = 'performance'
      and to_date(substr(linha->>'Dia da pesquisa', 1, 10), 'DD/MM/YYYY') between p_ini and p_fim
  ), por_cliente as (
    select r.cliente, c.analista_id, count(*) n, count(*) filter (where nota >= 4) prom
    from r left join analista_clientes c on lower(trim(c.cliente)) = lower(r.cliente) where (is_viewer_all() or cockpit_ve(c.analista_id)) group by 1, 2
  )
  select jsonb_build_object(
    'geral', jsonb_build_object('n', (select count(*) from r where is_viewer_all() or exists (select 1 from analista_clientes c where cockpit_ve(c.analista_id) and lower(trim(c.cliente)) = lower(r.cliente))), 'prom', (select count(*) filter (where nota >= 4) from r where is_viewer_all() or exists (select 1 from analista_clientes c where cockpit_ve(c.analista_id) and lower(trim(c.cliente)) = lower(r.cliente)))),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('cliente', cliente, 'analista_id', analista_id, 'n', n, 'prom', prom) order by n desc) from por_cliente), '[]'::jsonb),
    'carteira_sem_resposta', coalesce((select jsonb_agg(jsonb_build_object('cliente', c.cliente, 'analista_id', c.analista_id)) from analista_clientes c
        where cockpit_ve(c.analista_id) and not exists (select 1 from r where lower(r.cliente) = lower(trim(c.cliente)))), '[]'::jsonb)
  ) into res;
  return res;
end $$;
