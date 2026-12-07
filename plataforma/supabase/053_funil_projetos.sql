-- 053 · Funil dos Projetos (tipo_projeto = 'macro')
-- Etapas: Ideia → Priorização → Especificação → Análise de esforço → Chamado aberto → Desenvolvimento → Homologação → Produção.
-- fase: etapa atual · fases_datas: data em que o projeto entrou em cada etapa ({"ideia":"2026-12-07", ...}).

alter table public.microdeliveries
  add column if not exists fase text,
  add column if not exists fases_datas jsonb not null default '{}'::jsonb;

alter table public.microdeliveries drop constraint if exists microdeliveries_fase_chk;
alter table public.microdeliveries add constraint microdeliveries_fase_chk
  check (fase is null or fase in ('ideia','priorizacao','especificacao','analise_esforco','chamado_aberto','desenvolvimento','homologacao','producao'));

-- Etapa inicial deduzida das unidades (projetos já existentes e importações em lote).
create or replace function public.md_fase_inicial(a int, e int, c int, x int, q int) returns text
language sql immutable as $$
  select case when c > 0 and a + e = 0 then 'producao' when e > 0 then 'desenvolvimento' else 'ideia' end
$$;

-- Projeto sem etapa recebe uma (no cadastro ou quando uma atividade vira projeto).
create or replace function public.md_fase_padrao() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.tipo_projeto = 'macro' and new.fase is null then
    new.fase := md_fase_inicial(new.a_iniciar, new.em_andamento, new.concluido, new.cancelado, new.quantidade);
    new.fases_datas := coalesce(new.fases_datas, '{}'::jsonb)
      || jsonb_build_object('ideia', coalesce(new.fases_datas->>'ideia', (now() at time zone 'America/Fortaleza')::date::text))
      || jsonb_build_object(new.fase, coalesce(new.fases_datas->>new.fase, (now() at time zone 'America/Fortaleza')::date::text));
  end if;
  return new;
end $$;

drop trigger if exists md_b0_fase on public.microdeliveries;
create trigger md_b0_fase before insert or update on public.microdeliveries
  for each row execute function public.md_fase_padrao();

-- Projetos que já existem (sem mexer na "última atualização").
alter table public.microdeliveries disable trigger md_bu;
update public.microdeliveries set
  fase = md_fase_inicial(a_iniciar, em_andamento, concluido, cancelado, quantidade),
  fases_datas = jsonb_build_object('ideia', (criado_em at time zone 'America/Fortaleza')::date::text)
    || jsonb_build_object(md_fase_inicial(a_iniciar, em_andamento, concluido, cancelado, quantidade), (atualizado_em at time zone 'America/Fortaleza')::date::text)
where tipo_projeto = 'macro' and fase is null;
alter table public.microdeliveries enable trigger md_bu;

-- Histórico: mudança de etapa entra no histórico do projeto.
create or replace function public.md_before_update()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare k text; o jsonb:=to_jsonb(old); n jsonb:=to_jsonb(new); so text; sn text;
begin
  new.atualizado_em := now();
  foreach k in array array['criticidade','responsavel_id','demanda','resumo','data_target','quantidade','a_iniciar','em_andamento','concluido','cancelado','observacoes','tipo_projeto','com_quem_id','fase'] loop
    if o->k is distinct from n->k then
      insert into microdelivery_history(microdelivery_id,usuario_id,campo_alterado,valor_anterior,valor_novo) values(old.id,auth.uid(),k,o->>k,n->>k);
    end if;
  end loop;
  so:=md_status(old.a_iniciar,old.em_andamento,old.concluido,old.cancelado,old.quantidade);
  sn:=md_status(new.a_iniciar,new.em_andamento,new.concluido,new.cancelado,new.quantidade);
  if so<>sn then insert into microdelivery_history(microdelivery_id,usuario_id,campo_alterado,valor_anterior,valor_novo) values(old.id,auth.uid(),'status_geral',so,sn); end if;
  return new;
end $function$;

-- A view passa a expor a etapa (colunas novas no fim, sem mudar as existentes).
create or replace view public.v_microdeliveries with (security_invoker = true) as
 SELECT m.id, m.criticidade, m.responsavel_id, m.criado_por, m.demanda, m.resumo, m.data_target, m.quantidade,
    m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.observacoes, m.criado_em, m.atualizado_em,
    m.mes_referencia, m.tipo_projeto, m.com_quem_id,
    p.nome AS responsavel_nome, c.nome AS com_quem_nome,
    md_status(m.a_iniciar, m.em_andamento, m.concluido, m.cancelado, m.quantidade) AS status_geral,
    m.data_target < (now() AT TIME ZONE 'America/Fortaleza'::text)::date AND (m.a_iniciar + m.em_andamento) > 0 AS atrasada,
    CASE WHEN (m.quantidade - m.cancelado) = 0 THEN NULL::numeric
         ELSE round(100.0 * m.concluido::numeric / (m.quantidade - m.cancelado)::numeric) END AS pct_conclusao,
    m.fase, m.fases_datas
   FROM microdeliveries m
     JOIN profiles p ON p.id = m.responsavel_id
     LEFT JOIN profiles c ON c.id = m.com_quem_id;
