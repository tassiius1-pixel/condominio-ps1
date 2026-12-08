-- Verifica, antes do cadastro, se o CPF ou o nome de usuário já estão em uso.
-- Retorna apenas "sim/não" (não expõe nenhum dado do morador).
create or replace function public.check_signup_availability(p_cpf text, p_username text)
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'cpf_taken', exists (
      select 1 from public.profiles
      where regexp_replace(coalesce(cpf, ''), '\D', '', 'g') = regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g')
        and regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g') <> ''
    ),
    'username_taken', exists (
      select 1 from public.profiles
      where lower(username) = lower(trim(coalesce(p_username, '')))
    )
  );
$$;

revoke all on function public.check_signup_availability(text, text) from public;
grant execute on function public.check_signup_availability(text, text) to anon, authenticated;
