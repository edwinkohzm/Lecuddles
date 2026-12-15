-- Point of sale for the salon counter: cash and PayNow.

create type public.payment_method as enum ('cash', 'paynow');

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  receipt_no bigint generated always as identity (start with 1001) unique,
  created_at timestamptz not null default now(),
  staff_id uuid references public.profiles (id) on delete set null,
  customer_id uuid references public.profiles (id) on delete set null,
  pet_id uuid references public.pets (id) on delete set null,
  walk_in_name text,
  booking_id uuid references public.bookings (id) on delete set null,
  subtotal_cents int not null,
  discount_cents int not null default 0 check (discount_cents >= 0),
  discount_note text,
  total_cents int not null check (total_cents >= 0),
  payment_method public.payment_method not null,
  cash_received_cents int,
  change_cents int,
  paynow_ref text,
  redemption_id uuid references public.reward_redemptions (id) on delete set null,
  status text not null default 'completed' check (status in ('completed', 'voided')),
  voided_by uuid references public.profiles (id) on delete set null,
  voided_at timestamptz,
  void_reason text
);
create index sales_created_idx on public.sales (created_at);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  kind text not null check (kind in ('service', 'product', 'custom')),
  service_id uuid references public.services (id),
  product_id uuid references public.products (id),
  name text not null,
  size public.pet_size,
  quantity int not null check (quantity > 0),
  unit_price_cents int not null check (unit_price_cents >= 0),
  line_total_cents int not null
);
create index sale_items_sale_idx on public.sale_items (sale_id);

create table public.day_closes (
  day date primary key,
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz not null default now(),
  sales_count int not null,
  expected_cash_cents int not null,
  counted_cash_cents int not null,
  paynow_cents int not null,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz
);

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.day_closes enable row level security;
create policy "sales staff read" on public.sales for select to authenticated using ((select public.is_admin()));
create policy "sale items staff read" on public.sale_items for select to authenticated using ((select public.is_admin()));
create policy "day closes staff read" on public.day_closes for select to authenticated using ((select public.is_admin()));
-- customers can see their own receipts
create policy "sales customer read own" on public.sales for select to authenticated using (customer_id = (select auth.uid()));
create policy "sale items customer read own" on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and s.customer_id = (select auth.uid())));

-- ---------- ring up a sale ----------
-- p_items: [{"kind":"service","service_id":"...","size":"small","quantity":1}
--           {"kind":"product","product_id":"...","quantity":2}
--           {"kind":"custom","name":"Bow","price_cents":300,"quantity":1}]
create or replace function public.pos_create_sale(
  p_items jsonb,
  p_payment_method public.payment_method,
  p_customer_id uuid default null,
  p_pet_id uuid default null,
  p_walk_in_name text default null,
  p_discount_cents int default 0,
  p_discount_note text default null,
  p_cash_received_cents int default null,
  p_paynow_ref text default null,
  p_reward_code text default null,
  p_booking_id uuid default null
)
returns public.sales
language plpgsql security definer set search_path = ''
as $$
declare
  v_sale public.sales;
  v_item jsonb;
  v_qty int;
  v_price int;
  v_name text;
  v_size public.pet_size;
  v_service public.services;
  v_product public.products;
  v_subtotal int := 0;
  v_total int;
  v_redemption public.reward_redemptions;
  v_points int;
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one item'; end if;
  if p_customer_id is not null and not exists (select 1 from public.profiles where id = p_customer_id) then
    raise exception 'Customer not found';
  end if;

  insert into public.sales (staff_id, customer_id, pet_id, walk_in_name, booking_id, subtotal_cents, total_cents, payment_method)
  values (auth.uid(), p_customer_id, p_pet_id, nullif(trim(p_walk_in_name), ''), p_booking_id, 0, 0, p_payment_method)
  returning * into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::int, 1);
    if v_qty < 1 then raise exception 'Invalid quantity'; end if;
    v_size := null;

    if v_item ->> 'kind' = 'service' then
      select * into v_service from public.services where id = (v_item ->> 'service_id')::uuid;
      if not found then raise exception 'Unknown service'; end if;
      v_size := nullif(v_item ->> 'size', '')::public.pet_size;
      -- "from" prices can be raised at the counter; otherwise the list price applies
      v_price := coalesce((v_item ->> 'price_cents')::int, public.price_for(v_service.id, v_size));
      if v_price is null then raise exception '% has no price for this size', v_service.name; end if;
      if not v_service.is_from_price and v_price <> public.price_for(v_service.id, v_size) then
        raise exception '% has a fixed price', v_service.name;
      end if;
      if v_service.is_from_price and v_price < public.price_for(v_service.id, v_size) then
        raise exception '% can''t be below its starting price', v_service.name;
      end if;
      v_name := v_service.name || coalesce(' (' || v_size::text || ')', '');
      insert into public.sale_items (sale_id, kind, service_id, name, size, quantity, unit_price_cents, line_total_cents)
      values (v_sale.id, 'service', v_service.id, v_name, v_size, v_qty, v_price, v_price * v_qty);

    elsif v_item ->> 'kind' = 'product' then
      select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid for update;
      if not found then raise exception 'Unknown product'; end if;
      if v_product.stock < v_qty then raise exception '% has only % in stock', v_product.name, v_product.stock; end if;
      update public.products set stock = stock - v_qty where id = v_product.id;
      v_price := v_product.price_cents;
      insert into public.sale_items (sale_id, kind, product_id, name, quantity, unit_price_cents, line_total_cents)
      values (v_sale.id, 'product', v_product.id, v_product.name, v_qty, v_price, v_price * v_qty);

    elsif v_item ->> 'kind' = 'custom' then
      v_name := nullif(trim(v_item ->> 'name'), '');
      v_price := (v_item ->> 'price_cents')::int;
      if v_name is null or v_price is null or v_price < 0 then raise exception 'Custom items need a name and price'; end if;
      insert into public.sale_items (sale_id, kind, name, quantity, unit_price_cents, line_total_cents)
      values (v_sale.id, 'custom', v_name, v_qty, v_price, v_price * v_qty);
    else
      raise exception 'Unknown item type';
    end if;

    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  if coalesce(p_discount_cents, 0) > v_subtotal then raise exception 'Discount is more than the total'; end if;
  v_total := v_subtotal - coalesce(p_discount_cents, 0);

  -- reward code (marks it used)
  if nullif(trim(p_reward_code), '') is not null then
    update public.reward_redemptions set used_at = now()
     where code = upper(trim(p_reward_code)) and used_at is null
    returning * into v_redemption;
    if v_redemption.id is null then raise exception 'Reward code not found or already used'; end if;
    if p_customer_id is not null and v_redemption.customer_id <> p_customer_id then
      raise exception 'That reward code belongs to another customer';
    end if;
  end if;

  if p_payment_method = 'cash' then
    if p_cash_received_cents is null or p_cash_received_cents < v_total then raise exception 'Cash received is less than the total'; end if;
  end if;

  update public.sales
     set subtotal_cents = v_subtotal,
         discount_cents = coalesce(p_discount_cents, 0),
         discount_note = nullif(trim(p_discount_note), ''),
         total_cents = v_total,
         cash_received_cents = case when p_payment_method = 'cash' then p_cash_received_cents end,
         change_cents = case when p_payment_method = 'cash' then p_cash_received_cents - v_total end,
         paynow_ref = case when p_payment_method = 'paynow' then nullif(trim(p_paynow_ref), '') end,
         redemption_id = v_redemption.id
   where id = v_sale.id
  returning * into v_sale;

  -- groom from a booking: complete it (that awards the points); otherwise award points on the sale
  if p_booking_id is not null then
    update public.bookings set status = 'completed', final_total_cents = v_total
     where id = p_booking_id and status in ('pending', 'confirmed');
  elsif p_customer_id is not null and v_total >= 100 then
    select (v_total / 100) * points_per_dollar into v_points from public.loyalty_settings where id = 1;
    insert into public.loyalty_ledger (customer_id, delta, reason, note, amount_cents)
    values (p_customer_id, v_points, 'in_store', 'Receipt #' || v_sale.receipt_no, v_total);
  end if;

  return v_sale;
end;
$$;

-- ---------- void (owner only) ----------
create or replace function public.pos_void_sale(p_sale_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_sale public.sales;
begin
  if not public.is_owner() then raise exception 'Only the owner can void a sale'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason'; end if;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found or v_sale.status = 'voided' then raise exception 'Sale not found or already voided'; end if;
  if exists (select 1 from public.day_closes c, public.salon_settings s
              where s.id = 1 and c.day = (v_sale.created_at at time zone s.timezone)::date and c.status = 'approved') then
    raise exception 'That day is already closed and approved';
  end if;

  update public.sales set status = 'voided', voided_by = auth.uid(), voided_at = now(), void_reason = trim(p_reason) where id = p_sale_id;
  -- put products back on the shelf
  update public.products p set stock = p.stock + si.quantity
    from public.sale_items si where si.sale_id = p_sale_id and si.product_id = p.id;
  -- free the reward code again
  if v_sale.redemption_id is not null then
    update public.reward_redemptions set used_at = null where id = v_sale.redemption_id;
  end if;
  -- take back the points
  update public.loyalty_ledger set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
   where reason = 'in_store' and note = 'Receipt #' || v_sale.receipt_no and status = 'pending';
  if exists (select 1 from public.loyalty_ledger where reason = 'in_store' and note = 'Receipt #' || v_sale.receipt_no and status = 'approved') then
    insert into public.loyalty_ledger (customer_id, delta, reason, note, amount_cents)
    select customer_id, -delta, 'adjustment', 'Voided receipt #' || v_sale.receipt_no, -amount_cents
      from public.loyalty_ledger where reason = 'in_store' and note = 'Receipt #' || v_sale.receipt_no and status = 'approved';
  end if;
end;
$$;

-- ---------- day totals and closing ----------
create or replace function public.pos_day_totals(p_day date)
returns table (sales_count int, cash_cents int, paynow_cents int, total_cents int, voided_count int)
language sql stable security definer set search_path = ''
as $$
  select count(*) filter (where s.status = 'completed')::int,
         coalesce(sum(s.total_cents) filter (where s.status = 'completed' and s.payment_method = 'cash'), 0)::int,
         coalesce(sum(s.total_cents) filter (where s.status = 'completed' and s.payment_method = 'paynow'), 0)::int,
         coalesce(sum(s.total_cents) filter (where s.status = 'completed'), 0)::int,
         count(*) filter (where s.status = 'voided')::int
    from public.sales s, public.salon_settings ss
   where ss.id = 1 and (s.created_at at time zone ss.timezone)::date = p_day and public.is_admin();
$$;

create or replace function public.pos_close_day(p_day date, p_counted_cash_cents int, p_notes text default null)
returns public.day_closes language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_close public.day_closes;
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_counted_cash_cents is null or p_counted_cash_cents < 0 then raise exception 'Enter the cash counted'; end if;
  if exists (select 1 from public.day_closes where day = p_day and status = 'approved') then
    raise exception 'This day is already approved by the owner';
  end if;
  select * into t from public.pos_day_totals(p_day);
  insert into public.day_closes (day, closed_by, closed_at, sales_count, expected_cash_cents, counted_cash_cents, paynow_cents, notes, status)
  values (p_day, auth.uid(), now(), t.sales_count, t.cash_cents, p_counted_cash_cents, t.paynow_cents, nullif(trim(p_notes), ''), 'pending')
  on conflict (day) do update set
    closed_by = excluded.closed_by, closed_at = excluded.closed_at, sales_count = excluded.sales_count,
    expected_cash_cents = excluded.expected_cash_cents, counted_cash_cents = excluded.counted_cash_cents,
    paynow_cents = excluded.paynow_cents, notes = excluded.notes
  returning * into v_close;
  return v_close;
end;
$$;

create or replace function public.owner_approve_close(p_day date)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  update public.day_closes set status = 'approved', approved_by = auth.uid(), approved_at = now()
   where day = p_day and status = 'pending';
  if not found then raise exception 'No closing to approve for that day'; end if;
end;
$$;

revoke execute on function public.pos_create_sale(jsonb, public.payment_method, uuid, uuid, text, int, text, int, text, text, uuid) from public, anon;
revoke execute on function public.pos_void_sale(uuid, text) from public, anon;
revoke execute on function public.pos_day_totals(date) from public, anon;
revoke execute on function public.pos_close_day(date, int, text) from public, anon;
revoke execute on function public.owner_approve_close(date) from public, anon;
grant execute on function public.pos_create_sale(jsonb, public.payment_method, uuid, uuid, text, int, text, int, text, text, uuid) to authenticated;
grant execute on function public.pos_void_sale(uuid, text) to authenticated;
grant execute on function public.pos_day_totals(date) to authenticated;
grant execute on function public.pos_close_day(date, int, text) to authenticated;
grant execute on function public.owner_approve_close(date) to authenticated;
