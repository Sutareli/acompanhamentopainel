-- Jornada 1:1: cada registro pode ser marcado com a operação (cliente da carteira) a que se refere,
-- para montar a apresentação do trabalho feito numa operação.
alter table public.ciclos_1a1_itens add column if not exists cliente text;
create index if not exists ciclos_1a1_itens_cliente on public.ciclos_1a1_itens (lower(cliente));

create or replace function public.j1a1_itens_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_manager() then return new; end if;
  if old.criado_por is distinct from auth.uid() then
    if new.texto is distinct from old.texto or new.tipo is distinct from old.tipo or new.etapa is distinct from old.etapa
       or new.imagem is distinct from old.imagem or new.ciclo_id is distinct from old.ciclo_id or new.ordem is distinct from old.ordem
       or new.cliente is distinct from old.cliente then
      raise exception 'Você só pode marcar como feito o que o gestor registrou.';
    end if;
  end if;
  new.criado_por := old.criado_por;
  return new;
end $$;
