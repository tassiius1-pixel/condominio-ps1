-- =====================================================================
-- LISTA DE ESPERA + CONFIRMAÇÃO DE RESERVAS + NOTIFICAÇÕES PELO SERVIDOR
-- =====================================================================
-- Regras:
--  * Se a área estiver ocupada, o morador pode entrar na lista de espera.
--  * Quando uma reserva é cancelada, ela passa AUTOMATICAMENTE para o 1º da
--    fila (respeitando a regra "salão x churrasqueira no mesmo dia").
--  * Reservas feitas com mais de 7 dias de antecedência precisam ser
--    confirmadas: 7 dias antes da data o morador é avisado e tem 48h para
--    confirmar. Lembrete com 24h restantes. Sem confirmação, a reserva é
--    cancelada e passa para a lista de espera.
--  * Todas as notificações são enviadas pelo próprio servidor (não dependem
--    do celular de quem cancelou) e também ficam salvas no sino do app.
--
-- ANTES DE RODAR: troque COLE_AQUI_A_CHAVE_ANON pela chave "anon public"
-- (Supabase > Project Settings > API Keys).
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Chave usada pelo servidor para chamar a função de push --------------
do $$
begin
  if exists (select 1 from vault.secrets where name = 'push_anon_key') then
    perform vault.update_secret(
      (select id from vault.secrets where name = 'push_anon_key'),
      'COLE_AQUI_A_CHAVE_ANON'
    );
  else
    perform vault.create_secret('COLE_AQUI_A_CHAVE_ANON', 'push_anon_key');
  end if;
end $$;

-- Novas colunas de confirmação ----------------------------------------
alter table public.reservations
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmation_requested_at timestamptz,
  add column if not exists confirmation_reminded_at timestamptz;

-- Reservas que já estão a 7 dias ou menos ficam confirmadas (evita
-- disparar pedidos de confirmação "em cima da hora" na implantação).
update public.reservations
   set confirmed_at = now()
 where confirmed_at is null
   and date::date - (now() at time zone 'America/Sao_Paulo')::date <= 7;

-- Tabela da lista de espera --------------------------------------------
create table if not exists public.reservation_waitlist (
  id uuid primary key default gen_random_uuid(),
  area text not null check (area in ('churrasco1', 'churrasco2', 'salao_festas')),
  date date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text,
  house_number integer,
  created_at timestamptz not null default now(),
  unique (area, date, user_id)
);

create index if not exists reservation_waitlist_area_date_idx
  on public.reservation_waitlist (area, date, created_at);

alter table public.reservation_waitlist enable row level security;

-- Quem é administração? -----------------------------------------------
create or replace function public.is_reservation_admin(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and lower(role::text) in ('admin', 'sindico', 'subsindico')
  );
$$;

drop policy if exists "waitlist_select" on public.reservation_waitlist;
create policy "waitlist_select" on public.reservation_waitlist
  for select to authenticated using (true);

drop policy if exists "waitlist_insert_own" on public.reservation_waitlist;
create policy "waitlist_insert_own" on public.reservation_waitlist
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "waitlist_delete_own_or_admin" on public.reservation_waitlist;
create policy "waitlist_delete_own_or_admin" on public.reservation_waitlist
  for delete to authenticated using (user_id = auth.uid() or public.is_reservation_admin());

-- Atualização em tempo real da lista de espera no app
do $$
begin
  alter publication supabase_realtime add table public.reservation_waitlist;
exception when others then null;
end $$;

-- Envio de notificação (sino + push no celular) ------------------------
create or replace function public.notify_user(p_user uuid, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  -- 1) Sempre fica registrada no sino do app (garantia mesmo sem push)
  begin
    insert into public.notifications (message, user_id)
    values (p_title || ' — ' || p_body, p_user);
  exception when others then
    raise warning 'notify_user: falha ao salvar notificação: %', sqlerrm;
  end;

  -- 2) Push no celular, enviado pelo servidor
  begin
    select decrypted_secret into v_key
      from vault.decrypted_secrets where name = 'push_anon_key' limit 1;

    perform net.http_post(
      url := 'https://hjrhipbzuzkxrzlffwlb.supabase.co/functions/v1/send-push-notification',
      body := jsonb_build_object(
        'userId', p_user,
        'title', p_title,
        'body', p_body,
        'data', jsonb_build_object('url', 'https://condominio-ps1.vercel.app/', 'view', 'reservations')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', v_key,
        'Authorization', 'Bearer ' || v_key
      )
    );
  exception when others then
    raise warning 'notify_user: falha ao enviar push: %', sqlerrm;
  end;
end;
$$;

revoke all on function public.notify_user(uuid, text, text) from public, anon, authenticated;

create or replace function public.reservation_area_label(p_area text)
returns text
language sql
immutable
as $$
  select case p_area
    when 'salao_festas' then 'Salão de Festas'
    when 'churrasco1' then 'Churrasqueira 1'
    when 'churrasco2' then 'Churrasqueira 2'
    else p_area
  end;
$$;

-- Reserva nova: decide se já nasce confirmada ---------------------------
create or replace function public.reservation_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.confirmed_at is null then
    -- Feita a 7 dias ou menos da data: não precisa confirmar.
    if new.date::date - (now() at time zone 'America/Sao_Paulo')::date <= 7 then
      new.confirmed_at := now();
    -- Reservas feitas pela administração não precisam confirmar.
    elsif public.is_reservation_admin(new.user_id) then
      new.confirmed_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reservation_before_insert on public.reservations;
create trigger reservation_before_insert
  before insert on public.reservations
  for each row execute function public.reservation_before_insert();

-- Reserva cancelada: passa para o 1º da lista de espera -----------------
create or replace function public.reservation_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  w record;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_conflict boolean;
begin
  if old.date::date < v_today then
    return old;
  end if;

  -- A área ainda está livre?
  if exists (select 1 from public.reservations
             where area = old.area and date::date = old.date::date) then
    return old;
  end if;

  for w in
    select * from public.reservation_waitlist
     where area = old.area and date = old.date::date
     order by created_at
  loop
    -- Regra: a mesma casa não pode ter Salão e Churrasqueira no mesmo dia.
    if w.area = 'salao_festas' then
      v_conflict := exists (select 1 from public.reservations r
                             where r.date::date = w.date and r.house_number = w.house_number
                               and r.area like 'churrasco%');
    else
      v_conflict := exists (select 1 from public.reservations r
                             where r.date::date = w.date and r.house_number = w.house_number
                               and r.area = 'salao_festas');
    end if;
    continue when v_conflict;

    insert into public.reservations (user_id, area, date, user_name, house_number)
    values (w.user_id, w.area, w.date, w.user_name, w.house_number);

    delete from public.reservation_waitlist where id = w.id;

    perform public.notify_user(
      w.user_id,
      'Reserva garantida! 🎉',
      format('Abriu uma vaga e o %s no dia %s agora está reservado para você (lista de espera).',
             public.reservation_area_label(w.area), to_char(w.date, 'DD/MM/YYYY'))
    );
    exit;
  end loop;

  return old;
end;
$$;

drop trigger if exists reservation_after_delete on public.reservations;
create trigger reservation_after_delete
  after delete on public.reservations
  for each row execute function public.reservation_after_delete();

-- Morador confirma a própria reserva -----------------------------------
create or replace function public.confirm_reservation(p_reservation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.reservations
     set confirmed_at = now()
   where id = p_reservation_id
     and confirmed_at is null
     and (user_id = auth.uid() or public.is_reservation_admin());
  return found;
end;
$$;

revoke all on function public.confirm_reservation(uuid) from public, anon;
grant execute on function public.confirm_reservation(uuid) to authenticated;

-- Rotina automática (roda a cada 15 min, só entre 8h e 21h) -------------
create or replace function public.process_reservation_confirmations()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_now_local timestamp := now() at time zone 'America/Sao_Paulo';
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if extract(hour from v_now_local) < 8 or extract(hour from v_now_local) >= 21 then
    return;
  end if;

  -- 1) Pedir confirmação (7 dias antes)
  for r in
    select * from public.reservations
     where confirmed_at is null
       and confirmation_requested_at is null
       and date::date >= v_today
       and date::date - v_today <= 7
  loop
    update public.reservations set confirmation_requested_at = now() where id = r.id;
    perform public.notify_user(
      r.user_id,
      'Confirme sua reserva',
      format('Você reservou o %s para %s. Confirme no app em até 48h, senão a reserva será liberada para a lista de espera.',
             public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'))
    );
  end loop;

  -- 2) Lembrete (faltando 24h para o prazo)
  for r in
    select * from public.reservations
     where confirmed_at is null
       and confirmation_requested_at <= now() - interval '24 hours'
       and confirmation_reminded_at is null
       and date::date >= v_today
  loop
    update public.reservations set confirmation_reminded_at = now() where id = r.id;
    perform public.notify_user(
      r.user_id,
      'Último aviso: confirme sua reserva',
      format('Sua reserva do %s em %s será cancelada se não for confirmada nas próximas 24h.',
             public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'))
    );
  end loop;

  -- 3) Cancelar as não confirmadas em 48h (passa para a lista de espera)
  for r in
    select * from public.reservations
     where confirmed_at is null
       and confirmation_requested_at <= now() - interval '48 hours'
       and date::date >= v_today
  loop
    delete from public.reservations where id = r.id;
    perform public.notify_user(
      r.user_id,
      'Reserva cancelada',
      format('Sua reserva do %s em %s foi cancelada porque não foi confirmada a tempo.',
             public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'))
    );
  end loop;
end;
$$;

revoke all on function public.process_reservation_confirmations() from public, anon, authenticated;

select cron.schedule(
  'reservas-confirmacao',
  '*/15 * * * *',
  $$select public.process_reservation_confirmations();$$
);
