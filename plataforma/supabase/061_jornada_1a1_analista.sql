-- Jornada 1:1: o analista vê e preenche a própria jornada (só a dele).
-- Pode: ver os próprios ciclos, iniciar o ciclo do mês, registrar itens, editar/excluir o que ele mesmo escreveu
-- e marcar como feito (sem alterar o texto) o que o gestor registrou. Datas, conclusão de etapas e resultado ficam com o gestor.
create or replace function public.j1a1_meu_ciclo(p_ciclo uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ciclos_1a1 c join profiles p on p.id = c.analista_id
                 where c.id = p_ciclo and c.analista_id = auth.uid() and p.ativo and p.perfil = 'analista')
$$;
create or replace function public.j1a1_minha_pasta(p_pasta text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ciclos_1a1 c join profiles p on p.id = c.analista_id
                 where c.id::text = p_pasta and c.analista_id = auth.uid() and p.ativo and p.perfil = 'analista')
$$;

create policy c1a1_analista_sel on public.ciclos_1a1 for select using (analista_id = (select auth.uid()));
create policy c1a1_analista_ins on public.ciclos_1a1 for insert with check (
  analista_id = (select auth.uid()) and etapas_ok = '{}' and resultado is null
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.ativo and p.perfil = 'analista'));

create policy c1a1i_analista_sel on public.ciclos_1a1_itens for select using (public.j1a1_meu_ciclo(ciclo_id));
create policy c1a1i_analista_ins on public.ciclos_1a1_itens for insert with check (public.j1a1_meu_ciclo(ciclo_id) and criado_por = (select auth.uid()));
create policy c1a1i_analista_upd on public.ciclos_1a1_itens for update using (public.j1a1_meu_ciclo(ciclo_id)) with check (public.j1a1_meu_ciclo(ciclo_id));
create policy c1a1i_analista_del on public.ciclos_1a1_itens for delete using (public.j1a1_meu_ciclo(ciclo_id) and criado_por = (select auth.uid()));

-- No que o gestor escreveu, o analista só muda o "feito".
create or replace function public.j1a1_itens_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_manager() then return new; end if;
  if old.criado_por is distinct from auth.uid() then
    if new.texto is distinct from old.texto or new.tipo is distinct from old.tipo or new.etapa is distinct from old.etapa
       or new.imagem is distinct from old.imagem or new.ciclo_id is distinct from old.ciclo_id or new.ordem is distinct from old.ordem then
      raise exception 'Você só pode marcar como feito o que o gestor registrou.';
    end if;
  end if;
  new.criado_por := old.criado_por;
  return new;
end $$;
drop trigger if exists j1a1_itens_guarda on public.ciclos_1a1_itens;
create trigger j1a1_itens_guarda before update on public.ciclos_1a1_itens for each row execute function public.j1a1_itens_guarda();

-- Imagens: pasta = id do ciclo.
create policy j1a1_analista_sel on storage.objects for select using (bucket_id = 'jornada-1a1' and public.j1a1_minha_pasta((storage.foldername(name))[1]));
create policy j1a1_analista_ins on storage.objects for insert with check (bucket_id = 'jornada-1a1' and public.j1a1_minha_pasta((storage.foldername(name))[1]));
create policy j1a1_analista_del on storage.objects for delete using (bucket_id = 'jornada-1a1' and owner_id = (select auth.uid())::text and public.j1a1_minha_pasta((storage.foldername(name))[1]));
