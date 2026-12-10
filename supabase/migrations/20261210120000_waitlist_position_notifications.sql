-- =====================================================================
-- AVISO QUANDO O MORADOR SOBE DE POSIÇÃO NA LISTA DE ESPERA
-- =====================================================================
-- Sempre que alguém sai da fila (desistiu ou ganhou a vaga), quem estava
-- ATRÁS dessa pessoa sobe uma posição e recebe um aviso no celular e no sino.
-- Se a fila inteira de um dia for apagada de uma vez, ninguém é avisado.
-- =====================================================================

create or replace function public.reservation_waitlist_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  g record;
  w record;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Para cada área/dia que teve alguém saindo da fila
  for g in
    select area, date, min(created_at) as first_removed
      from removed
     where date >= v_today
     group by area, date
  loop
    -- Avisa quem ficou na fila e estava atrás de quem saiu
    for w in
      select q.user_id, q.pos
        from (
          select user_id, created_at,
                 row_number() over (order by created_at) as pos
            from public.reservation_waitlist
           where area = g.area and date = g.date
        ) q
       where q.created_at > g.first_removed
    loop
      perform public.notify_user(
        w.user_id,
        case when w.pos = 1 then 'Você é o 1º da fila! ⏫' else 'Você subiu na fila ⏫' end,
        format('Agora você é o %sº da lista de espera do %s no dia %s.%s',
               w.pos, public.reservation_area_label(g.area), to_char(g.date, 'DD/MM/YYYY'),
               case when w.pos = 1 then ' Se a reserva for cancelada, ela passa automaticamente para você.' else '' end)
      );
    end loop;
  end loop;

  return null;
end;
$$;

drop trigger if exists reservation_waitlist_after_delete on public.reservation_waitlist;
create trigger reservation_waitlist_after_delete
  after delete on public.reservation_waitlist
  referencing old table as removed
  for each statement execute function public.reservation_waitlist_after_delete();
