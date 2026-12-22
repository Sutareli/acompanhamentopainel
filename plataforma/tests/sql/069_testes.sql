-- Testes da migração 069 (meu ranking). Só em Postgres de TESTE, com as migrações até a 069. Tudo é desfeito no final.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ck(nome text, ok boolean) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FALHOU: %', nome; end if; raise notice 'ok - %', nome; end $$;
insert into auth.users(id,email) select ('00000000-0000-0000-0000-0000000000c'||i)::uuid, 'c'||i||'@r' from generate_series(1,4) i on conflict do nothing;
insert into public.profiles(id,nome,email,perfil,ativo) values
 ('00000000-0000-0000-0000-0000000000c1','SrM','c1@r','analista_sr',true),('00000000-0000-0000-0000-0000000000c2','AnA','c2@r','analista',true),
 ('00000000-0000-0000-0000-0000000000c3','AnB','c3@r','analista',true),('00000000-0000-0000-0000-0000000000c4','Gu','c4@r','guardiao',true)
 on conflict (id) do update set perfil = excluded.perfil, nome = excluded.nome, ativo = true;
update public.ranking_config set regra = null;
insert into public.analista_clientes(cliente, analista_id) values ('Cli A','00000000-0000-0000-0000-0000000000c2'),('Cli B','00000000-0000-0000-0000-0000000000c3');
-- A: 10 de 20 positivas; B: 20 de 20. Uma resposta de gestor em A não conta.
insert into public.csat_base(linha) select jsonb_build_object('Operação', o, 'Módulo', md, 'Avaliação CSAT', nt, 'Dia da pesquisa', '02/11/2026')
 from (select 'Cli A' o, 'performance' md, case when i <= 10 then '5' else '1' end nt from generate_series(1,20) i union all select 'Cli B', 'performance', '4' from generate_series(1,20) union all select 'Cli A', 'executive', '5') x;
insert into public.microdeliveries(tipo_projeto,criticidade,responsavel_id,criado_por,demanda,data_target,quantidade,a_iniciar,concluido,cancelado)
 select 'micro','media', ('00000000-0000-0000-0000-0000000000'||u)::uuid, '00000000-0000-0000-0000-0000000000c1', 't', '2026-11-10', 10, 0, 10, 0 from (values ('c2'),('c3')) v(u);
insert into public.daily_records(user_id, data) select ('00000000-0000-0000-0000-0000000000'||u)::uuid, d::date from (values ('c2'),('c3')) v(u), generate_series(date '2026-11-02', date '2026-11-30', '1 day') d where extract(isodow from d) < 6;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c2',false) \gset
do $$ declare r jsonb; begin
  r := meu_ranking('2026-11-01');
  perform pg_temp.ck('posição própria', (r #>> '{atual,pos}')::int = 2 and (r #>> '{atual,com_nota}')::int = 2);
  perform pg_temp.ck('medidas próprias, só operadores', (r #>> '{atual,medidas,csat,n}')::int = 20 and (r #>> '{atual,medidas,csat,ok}')::int = 10);
  perform pg_temp.ck('nada de colega na resposta', r::text not like '%AnB%' and r::text not like '%c3%' and r::text not like '%Cli%');
  perform pg_temp.ck('primeiro mês sem anterior', r -> 'anterior' = 'null'::jsonb);
  begin perform meu_ranking('2026-11-01','00000000-0000-0000-0000-0000000000c3'); perform pg_temp.ck('não vê a de colega', false);
  exception when raise_exception then perform pg_temp.ck('não vê a de colega', sqlerrm = 'Sem permissão.'); end;
  begin perform * from ranking_posicoes('2026-11-01','2026-11-30'); perform pg_temp.ck('função interna fechada', false);
  exception when insufficient_privilege then perform pg_temp.ck('função interna fechada', true); end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false) \gset
do $$ begin perform pg_temp.ck('gestão vê a de um analista', (meu_ranking('2026-11-01','00000000-0000-0000-0000-0000000000c3') #>> '{atual,pos}')::int = 1); end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c4',false) \gset
do $$ begin begin perform meu_ranking('2026-11-01'); perform pg_temp.ck('guardião fica fora', false); exception when raise_exception then perform pg_temp.ck('guardião fica fora', sqlerrm = 'Sem permissão.'); end; end $$;
rollback;
