-- 049 · To do diário: frequência da tarefa ao digitar.
--   Todo dia       → como sempre: a tarefa passa para a lista do dia seguinte.
--   Só hoje        → daily_tasks.pontual = true: fica só no dia em que foi criada (não passa para o dia seguinte).
--   Dias da semana → atividades_recorrentes: entra sozinha na lista dos dias escolhidos (seg a dom), uma vez por dia.
-- Idempotente.
alter table public.daily_tasks add column if not exists pontual boolean not null default false;

create table if not exists public.atividades_recorrentes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  bloco_numero int not null check (bloco_numero between 1 and 5),
  descricao text not null check (length(btrim(descricao)) between 1 and 500),
  dias smallint[] not null check (cardinality(dias) between 1 and 7 and dias <@ array[1,2,3,4,5,6,7]::smallint[]),   -- 1 = segunda … 7 = domingo
  ultima_data date,                      -- último dia em que entrou na lista (não volta se a pessoa apagar no mesmo dia)
  criado_em timestamptz not null default now()
);
create index if not exists atividades_recorrentes_user_idx on public.atividades_recorrentes (user_id);
alter table public.daily_tasks add column if not exists recorrente_id uuid references public.atividades_recorrentes(id) on delete set null;
create unique index if not exists daily_tasks_recorrente_unica on public.daily_tasks(block_id, recorrente_id) where recorrente_id is not null;

alter table public.atividades_recorrentes enable row level security;
drop policy if exists ar_sel on public.atividades_recorrentes;
create policy ar_sel on public.atividades_recorrentes for select to authenticated using (is_active() and (user_id = auth.uid() or is_viewer_all()));
drop policy if exists ar_ins on public.atividades_recorrentes;
create policy ar_ins on public.atividades_recorrentes for insert to authenticated with check (is_active() and user_id = auth.uid());
drop policy if exists ar_upd on public.atividades_recorrentes;
create policy ar_upd on public.atividades_recorrentes for update to authenticated using (is_active() and user_id = auth.uid()) with check (is_active() and user_id = auth.uid());
drop policy if exists ar_del on public.atividades_recorrentes;
create policy ar_del on public.atividades_recorrentes for delete to authenticated using (is_active() and user_id = auth.uid());
grant select, insert, update, delete on public.atividades_recorrentes to authenticated;

-- Coloca na lista do dia p_data (já criado, com seus 5 blocos) as tarefas recorrentes daquele dia da semana. Uma vez por dia; atômica.
create or replace function public.recorrentes_incorporar(p_data date) returns int language plpgsql as $$
declare n int;
begin
  if p_data > (now() at time zone 'America/Fortaleza')::date then raise exception 'data no futuro'; end if;
  with mov as (
    update atividades_recorrentes a set ultima_data = p_data
     where a.user_id = auth.uid() and extract(isodow from p_data)::smallint = any(a.dias)
       and (a.ultima_data is null or a.ultima_data < p_data)
       and exists(select 1 from daily_records r join daily_blocks b on b.daily_record_id = r.id where r.user_id = a.user_id and r.data = p_data and b.numero = a.bloco_numero)
    returning a.id, a.user_id, a.bloco_numero, a.descricao, a.criado_em)
  insert into daily_tasks(user_id, block_id, descricao, ordem, recorrente_id)
    select m.user_id, b.id, m.descricao,
           coalesce((select max(t.ordem) + 1 from daily_tasks t where t.block_id = b.id), 0) + (row_number() over (partition by b.id order by m.criado_em))::int - 1, m.id
    from mov m join daily_records r on r.user_id = m.user_id and r.data = p_data join daily_blocks b on b.daily_record_id = r.id and b.numero = m.bloco_numero
    on conflict (block_id, recorrente_id) where recorrente_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.recorrentes_incorporar(date) to authenticated;
