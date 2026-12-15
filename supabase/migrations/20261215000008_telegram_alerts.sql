-- Telegram alerts to the salon when a booking is made or cancelled.
-- The bot token lives in Supabase Vault as 'telegram_bot_token'; the chat to post to is set in notification_settings.

create extension if not exists pg_net with schema extensions;

create table public.notification_settings (
  id int primary key default 1 check (id = 1),
  telegram_chat_id text,
  notify_new boolean not null default true,
  notify_cancellations boolean not null default true,
  site_url text not null default 'https://lecuddles.vercel.app'
);
insert into public.notification_settings (id) values (1) on conflict do nothing;

alter table public.notification_settings enable row level security;
create policy "notification settings admin read" on public.notification_settings for select to authenticated
  using ((select public.is_admin()));
create policy "notification settings admin update" on public.notification_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.notify_booking(p_booking_id uuid, p_kind text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ns public.notification_settings;
  v_token text;
  v_tz text;
  v_text text;
  r record;
begin
  select * into ns from public.notification_settings where id = 1;
  if ns.telegram_chat_id is null then return; end if;
  if p_kind = 'new' and not ns.notify_new then return; end if;
  if p_kind = 'cancelled' and not ns.notify_cancellations then return; end if;

  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'telegram_bot_token' limit 1;
  if v_token is null then return; end if;
  select timezone into v_tz from public.salon_settings where id = 1;

  select b.starts_at, b.notes, b.estimated_total_cents,
         p.name as pet, p.breed, p.species::text as species, p.size::text as size, p.is_anxious_or_aggressive as anxious, p.notes as pet_notes,
         s.name as service, t.name as transport,
         pr.full_name, pr.phone,
         (select string_agg(sa.name, ', ' order by sa.sort_order)
            from public.booking_addons ba join public.services sa on sa.id = ba.service_id
           where ba.booking_id = b.id) as addons
    into r
    from public.bookings b
    join public.pets p on p.id = b.pet_id
    join public.services s on s.id = b.service_id
    left join public.services t on t.id = b.transport_service_id
    left join public.profiles pr on pr.id = b.customer_id
   where b.id = p_booking_id;
  if not found then return; end if;

  v_text := concat_ws(E'\n',
    case when p_kind = 'new' then 'NEW BOOKING' else 'BOOKING CANCELLED' end,
    to_char(r.starts_at at time zone v_tz, 'Dy DD Mon, HH12:MI AM'),
    '',
    'Pet: ' || r.pet || ' (' || concat_ws(', ', r.breed, coalesce(r.size || ' ' || r.species, r.species)) || ')',
    'Service: ' || r.service || coalesce(' + ' || r.addons, ''),
    case when r.transport is not null then 'Transport: ' || r.transport end,
    case when r.anxious then 'WARNING: anxious or aggressive with strangers' end,
    case when r.pet_notes is not null then 'Pet notes: ' || r.pet_notes end,
    case when r.notes is not null then 'Customer notes: ' || r.notes end,
    'Owner: ' || concat_ws(' ', r.full_name, r.phone),
    'Estimate: $' || trim(to_char(r.estimated_total_cents / 100.0, 'FM999990.00')),
    '',
    ns.site_url || '/admin'
  );

  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
    body := jsonb_build_object('chat_id', ns.telegram_chat_id, 'text', v_text, 'disable_web_page_preview', true),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  -- never let an alert failure stop a booking
  raise warning 'notify_booking failed: %', sqlerrm;
end;
$$;

revoke execute on function public.notify_booking(uuid, text) from public, anon, authenticated;

-- cancellations (by the customer online or by staff)
create or replace function public.on_booking_cancelled()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status in ('pending', 'confirmed') and new.starts_at > now() then
    perform public.notify_booking(new.id, 'cancelled');
  end if;
  return new;
end;
$$;
revoke execute on function public.on_booking_cancelled() from public, anon, authenticated;

create trigger bookings_notify_cancelled
  after update of status on public.bookings
  for each row execute function public.on_booking_cancelled();
