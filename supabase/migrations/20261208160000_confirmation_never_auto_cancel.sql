-- =====================================================================
-- CONFIRMAÇÃO DE RESERVA SEM CANCELAMENTO AUTOMÁTICO
-- =====================================================================
-- O sistema NUNCA cancela uma reserva sozinho. Ele:
--  1) pede a confirmação 7 dias antes;
--  2) lembra o morador quando faltam 24h para o prazo de 48h;
--  3) após 48h sem confirmação, avisa a ADMINISTRAÇÃO (síndico, subsíndico
--     e admin) SOMENTE se houver alguém na lista de espera. A administração
--     entra em contato com o morador e decide.
-- =====================================================================

alter table public.reservations
  add column if not exists confirmation_overdue_notified_at timestamptz;

create or replace function public.process_reservation_confirmations()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  a record;
  v_now_local timestamp := now() at time zone 'America/Sao_Paulo';
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_queue integer;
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
      format('Você reservou o %s para %s. Por favor, toque em "Confirmar" na tela de Reservas do app.',
             public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'))
    );
  end loop;

  -- 2) Lembrete ao morador (24h depois do pedido)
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
      'Lembrete: confirme sua reserva',
      format('Sua reserva do %s em %s ainda não foi confirmada. Confirme no app para a administração saber que você vai usar.',
             public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'))
    );
  end loop;

  -- 3) Após 48h sem confirmação E com lista de espera: avisa a administração
  --    (a reserva CONTINUA valendo; se entrar alguém na fila depois, avisa nessa hora)
  for r in
    select * from public.reservations
     where confirmed_at is null
       and confirmation_requested_at <= now() - interval '48 hours'
       and confirmation_overdue_notified_at is null
       and date::date >= v_today
  loop
    select count(*) into v_queue
      from public.reservation_waitlist
     where area = r.area and date = r.date::date;

    continue when v_queue = 0;

    update public.reservations set confirmation_overdue_notified_at = now() where id = r.id;

    for a in
      select id from public.profiles
       where lower(role::text) in ('admin', 'sindico', 'subsindico')
    loop
      perform public.notify_user(
        a.id,
        'Reserva não confirmada',
        format('Casa %s (%s) não confirmou o %s do dia %s e há %s pessoa(s) na lista de espera. Entre em contato com o morador e confirme ou cancele em Reservas → "Reservas não confirmadas".',
               coalesce(r.house_number::text, '?'), coalesce(r.user_name, 'morador'),
               public.reservation_area_label(r.area), to_char(r.date::date, 'DD/MM/YYYY'), v_queue)
      );
    end loop;
  end loop;
end;
$$;

revoke all on function public.process_reservation_confirmations() from public, anon, authenticated;
