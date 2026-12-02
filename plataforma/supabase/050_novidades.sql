-- 050 · Novidades: melhorias aplicadas na plataforma, mostradas num aviso no primeiro acesso do dia.
-- Cada novidade diz para quais perfis vale; cada pessoa só vê as do seu perfil. Quem cadastra: Analista Sr (is_manager()).
create table if not exists public.novidades (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) between 1 and 120),
  descricao text not null default '',
  perfis text[] not null check (cardinality(perfis) > 0 and perfis <@ array['diretor','gerente','analista_sr','analista','guardiao']),
  publicada_em timestamptz not null default now(),
  criado_por uuid default auth.uid() references public.profiles(id) on delete set null
);
create index if not exists novidades_publicada_idx on public.novidades (publicada_em desc);

create table if not exists public.novidades_leitura (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  vista_em timestamptz not null default now()
);

alter table public.novidades enable row level security;
alter table public.novidades_leitura enable row level security;
drop policy if exists nv_sel on public.novidades;
create policy nv_sel on public.novidades for select to authenticated
  using (is_active() and (is_manager() or exists(select 1 from profiles p where p.id = auth.uid() and p.perfil = any(novidades.perfis))));
drop policy if exists nv_ins on public.novidades;
create policy nv_ins on public.novidades for insert to authenticated with check (is_manager());
drop policy if exists nv_upd on public.novidades;
create policy nv_upd on public.novidades for update to authenticated using (is_manager()) with check (is_manager());
drop policy if exists nv_del on public.novidades;
create policy nv_del on public.novidades for delete to authenticated using (is_manager());
drop policy if exists nl_all on public.novidades_leitura;
create policy nl_all on public.novidades_leitura for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.novidades, public.novidades_leitura to authenticated;

-- Melhorias dos últimos dias (aparecem no primeiro aviso de cada pessoa).
insert into public.novidades (titulo, descricao, perfis, publicada_em)
select * from (values
  ('Post-it de ideias', 'Botão 📝 no canto inferior direito de qualquer tela (ou Alt+N): anote a ideia e aperte Enter. Ela cai na Caixa de ideias, no topo do To do diário, para você mandar a um bloco de hoje ou agendar para outro dia.', array['diretor','gerente','analista_sr','analista','guardiao'], timestamptz '2026-12-02 14:15-03'),
  ('Post-it fixado na tela do computador', 'No post-it, clique em "📌 Fixar na tela": ele vira uma janelinha que fica por cima de todos os programas (Chrome ou Edge no computador).', array['diretor','gerente','analista_sr','analista','guardiao'], timestamptz '2026-12-02 14:20-03'),
  ('Frequência das tarefas no To do diário', 'Ao digitar uma tarefa, escolha: Todo dia (continua nos próximos dias), Só hoje, ou Dias da semana (entra sozinha nos dias marcados). O quadro "Repetem na semana" mostra e para as repetições.', array['diretor','gerente','analista_sr','analista','guardiao'], timestamptz '2026-12-02 14:30-03'),
  ('Meu cockpit', 'Novo item "Meu cockpit" no menu: seus indicadores de execução, jornada e carteira.', array['analista'], timestamptz '2026-12-01 18:40-03'),
  ('Cockpit: visão geral executiva', 'O Cockpit ganhou a Visão geral com KPIs da equipe, desempenho individual e pontos de atenção, além da aba de comportamento de uso.', array['diretor','gerente','analista_sr'], timestamptz '2026-12-01 12:00-03'),
  ('C-SAT Rocco com telas próprias', 'O C-SAT Rocco agora tem telas próprias do painel (Painel, Análise detalhada, Evolução e Comentários), com os mesmos números da planilha, filtros e modo apresentação.', array['diretor','gerente','analista_sr'], timestamptz '2026-12-01 17:00-03'),
  ('Correção/manutenção: filtro por responsável', 'Filtre os chamados por responsável. O cadastro de chamados passou a ter os campos do formulário de abertura, e os dias de tratativa são calculados pelas datas.', array['diretor','gerente','analista_sr','analista','guardiao'], timestamptz '2026-12-01 10:00-03'),
  ('Menu com grupos recolhíveis', 'O menu lateral foi organizado em Minha rotina, Equipe e Chamados e melhorias; cada grupo abre e fecha.', array['gerente','analista_sr','analista','guardiao'], timestamptz '2026-11-30 15:00-03')
) as v(titulo, descricao, perfis, publicada_em)
where not exists (select 1 from public.novidades);
