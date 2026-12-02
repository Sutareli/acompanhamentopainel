-- C-SAT Rocco: analistas (não guardiões) passam a CONSULTAR o módulo. Escrita continua só dos gestores (políticas *_ins/_upd/_del).
create or replace function public.csat_pode_ler() returns boolean language sql stable security definer set search_path = public as
$$ select is_viewer_all() or exists(select 1 from profiles where id = auth.uid() and ativo and perfil = 'analista') $$;

do $$
declare t text;
begin
  foreach t in array array['csat_base','csat_quadros','csat_ajustes','csat_cargas'] loop
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.csat_pode_ler())', t || '_ler', t);
  end loop;
end $$;
