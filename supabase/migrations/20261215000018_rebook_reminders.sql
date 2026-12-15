-- "Due for a groom" reminders: staff list with WhatsApp nudge, customer prompt, daily Telegram summary.

create extension if not exists pg_cron;

alter table public.salon_settings add column groom_interval_weeks int not null default 6 check (groom_interval_weeks between 1 and 26);
alter table public.pets
  add column groom_interval_weeks int check (groom_interval_weeks between 1 and 26),  -- null = salon default
  add column last_reminded_at timestamptz,
  add column reminders_paused_until date;

-- Last groom per pet: completed bookings plus counter sales that named the pet.
create or replace function public.pet_groom_status(p_owner uuid default null)
returns table (
  pet_id uuid, owner_id uuid, pet_name text, species text, photo_url text,
  last_groom date, interval_weeks int, due_on date, next_booking timestamptz,
  last_reminded_at timestamptz, reminders_paused_until date
)
language sql stable security definer set search_path = ''
as $$
  with last as (
    select pet_id, max(d) as d from (
      select b.pet_id, (b.starts_at at time zone 'Asia/Singapore')::date as d from public.bookings b where b.status = 'completed'
      union all
      select s.pet_id, (s.created_at at time zone 'Asia/Singapore')::date from public.sales s where s.status = 'completed' and s.pet_id is not null
    ) x group by pet_id
  )
  select p.id, p.owner_id, p.name, p.species::text, p.photo_url,
         l.d, coalesce(p.groom_interval_weeks, ss.groom_interval_weeks),
         l.d + 7 * coalesce(p.groom_interval_weeks, ss.groom_interval_weeks),
         (select min(b.starts_at) from public.bookings b
           where b.pet_id = p.id and b.status in ('pending', 'confirmed') and b.starts_at > now()),
         p.last_reminded_at, p.reminders_paused_until
  from public.pets p
  join last l on l.pet_id = p.id
  cross join public.salon_settings ss
  where ss.id = 1 and (p_owner is null or p.owner_id = p_owner);
$$;
revoke execute on function public.pet_groom_status(uuid) from public, anon, authenticated;

-- customer: their own pets
create or replace function public.my_pets_due()
returns table (pet_id uuid, last_groom date, due_on date, next_booking timestamptz)
language sql stable security definer set search_path = ''
as $$
  select pet_id, last_groom, due_on, next_booking from public.pet_groom_status((select auth.uid()));
$$;
revoke execute on function public.my_pets_due() from public, anon;
grant execute on function public.my_pets_due() to authenticated;

-- staff: everyone due within p_days_ahead days with nothing booked
create or replace function public.admin_due_for_groom(p_days_ahead int default 7)
returns table (
  pet_id uuid, pet_name text, species text, photo_url text, customer_name text, phone text,
  last_groom date, interval_weeks int, due_on date, last_reminded_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  return query
  select g.pet_id, g.pet_name, g.species, g.photo_url, pr.full_name, pr.phone,
         g.last_groom, g.interval_weeks, g.due_on, g.last_reminded_at
  from public.pet_groom_status(null) g
  join public.profiles pr on pr.id = g.owner_id
  where g.next_booking is null
    and g.due_on <= (now() at time zone 'Asia/Singapore')::date + p_days_ahead
    and (g.reminders_paused_until is null or g.reminders_paused_until < (now() at time zone 'Asia/Singapore')::date)
  order by g.due_on;
end;
$$;
revoke execute on function public.admin_due_for_groom(int) from public, anon;
grant execute on function public.admin_due_for_groom(int) to authenticated;

create or replace function public.admin_pet_reminder(p_pet_id uuid, p_action text, p_weeks int default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_action = 'reminded' then
    update public.pets set last_reminded_at = now() where id = p_pet_id;
  elsif p_action = 'pause' then
    update public.pets set reminders_paused_until = (now() at time zone 'Asia/Singapore')::date + 7 * coalesce(p_weeks, 4) where id = p_pet_id;
  elsif p_action = 'interval' then
    update public.pets set groom_interval_weeks = p_weeks where id = p_pet_id;
  else
    raise exception 'Unknown action';
  end if;
end;
$$;
revoke execute on function public.admin_pet_reminder(uuid, text, int) from public, anon;
grant execute on function public.admin_pet_reminder(uuid, text, int) to authenticated;

-- daily summary to the salon's Telegram
create or replace function public.send_due_digest()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lines text;
  v_count int;
  v_site text;
begin
  select count(*), string_agg('- ' || pet_name || ' (' || coalesce(customer_name, '?') || '), due ' || to_char(due_on, 'DD Mon'), E'\n' order by due_on)
    into v_count, v_lines
  from (
    select g.pet_name, pr.full_name as customer_name, g.due_on
    from public.pet_groom_status(null) g join public.profiles pr on pr.id = g.owner_id
    where g.next_booking is null
      and g.due_on <= (now() at time zone 'Asia/Singapore')::date + 7
      and (g.reminders_paused_until is null or g.reminders_paused_until < (now() at time zone 'Asia/Singapore')::date)
      and (g.last_reminded_at is null or g.last_reminded_at < now() - interval '7 days')
    order by g.due_on limit 15
  ) t;
  if coalesce(v_count, 0) = 0 then return; end if;
  select site_url into v_site from public.notification_settings where id = 1;
  perform public.telegram_send(concat_ws(E'\n',
    'DUE FOR A GROOM: ' || v_count || case when v_count = 15 then '+' else '' end || ' pets with nothing booked',
    '', v_lines, '',
    'Send reminders: ' || v_site || '/admin'));
end;
$$;
revoke execute on function public.send_due_digest() from public, anon, authenticated;

-- 10:30am Singapore time every day except Wednesday (closed)
select cron.schedule('due-for-groom-digest', '30 2 * * 0,1,2,4,5,6', 'select public.send_due_digest()');
