-- 056 · Projeto pode ficar sem data target (nem todo projeto tem previsão de término).
-- Atividades continuam com data target obrigatória. Sem data = nunca "atrasado".
alter table public.microdeliveries alter column data_target drop not null;
alter table public.microdeliveries drop constraint if exists microdeliveries_target_chk;
alter table public.microdeliveries add constraint microdeliveries_target_chk check (data_target is not null or tipo_projeto = 'macro');

create or replace view public.v_microdeliveries with (security_invoker = true) as
 SELECT m.id, m.criticidade, m.responsavel_id, m.criado_por, m.demanda, m.resumo, m.data_target, m.quantidade,
    m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.observacoes, m.criado_em, m.atualizado_em,
    m.mes_referencia, m.tipo_projeto, m.com_quem_id,
    p.nome AS responsavel_nome, c.nome AS com_quem_nome,
    md_status(m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.quantidade) AS status_geral,
    coalesce(m.data_target < (now() AT TIME ZONE 'America/Fortaleza'::text)::date AND (m.a_iniciar + m.em_andamento) > 0, false) AS atrasada,
    CASE WHEN (m.quantidade - m.cancelado) = 0 THEN NULL::numeric
         ELSE round(100.0 * m.concluido::numeric / (m.quantidade - m.cancelado)::numeric) END AS pct_conclusao,
    m.fase, m.fases_datas, m.escopo
   FROM microdeliveries m
     JOIN profiles p ON p.id = m.responsavel_id
     LEFT JOIN profiles c ON c.id = m.com_quem_id;
