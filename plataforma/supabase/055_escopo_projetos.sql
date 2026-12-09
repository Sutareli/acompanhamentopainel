-- 055 · Projetos separados em duas frentes (mesmo funil):
--   time  = projetos individuais dos analistas (workshop, implantação de operação…), apresentados ao time;
--   rocco = projetos da plataforma Rocco (módulos, visões de dados…), apresentados à Almawave.

alter table public.microdeliveries add column if not exists escopo text;
alter table public.microdeliveries drop constraint if exists microdeliveries_escopo_chk;
alter table public.microdeliveries add constraint microdeliveries_escopo_chk check (escopo is null or escopo in ('time','rocco'));

-- Projeto sem frente definida vira "time" (cadastros antigos, importação, atividade que vira projeto).
create or replace function public.md_fase_padrao() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.tipo_projeto = 'macro' and new.escopo is null then new.escopo := 'time'; end if;
  if new.tipo_projeto = 'macro' and new.fase is null then
    new.fase := md_fase_inicial(new.a_iniciar, new.em_andamento, new.concluido, new.cancelado, new.quantidade);
    new.fases_datas := coalesce(new.fases_datas, '{}'::jsonb)
      || jsonb_build_object('ideia', coalesce(new.fases_datas->>'ideia', (now() at time zone 'America/Fortaleza')::date::text))
      || jsonb_build_object(new.fase, coalesce(new.fases_datas->>new.fase, (now() at time zone 'America/Fortaleza')::date::text));
  end if;
  return new;
end $$;

-- Classificação inicial dos projetos existentes (sem mexer na "última atualização").
alter table public.microdeliveries disable trigger md_bu;
update public.microdeliveries set escopo = 'time'
 where tipo_projeto = 'macro' and id in ('bf9d719a-1c7e-4f8f-b6da-691fdcf3a542','ee2c1e34-a394-4462-b464-bb6ffbbf5b8e','6de3a2f5-8af2-4568-ad71-f574566e5fad','25aadb4b-db71-436d-9474-ed5f5f64fbb6');
update public.microdeliveries set escopo = 'rocco' where tipo_projeto = 'macro' and escopo is null;
alter table public.microdeliveries enable trigger md_bu;

-- Histórico registra a troca de frente.
create or replace function public.md_before_update()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare k text; o jsonb:=to_jsonb(old); n jsonb:=to_jsonb(new); so text; sn text;
begin
  new.atualizado_em := now();
  foreach k in array array['criticidade','responsavel_id','demanda','resumo','data_target','quantidade','a_iniciar','em_andamento','concluido','cancelado','observacoes','tipo_projeto','com_quem_id','fase','escopo'] loop
    if o->k is distinct from n->k then
      insert into microdelivery_history(microdelivery_id,usuario_id,campo_alterado,valor_anterior,valor_novo) values(old.id,auth.uid(),k,o->>k,n->>k);
    end if;
  end loop;
  so:=md_status(old.a_iniciar,old.em_andamento,old.concluido,old.cancelado,old.quantidade);
  sn:=md_status(new.a_iniciar,new.em_andamento,new.concluido,new.cancelado,new.quantidade);
  if so<>sn then insert into microdelivery_history(microdelivery_id,usuario_id,campo_alterado,valor_anterior,valor_novo) values(old.id,auth.uid(),'status_geral',so,sn); end if;
  return new;
end $function$;

create or replace view public.v_microdeliveries with (security_invoker = true) as
 SELECT m.id, m.criticidade, m.responsavel_id, m.criado_por, m.demanda, m.resumo, m.data_target, m.quantidade,
    m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.observacoes, m.criado_em, m.atualizado_em,
    m.mes_referencia, m.tipo_projeto, m.com_quem_id,
    p.nome AS responsavel_nome, c.nome AS com_quem_nome,
    md_status(m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.quantidade) AS status_geral,
    m.data_target < (now() AT TIME ZONE 'America/Fortaleza'::text)::date AND (m.a_iniciar + m.em_andamento) > 0 AS atrasada,
    CASE WHEN (m.quantidade - m.cancelado) = 0 THEN NULL::numeric
         ELSE round(100.0 * m.concluido::numeric / (m.quantidade - m.cancelado)::numeric) END AS pct_conclusao,
    m.fase, m.fases_datas, m.escopo
   FROM microdeliveries m
     JOIN profiles p ON p.id = m.responsavel_id
     LEFT JOIN profiles c ON c.id = m.com_quem_id;
