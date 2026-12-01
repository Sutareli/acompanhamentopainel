-- 047 · Cockpit: analista vê o próprio; líder dos guardiões vê também os guardiões.
-- (Já aplicada no projeto pelas migrações cockpit_proprio_analista e lider_dos_guardioes.)
-- · cockpit_acesso(): Diretor/Gerente/Analista Sr ou analista ativo.
-- · cockpit_ve(alvo): viewers veem todos; analista vê a si; o líder dos guardiões (profiles.lidera_guardioes) vê também os guardiões.
-- · definir_lider_guardioes(id): só is_manager(); no máximo um líder (índice único parcial); null remove.
-- · cockpit_resumo/uso/dias/csat/calor/timeline passam a filtrar por cockpit_ve(); viewers continuam vendo tudo.
alter table public.profiles add column if not exists lidera_guardioes boolean not null default false;
create unique index if not exists profiles_um_lider_guardioes on public.profiles (lidera_guardioes) where lidera_guardioes;
-- · lider_ve(alvo): o líder dos guardiões lê (somente leitura) as jornadas dos guardiões — policies j_sel de daily_records/blocks/tasks, agenda, imprevistos e acessos_ler.
