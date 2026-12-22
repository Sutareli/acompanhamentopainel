-- Testes da migração 067 (ranking). Só em Postgres de TESTE, com as migrações até a 067. Tudo é desfeito no final.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ck(nome text, ok boolean) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FALHOU: %', nome; end if; raise notice 'ok - %', nome; end $$;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000b1','sr@r'),('00000000-0000-0000-0000-0000000000b3','an@r') on conflict do nothing;
insert into public.profiles(id,nome,email,perfil,ativo) values
 ('00000000-0000-0000-0000-0000000000b1','SrR','sr@r','analista_sr',true),('00000000-0000-0000-0000-0000000000b3','AnR','an@r','analista',true)
 on conflict (id) do update set perfil = excluded.perfil, ativo = true;
insert into public.microdeliveries(tipo_projeto,criticidade,responsavel_id,criado_por,demanda,data_target,quantidade,a_iniciar,concluido,cancelado,rotina)
select t, c, '00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000b1', d, current_date + dd, q, a, k, x, r from (values
 ('micro','media','vencida',-3,1,1,0,0,false),('micro','alta','feita',-3,3,0,2,1,false),('micro','recorrente','recorrente',-3,5,5,0,0,false),
 ('micro','media','rotina',-3,7,7,0,0,true),('macro','media','projeto',-3,9,9,0,0,false),('micro','media','futura',5,11,11,0,0,false)) v(t,c,d,dd,q,a,k,x,r);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false) \gset
do $$ declare r record; begin
  select * into r from ranking_entregas(current_date - 10, current_date + 10) where id = '00000000-0000-0000-0000-0000000000b3';
  perform pg_temp.ck('só avulsa, sem canceladas, futuras, recorrentes, rotina e projetos', r.total = 3 and r.vencidas = 1);
  perform pg_temp.ck('Sr não entra', not exists (select 1 from ranking_entregas(current_date - 10, current_date) where id = '00000000-0000-0000-0000-0000000000b1'));
  update ranking_config set regra = '{"cobertura":50}';
  perform pg_temp.ck('gestor grava a regra', (select regra->>'cobertura' from ranking_config) = '50');
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b3',false) \gset
do $$ declare n int; begin
  perform pg_temp.ck('analista não lê a regra', not exists (select 1 from ranking_config));
  update ranking_config set regra = null; get diagnostics n = row_count;
  perform pg_temp.ck('analista não grava', n = 0);
  begin perform * from ranking_entregas(current_date, current_date); perform pg_temp.ck('analista não consulta', false);
  exception when raise_exception then perform pg_temp.ck('analista não consulta', sqlerrm = 'Sem permissão.'); end;
end $$;
rollback;
