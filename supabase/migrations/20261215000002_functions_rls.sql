-- Le Cuddles: helper functions, business logic (RPC) and row level security

-- ---------- helpers ----------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- create a profile for every new auth user (supports optional referral code in metadata)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_referrer uuid;
begin
  if new.raw_user_meta_data ? 'referral_code' then
    select id into v_referrer from public.profiles
     where referral_code = upper(new.raw_user_meta_data ->> 'referral_code');
  end if;
  insert into public.profiles (id, full_name, phone, referred_by)
  values (new.id, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone', v_referrer);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.price_for(p_service_id uuid, p_size public.pet_size)
returns int
language sql stable set search_path = ''
as $$
  select price_cents from public.service_prices
   where service_id = p_service_id and (size = p_size or size is null)
   order by size nulls last
   limit 1;
$$;

-- points balance for the signed-in customer
create or replace view public.my_points
with (security_invoker = true) as
  select customer_id, coalesce(sum(delta), 0)::int as points
    from public.loyalty_ledger
   group by customer_id;

-- completed grooms count toward the stamp card
create or replace view public.my_stamps
with (security_invoker = true) as
  select customer_id, count(*)::int as completed_grooms
    from public.bookings
   where status = 'completed'
   group by customer_id;

-- ---------- profile ----------
create or replace function public.update_my_profile(p_full_name text, p_phone text)
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set full_name = p_full_name, phone = p_phone where id = auth.uid();
$$;

-- ---------- availability ----------
create or replace function public.available_slots(p_day date)
returns table (starts_at timestamptz, remaining int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.salon_settings;
begin
  select * into s from public.salon_settings where id = 1;
  if p_day < (now() at time zone s.timezone)::date
     or p_day > (now() at time zone s.timezone)::date + s.booking_window_days
     or extract(dow from p_day)::int = any (s.closed_weekdays)
     or exists (select 1 from public.closures c where c.day = p_day) then
    return;
  end if;
  return query
    select ts, (s.capacity_per_slot - count(b.id))::int
      from unnest(s.slot_times) as t(slot)
      cross join lateral (select (p_day + t.slot) at time zone s.timezone as ts) x
      left join public.bookings b on b.starts_at = x.ts and b.status in ('pending', 'confirmed')
     where x.ts > now()
     group by ts
    having s.capacity_per_slot - count(b.id) > 0
     order by ts;
end;
$$;

-- ---------- bookings ----------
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
  return v_booking;
end;
$$;

create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.bookings set status = 'cancelled'
   where id = p_booking_id and customer_id = auth.uid()
     and status in ('pending', 'confirmed') and starts_at > now();
  if not found then raise exception 'This booking cannot be cancelled online'; end if;
end;
$$;

-- award points when a booking is completed (and referral bonus on a referred customer's first groom)
create or replace function public.on_booking_completed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ls public.loyalty_settings;
  v_referrer uuid;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select * into ls from public.loyalty_settings where id = 1;
    insert into public.loyalty_ledger (customer_id, delta, reason, booking_id, note)
    values (new.customer_id,
            (coalesce(new.final_total_cents, new.estimated_total_cents) / 100) * ls.points_per_dollar,
            'booking', new.id, 'Points for groom')
    on conflict do nothing;

    select referred_by into v_referrer from public.profiles where id = new.customer_id;
    if v_referrer is not null and not exists (
         select 1 from public.bookings where customer_id = new.customer_id and status = 'completed' and id <> new.id)
       and not exists (
         select 1 from public.loyalty_ledger where customer_id = v_referrer and reason = 'referral' and note = new.customer_id::text) then
      insert into public.loyalty_ledger (customer_id, delta, reason, note)
      values (v_referrer, ls.referral_points, 'referral', new.customer_id::text);
    end if;
  end if;
  return new;
end;
$$;

create trigger bookings_award_points
  after update of status on public.bookings
  for each row execute function public.on_booking_completed();

-- ---------- shop ----------
create or replace function public.place_order(
  p_items jsonb,                       -- [{"product_id": "...", "quantity": 2}]
  p_fulfilment public.fulfilment_method default 'collect',
  p_delivery_address text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_order uuid;
  v_item jsonb;
  v_product public.products;
  v_qty int;
  v_subtotal int := 0;
begin
  if auth.uid() is null then raise exception 'Please sign in to check out'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Your cart is empty'; end if;
  if p_fulfilment = 'delivery' and coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'Please enter a delivery address';
  end if;

  insert into public.orders (customer_id, fulfilment, delivery_address, subtotal_cents, total_cents)
  values (auth.uid(), p_fulfilment, p_delivery_address, 0, 0)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::int;
    if v_qty is null or v_qty < 1 then raise exception 'Invalid quantity'; end if;
    select * into v_product from public.products
     where id = (v_item ->> 'product_id')::uuid and active
     for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;
    if v_product.stock < v_qty then raise exception '% has only % left', v_product.name, v_product.stock; end if;
    update public.products set stock = stock - v_qty where id = v_product.id;
    insert into public.order_items (order_id, product_id, quantity, unit_price_cents)
    values (v_order, v_product.id, v_qty, v_product.price_cents);
    v_subtotal := v_subtotal + v_qty * v_product.price_cents;
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal where id = v_order;
  return v_order;
end;
$$;

create or replace function public.on_order_paid()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ls public.loyalty_settings;
begin
  if new.status in ('paid', 'fulfilled') and old.status not in ('paid', 'fulfilled') then
    select * into ls from public.loyalty_settings where id = 1;
    insert into public.loyalty_ledger (customer_id, delta, reason, order_id, note)
    values (new.customer_id, (new.total_cents / 100) * ls.points_per_dollar, 'order', new.id, 'Points for shop order')
    on conflict do nothing;
  end if;
  if new.status = 'cancelled' and old.status = 'pending' then
    update public.products p set stock = p.stock + oi.quantity
      from public.order_items oi where oi.order_id = new.id and oi.product_id = p.id;
  end if;
  return new;
end;
$$;

create trigger orders_award_points
  after update of status on public.orders
  for each row execute function public.on_order_paid();

-- ---------- loyalty ----------
create or replace function public.redeem_reward(p_reward_id uuid)
returns public.reward_redemptions
language plpgsql security definer set search_path = ''
as $$
declare
  v_reward public.rewards;
  v_balance int;
  v_redemption public.reward_redemptions;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  select * into v_reward from public.rewards where id = p_reward_id and active;
  if not found then raise exception 'Reward not available'; end if;
  select coalesce(sum(delta), 0) into v_balance from public.loyalty_ledger where customer_id = auth.uid();
  if v_balance < v_reward.cost_points then raise exception 'Not enough points yet'; end if;

  insert into public.reward_redemptions (customer_id, reward_id) values (auth.uid(), v_reward.id)
  returning * into v_redemption;
  insert into public.loyalty_ledger (customer_id, delta, reason, redemption_id, note)
  values (auth.uid(), -v_reward.cost_points, 'redeem', v_redemption.id, v_reward.name);
  return v_redemption;
end;
$$;

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.pets enable row level security;
alter table public.services enable row level security;
alter table public.service_prices enable row level security;
alter table public.salon_settings enable row level security;
alter table public.closures enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_addons enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.rewards enable row level security;
alter table public.reward_redemptions enable row level security;
alter table public.loyalty_ledger enable row level security;
alter table public.loyalty_settings enable row level security;

-- profiles: read own, admins read and update all (customers update via update_my_profile)
create policy "profiles read own" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles admin update" on public.profiles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- pets: owners manage their own
create policy "pets read" on public.pets for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));
create policy "pets insert own" on public.pets for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "pets update own" on public.pets for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "pets delete own" on public.pets for delete to authenticated
  using (owner_id = (select auth.uid()));

-- public catalogue
create policy "services public read" on public.services for select to anon, authenticated using (active or (select public.is_admin()));
create policy "services admin write" on public.services for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "prices public read" on public.service_prices for select to anon, authenticated using (true);
create policy "prices admin write" on public.service_prices for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "settings public read" on public.salon_settings for select to anon, authenticated using (true);
create policy "settings admin write" on public.salon_settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "closures public read" on public.closures for select to anon, authenticated using (true);
create policy "closures admin write" on public.closures for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "products public read" on public.products for select to anon, authenticated using (active or (select public.is_admin()));
create policy "products admin write" on public.products for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "rewards public read" on public.rewards for select to anon, authenticated using (active or (select public.is_admin()));
create policy "rewards admin write" on public.rewards for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "loyalty settings public read" on public.loyalty_settings for select to anon, authenticated using (true);
create policy "loyalty settings admin write" on public.loyalty_settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- bookings and orders: read own; created through functions; admins update
create policy "bookings read own" on public.bookings for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy "bookings admin update" on public.bookings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "booking addons read" on public.booking_addons for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id
                  and (b.customer_id = (select auth.uid()) or (select public.is_admin()))));
create policy "orders read own" on public.orders for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy "orders admin update" on public.orders for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "order items read" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                  and (o.customer_id = (select auth.uid()) or (select public.is_admin()))));

-- loyalty: read own; admins can read all and mark redemptions used / add adjustments
create policy "ledger read own" on public.loyalty_ledger for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy "ledger admin insert" on public.loyalty_ledger for insert to authenticated
  with check ((select public.is_admin()));
create policy "redemptions read own" on public.reward_redemptions for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy "redemptions admin update" on public.reward_redemptions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- function permissions ----------
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.on_booking_completed() from public, anon, authenticated;
revoke execute on function public.on_order_paid() from public, anon, authenticated;
revoke execute on function public.update_my_profile(text, text) from public, anon;
revoke execute on function public.create_booking(uuid, uuid, timestamptz, uuid[], uuid, text) from public, anon;
revoke execute on function public.cancel_booking(uuid) from public, anon;
revoke execute on function public.place_order(jsonb, public.fulfilment_method, text) from public, anon;
revoke execute on function public.redeem_reward(uuid) from public, anon;
grant execute on function public.available_slots(date) to anon, authenticated;
grant execute on function public.price_for(uuid, public.pet_size) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.create_booking(uuid, uuid, timestamptz, uuid[], uuid, text) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.place_order(jsonb, public.fulfilment_method, text) to authenticated;
grant execute on function public.redeem_reward(uuid) to authenticated;
