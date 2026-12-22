-- Testes da migração 066 (To do unificado) e da volta à versão anterior. Só em Postgres de TESTE. Tudo é desfeito no final.
-- Exige o esquema completo, com as migrações até a 066 aplicadas.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ck(nome text, ok boolean) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FALHOU: %', nome; end if; raise notice 'ok - %', nome; end $$;
create or replace function pg_temp.hoje() returns date language sql as $$ select (now() at time zone 'America/Fortaleza')::date $$;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','sr@t'),('00000000-0000-0000-0000-0000000000a3','an@t'),('00000000-0000-0000-0000-0000000000a4','gu@t'),
 ('00000000-0000-0000-0000-0000000000a5','li@t') on conflict do nothing;
insert into public.profiles(id,nome,email,perfil,ativo) values
 ('00000000-0000-0000-0000-0000000000a1','Sr','sr@t','analista_sr',true),('00000000-0000-0000-0000-0000000000a3','An','an@t','analista',true),
 ('00000000-0000-0000-0000-0000000000a4','Gu','gu@t','guardiao',true),('00000000-0000-0000-0000-0000000000a5','Li','li@t','analista',true)
 on conflict (id) do update set perfil = excluded.perfil, ativo = true;
update public.profiles set lidera_guardioes = (id = '00000000-0000-0000-0000-0000000000a5');
create or replace function pg_temp.sou(x text) returns void language sql as $$ select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000'||x,false) $$;
create or replace function pg_temp.abrir(d date) returns void language plpgsql as $$ declare r uuid; begin
  insert into daily_records(user_id,data) values (auth.uid(),d) returning id into r;
  insert into daily_blocks(user_id,daily_record_id,numero,nome,duracao_planejada_min) select auth.uid(), r, n, 'B'||n, 60 from generate_series(1,5) n; end $$;
create or replace function pg_temp.nova(txt text, alvo date, resp text default null, q int default 1) returns uuid language plpgsql as $$ declare i uuid; begin
  insert into microdeliveries(tipo_projeto,criticidade,responsavel_id,criado_por,demanda,data_target,quantidade,a_iniciar)
   values ('micro','media',coalesce(('00000000-0000-0000-0000-0000000000'||resp)::uuid,auth.uid()),auth.uid(),txt,alvo,q,q) returning id into i; return i; end $$;
create or replace function pg_temp.st(i uuid) returns text language sql as $$ select status_geral from v_microdeliveries where id = i $$;
create or replace function pg_temp.nd(i uuid, d date default null) returns bigint language sql as $$ select count(*) from daily_tasks t join daily_blocks b on b.id=t.block_id join daily_records r on r.id=b.daily_record_id where t.micro_id=i and (d is null or r.data=d) $$;

update public.todo_unificado_config set modo = 'desligado', pilotos = '{}';
set role authenticated;

-- 1) chave desligada: nada muda
select pg_temp.sou('a1') \gset
do $$ declare i uuid; begin
  perform pg_temp.abrir(pg_temp.hoje());
  i := pg_temp.nova('Item do gestor', pg_temp.hoje());
  perform pg_temp.ck('desligada: atividade não entra no To do', pg_temp.nd(i) = 0);
  perform pg_temp.ck('desligada: incorporar não faz nada', unificado_incorporar(pg_temp.hoje()) = 0 and pg_temp.nd(i) = 0);
  insert into microdeliveries(tipo_projeto,criticidade,responsavel_id,criado_por,demanda,quantidade,a_iniciar) values ('macro','media',auth.uid(),auth.uid(),'Projeto P',1,1);
end $$;
select pg_temp.sou('a3') \gset
do $$ begin
  perform pg_temp.ck('desligada: analista vê as atividades de todos, como hoje', exists(select 1 from microdeliveries where demanda = 'Item do gestor'));
  update todo_unificado_config set modo = 'todos';
  perform pg_temp.ck('analista não liga a chave', not todo_unificado_ativo());
end $$;

-- 2) piloto: só quem está na lista
select pg_temp.sou('a1') \gset
update public.todo_unificado_config set modo = 'piloto', pilotos = array['00000000-0000-0000-0000-0000000000a1'::uuid];
do $$ begin perform pg_temp.ck('piloto: ligado para o gestor', todo_unificado_ativo()); end $$;
select pg_temp.sou('a3') \gset
do $$ begin perform pg_temp.ck('piloto: desligado para o time', not todo_unificado_ativo() and exists(select 1 from microdeliveries where demanda = 'Item do gestor')); end $$;

-- 3) ligada para todos
select pg_temp.sou('a1') \gset
update public.todo_unificado_config set modo = 'todos';
select pg_temp.sou('a3') \gset
do $$ declare i uuid; k uuid; t uuid; h date := pg_temp.hoje(); f uuid; r uuid; b uuid; begin
  perform pg_temp.ck('analista não vê atividade de outra pessoa', not exists(select 1 from microdeliveries where demanda = 'Item do gestor'));
  perform pg_temp.ck('nem o histórico dela', not exists(select 1 from microdelivery_history where valor_novo = 'Item do gestor'));
  perform pg_temp.ck('projetos continuam visíveis', exists(select 1 from microdeliveries where demanda = 'Projeto P'));
  perform pg_temp.abrir(h-1); perform pg_temp.abrir(h);
  i := pg_temp.nova('Enviar ata', h);
  perform pg_temp.ck('entrega entra no dia', pg_temp.nd(i,h) = 1);
  perform unificado_incorporar(h); perform unificado_incorporar(h);
  perform pg_temp.ck('incorporar não duplica', pg_temp.nd(i) = 1);
  select id into t from daily_tasks where micro_id = i;
  update daily_tasks set concluida = true where id = t;
  perform pg_temp.ck('marcar no To do conclui a atividade', pg_temp.st(i) = 'concluido' and (select concluido_em is not null from microdeliveries where id = i));
  update daily_tasks set concluida = false where id = t;
  perform pg_temp.ck('desmarcar reabre', pg_temp.st(i) = 'a_iniciar' and (select concluido_em is null from microdeliveries where id = i));
  update microdeliveries set a_iniciar = 0, concluido = 1 where id = i;
  perform pg_temp.ck('concluir a atividade marca o To do', (select concluida and concluida_em is not null from daily_tasks where id = t));
  update microdeliveries set a_iniciar = 1, concluido = 0 where id = i;
  perform pg_temp.ck('reabrir desmarca', (select not concluida from daily_tasks where id = t));
  update daily_tasks set descricao = 'Enviar ata nova' where id = t;
  perform pg_temp.ck('texto acompanha (To do → atividade)', (select demanda = 'Enviar ata nova' from microdeliveries where id = i));
  update microdeliveries set demanda = 'Enviar ata v3' where id = i;
  perform pg_temp.ck('texto acompanha (atividade → To do)', (select descricao = 'Enviar ata v3' from daily_tasks where id = t));
  update microdeliveries set data_target = h+1 where id = i;
  perform pg_temp.ck('para amanhã: sai de hoje', pg_temp.nd(i) = 0);
  update microdeliveries set data_target = h where id = i;
  perform pg_temp.ck('volta para hoje', pg_temp.nd(i,h) = 1);
  update microdeliveries set a_iniciar = 0, cancelado = 1 where id = i;
  perform pg_temp.ck('cancelada não pesa no dia', pg_temp.nd(i) = 0);
  -- quantidade
  k := pg_temp.nova('Cinco bases', h, null, 5);
  update microdeliveries set a_iniciar = 2, concluido = 3 where id = k;
  perform pg_temp.ck('parcial: To do segue aberto', (select not concluida from daily_tasks where micro_id = k));
  update daily_tasks set concluida = true where micro_id = k;
  perform pg_temp.ck('marcar conclui as que faltavam', (select concluido = 5 from microdeliveries where id = k));
  -- atrasada de ontem: histórico de ontem não muda
  k := pg_temp.nova('Atrasada', h-1);
  insert into daily_tasks(user_id,block_id,descricao,micro_id,pontual) select auth.uid(), b2.id, 'Atrasada', k, true from daily_blocks b2 join daily_records r2 on r2.id=b2.daily_record_id where r2.user_id=auth.uid() and r2.data=h-1 and b2.numero=1;
  update microdeliveries set a_iniciar = 0, concluido = 1 where id = k;
  perform pg_temp.ck('atrasada feita hoje: ontem continua pendente', (select count(*) filter (where concluida) = 1 and count(*) = 2 from daily_tasks where micro_id = k));
  -- já fiz com data anterior
  insert into microdeliveries(tipo_projeto,criticidade,responsavel_id,criado_por,demanda,data_target,quantidade,concluido,concluido_em)
    values ('micro','media',auth.uid(),auth.uid(),'Já fiz ontem',h-1,1,1,((h-1)::text||' 12:00-03')::timestamptz) returning id into k;
  perform pg_temp.ck('já fiz ontem: entra feita no dia de ontem', pg_temp.nd(k,h-1) = 1 and pg_temp.nd(k) = 1 and (select concluida from daily_tasks where micro_id = k));
  -- agendada antiga vira entrega na data
  insert into atividades_futuras(user_id,bloco_numero,data_alvo,descricao) values (auth.uid(),3,h,'Agendada antes') returning id into f;
  perform futuras_incorporar(h); perform unificado_incorporar(h);
  perform pg_temp.ck('agendada vira entrega sem duplicar', (select count(*) = 1 and bool_and(micro_id is not null) from daily_tasks where futura_id = f));
  -- rotina vira entrega
  select b3.id into b from daily_blocks b3 join daily_records r3 on r3.id=b3.daily_record_id where r3.user_id=auth.uid() and r3.data=h and b3.numero=2;
  insert into daily_tasks(user_id,block_id,descricao) values (auth.uid(),b,'Ler e-mails') returning id into t;
  k := tarefa_para_entrega(t);
  perform pg_temp.ck('rotina → entrega: mesma linha, ligada', pg_temp.nd(k) = 1 and tarefa_para_entrega(t) = k);
  -- excluir e desfazer
  delete from microdeliveries where id = k;
  perform pg_temp.ck('excluir tira do dia', not exists(select 1 from daily_tasks where id = t));
  perform lixeira_restaurar((select id from lixeira where registro_id = k));
  perform pg_temp.ck('desfazer exclusão devolve ao dia', pg_temp.nd(k,h) = 1);
end $$;

-- 4) gestor e líder
select pg_temp.sou('a1') \gset
do $$ declare i uuid; begin
  i := pg_temp.nova('Enviada pelo gestor', pg_temp.hoje(), 'a3');
  perform pg_temp.ck('enviada cai no To do da pessoa', (select count(*) = 1 from daily_tasks where micro_id = i and user_id = '00000000-0000-0000-0000-0000000000a3'));
  i := pg_temp.nova('Do guardião', pg_temp.hoje(), 'a4');
  perform pg_temp.ck('dia não aberto: espera a pessoa abrir', pg_temp.nd(i) = 0);
  update microdeliveries set responsavel_id = '00000000-0000-0000-0000-0000000000a4' where demanda = 'Enviada pelo gestor';
  perform pg_temp.ck('trocar o responsável tira do To do antigo', not exists(select 1 from daily_tasks where descricao = 'Enviada pelo gestor'));
end $$;
select pg_temp.sou('a4') \gset
do $$ begin perform pg_temp.abrir(pg_temp.hoje()); perform unificado_incorporar(pg_temp.hoje());
  perform pg_temp.ck('ao abrir o dia, as enviadas entram', (select count(*) = 2 from daily_tasks where micro_id is not null)); end $$;
select pg_temp.sou('a5') \gset
do $$ begin perform pg_temp.ck('líder vê as dos guardiões e não as dos analistas',
  exists(select 1 from microdeliveries where demanda = 'Do guardião') and not exists(select 1 from microdeliveries where demanda = 'Enviar ata v3')); end $$;

-- 5) VOLTAR pela chave: tudo o que foi criado aparece nas telas antigas
select pg_temp.sou('a1') \gset
create temp table antes as select (select count(*) from microdeliveries) m, (select count(*) from daily_tasks) t;
update public.todo_unificado_config set modo = 'desligado';
do $$ begin perform pg_temp.ck('voltar não perde registro', (select m = (select count(*) from microdeliveries) and t = (select count(*) from daily_tasks) from antes)); end $$;
select pg_temp.sou('a3') \gset
do $$ declare i uuid; begin
  perform pg_temp.ck('voltar: analista volta a ver todas', exists(select 1 from microdeliveries where demanda = 'Item do gestor'));
  perform pg_temp.ck('voltar: entregas da lista nova estão em Atividades', exists(select 1 from v_microdeliveries where demanda = 'Já fiz ontem' and status_geral = 'concluido'));
  i := pg_temp.nova('Depois de voltar', pg_temp.hoje());
  perform pg_temp.ck('voltar: atividade nova não vai ao To do', pg_temp.nd(i) = 0);
end $$;
reset role;

-- 6) religar funciona
update public.todo_unificado_config set modo = 'todos';
set role authenticated;
do $$ begin perform unificado_incorporar(pg_temp.hoje());
  perform pg_temp.ck('religar: pendente criada na versão antiga entra na lista', exists(select 1 from daily_tasks where descricao = 'Depois de voltar')); end $$;
reset role;
do $$ begin raise notice 'TODOS OS TESTES PASSARAM'; end $$;
rollback;
