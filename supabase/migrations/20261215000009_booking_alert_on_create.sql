-- Send the Telegram alert once the booking, add-ons and estimate are all saved.
create or replace function public.create_booking(
  p_pet_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_addon_ids uuid[] default '{}',
  p_transport_service_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_pet public.pets;
  v_service public.services;
  v_settings public.salon_settings;
  v_total int;
  v_price int;
  v_addon uuid;
  v_booking uuid;
  v_local timestamp;
begin
  if auth.uid() is null then raise exception 'Please sign in to book'; end if;

  select * into v_pet from public.pets where id = p_pet_id and owner_id = auth.uid();
  if not found then raise exception 'Pet not found'; end if;

  select * into v_service from public.services where id = p_service_id and kind = 'main' and active;
  if not found then raise exception 'Service not available'; end if;
  if v_service.species is not null and v_service.species <> v_pet.species then
    raise exception 'This service is not available for %', v_pet.species;
  end if;
  if v_pet.species = 'dog' and v_pet.size is null then
    raise exception 'Please set your dog''s size before booking';
  end if;

  -- slot must be offered and have space
  if not exists (select 1 from public.available_slots(
        (p_starts_at at time zone (select timezone from public.salon_settings where id = 1))::date) a
      where a.starts_at = p_starts_at) then
    raise exception 'That time slot is no longer available';
  end if;

  v_total := public.price_for(v_service.id, v_pet.size);
  if v_total is null then raise exception 'No price set for this pet size'; end if;

  select * into v_settings from public.salon_settings where id = 1;
  v_local := p_starts_at at time zone v_settings.timezone;
  if v_service.weekend_surcharge and extract(dow from v_local)::int in (0, 6) then
    v_total := v_total + v_settings.weekend_surcharge_cents;
  end if;

  insert into public.bookings (customer_id, pet_id, service_id, starts_at, transport_service_id, notes, estimated_total_cents)
  values (auth.uid(), v_pet.id, v_service.id, p_starts_at, null, p_notes, 0)
  returning id into v_booking;

  foreach v_addon in array coalesce(p_addon_ids, '{}') loop
    if not exists (select 1 from public.services where id = v_addon and kind = 'addon' and active) then
      raise exception 'Invalid add-on';
    end if;
    v_price := public.price_for(v_addon, v_pet.size);
    insert into public.booking_addons (booking_id, service_id, price_cents) values (v_booking, v_addon, v_price);
    v_total := v_total + v_price;
  end loop;

  if p_transport_service_id is not null then
    if not exists (select 1 from public.services where id = p_transport_service_id and kind = 'transport' and active) then
      raise exception 'Invalid transport option';
    end if;
    v_total := v_total + public.price_for(p_transport_service_id, v_pet.size);
  end if;

  update public.bookings
     set estimated_total_cents = v_total, transport_service_id = p_transport_service_id
   where id = v_booking;
  perform public.notify_booking(v_booking, 'new');
  return v_booking;
end;
$$;
