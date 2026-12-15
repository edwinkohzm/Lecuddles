-- ---------- role helpers ----------
create or replace function public.is_admin()   -- any staff access (staff or owner)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('staff', 'owner', 'admin')); $$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role in ('owner', 'admin')); $$;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = ''
as $$ select case role when 'admin' then 'owner' else role::text end from public.profiles where id = auth.uid(); $$;

revoke execute on function public.is_owner() from public;
revoke execute on function public.my_role() from public, anon;
grant execute on function public.is_owner() to anon, authenticated;
grant execute on function public.my_role() to authenticated;

update public.profiles set role = 'owner' where role = 'admin';

-- ---------- ledger approval ----------
alter table public.loyalty_ledger
  add column status text not null default 'approved' check (status in ('approved', 'pending', 'rejected')),
  add column amount_cents int,
  add column created_by uuid references public.profiles (id) on delete set null,
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add column reviewed_at timestamptz;
create index ledger_status_idx on public.loyalty_ledger (status, created_at);

-- Entries made by staff wait for the owner; owner entries and reward redemptions are approved straight away.
create or replace function public.ledger_set_status()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.created_by := auth.uid();
  if new.reason = 'redeem' then
    new.status := 'approved';
  elsif public.is_owner() then
    new.status := 'approved';
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.status := 'pending';
  end if;
  return new;
end;
$$;
revoke execute on function public.ledger_set_status() from public, anon, authenticated;
create trigger ledger_before_insert before insert on public.loyalty_ledger
  for each row execute function public.ledger_set_status();

-- balances count approved points only; pending shown separately
drop view if exists public.my_points;
create view public.my_points with (security_invoker = true) as
  select customer_id,
         coalesce(sum(delta) filter (where status = 'approved'), 0)::int as points,
         coalesce(sum(delta) filter (where status = 'pending'), 0)::int as pending_points
    from public.loyalty_ledger
   group by customer_id;

create or replace function public.redeem_reward(p_reward_id uuid)
returns public.reward_redemptions language plpgsql security definer set search_path = ''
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
  select coalesce(sum(delta), 0) into v_balance from public.loyalty_ledger
   where customer_id = auth.uid() and status = 'approved';
  if v_balance < v_reward.cost_points then raise exception 'Not enough points yet'; end if;
  insert into public.reward_redemptions (customer_id, reward_id) values (auth.uid(), v_reward.id)
  returning * into v_redemption;
  insert into public.loyalty_ledger (customer_id, delta, reason, redemption_id, note)
  values (auth.uid(), -v_reward.cost_points, 'redeem', v_redemption.id, v_reward.name);
  return v_redemption;
end;
$$;

create or replace function public.on_booking_completed()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  ls public.loyalty_settings;
  v_referrer uuid;
  v_amount int;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select * into ls from public.loyalty_settings where id = 1;
    v_amount := coalesce(new.final_total_cents, new.estimated_total_cents);
    insert into public.loyalty_ledger (customer_id, delta, reason, booking_id, note, amount_cents)
    values (new.customer_id, (v_amount / 100) * ls.points_per_dollar, 'booking', new.id, 'Points for groom', v_amount)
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

create or replace function public.on_order_paid()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  ls public.loyalty_settings;
begin
  if new.status in ('paid', 'fulfilled') and old.status not in ('paid', 'fulfilled') then
    select * into ls from public.loyalty_settings where id = 1;
    insert into public.loyalty_ledger (customer_id, delta, reason, order_id, note, amount_cents)
    values (new.customer_id, (new.total_cents / 100) * ls.points_per_dollar, 'order', new.id, 'Points for shop order', new.total_cents)
    on conflict do nothing;
  end if;
  if new.status = 'cancelled' and old.status = 'pending' then
    update public.products p set stock = p.stock + oi.quantity
      from public.order_items oi where oi.order_id = new.id and oi.product_id = p.id;
  end if;
  return new;
end;
$$;

create or replace function public.admin_search_customers(p_query text)
returns table (id uuid, full_name text, phone text, email text, points int, pets text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  q text := '%' || lower(trim(coalesce(p_query, ''))) || '%';
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  return query
    select pr.id, pr.full_name, pr.phone, u.email::text,
           coalesce((select sum(l.delta) from public.loyalty_ledger l where l.customer_id = pr.id and l.status = 'approved'), 0)::int,
           (select string_agg(pe.name, ', ' order by pe.created_at) from public.pets pe where pe.owner_id = pr.id),
           pr.created_at
      from public.profiles pr
      join auth.users u on u.id = pr.id
     where trim(coalesce(p_query, '')) = ''
        or lower(coalesce(pr.full_name, '')) like q
        or regexp_replace(coalesce(pr.phone, ''), '\D', '', 'g') like '%' || regexp_replace(p_query, '\D', '', 'g') || '%' and regexp_replace(p_query, '\D', '', 'g') <> ''
        or lower(u.email) like q
        or exists (select 1 from public.pets pe where pe.owner_id = pr.id and lower(pe.name) like q)
     order by pr.full_name nulls last
     limit 50;
end;
$$;

create or replace function public.admin_add_store_points(p_customer_id uuid, p_amount_cents int, p_note text default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_points int;
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Enter the amount spent'; end if;
  if not exists (select 1 from public.profiles where id = p_customer_id) then raise exception 'Customer not found'; end if;
  select (p_amount_cents / 100) * points_per_dollar into v_points from public.loyalty_settings where id = 1;
  if v_points <= 0 then raise exception 'Amount is too small to earn points'; end if;
  insert into public.loyalty_ledger (customer_id, delta, reason, note, amount_cents)
  values (p_customer_id, v_points, 'in_store',
          concat_ws(' · ', 'In-store purchase $' || trim(to_char(p_amount_cents / 100.0, 'FM999990.00')), nullif(trim(p_note), '')),
          p_amount_cents);
  return v_points;
end;
$$;

-- ---------- owner tools ----------
create or replace function public.owner_review(p_ids uuid[], p_approve boolean)
returns int language plpgsql security definer set search_path = ''
as $$
declare v_count int;
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  update public.loyalty_ledger
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = any (p_ids) and status = 'pending';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Everything recorded on one day, for the owner's daily check
create or replace function public.owner_day_transactions(p_day date)
returns table (
  id uuid, created_at timestamptz, status text, reason text, delta int, amount_cents int, note text,
  customer_name text, customer_phone text, staff_name text, reviewed_by_name text
)
language plpgsql stable security definer set search_path = ''
as $$
declare tz text;
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  select ss.timezone into tz from public.salon_settings ss where ss.id = 1;
  return query
    select l.id, l.created_at, l.status, l.reason::text, l.delta, l.amount_cents,
           case when l.reason = 'referral' then 'Friend''s first groom' else l.note end,
           c.full_name, c.phone, s.full_name, r.full_name
      from public.loyalty_ledger l
      left join public.profiles c on c.id = l.customer_id
      left join public.profiles s on s.id = l.created_by
      left join public.profiles r on r.id = l.reviewed_by
     where (l.created_at at time zone tz)::date = p_day
       and l.reason <> 'redeem'
     order by l.created_at;
end;
$$;

create or replace function public.owner_pending_days()
returns table (day date, pending int)
language sql stable security definer set search_path = ''
as $$
  select (l.created_at at time zone s.timezone)::date, count(*)::int
    from public.loyalty_ledger l, public.salon_settings s
   where s.id = 1 and l.status = 'pending' and public.is_owner()
   group by 1 order by 1 desc;
$$;

create or replace function public.owner_team()
returns table (id uuid, full_name text, email text, role text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  return query
    select p.id, p.full_name, u.email::text, case p.role when 'admin' then 'owner' else p.role::text end
      from public.profiles p join auth.users u on u.id = p.id
     where p.role in ('staff', 'owner', 'admin')
     order by p.role desc, p.full_name;
end;
$$;

create or replace function public.owner_set_role(p_email text, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.is_owner() then raise exception 'Owner only'; end if;
  if p_role not in ('customer', 'staff', 'owner') then raise exception 'Unknown role'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No account with that email. Ask them to sign up on the website first.'; end if;
  if v_id = auth.uid() then raise exception 'You can''t change your own access.'; end if;
  update public.profiles set role = p_role::public.user_role where id = v_id;
end;
$$;

revoke execute on function public.owner_review(uuid[], boolean) from public, anon;
revoke execute on function public.owner_day_transactions(date) from public, anon;
revoke execute on function public.owner_pending_days() from public, anon;
revoke execute on function public.owner_team() from public, anon;
revoke execute on function public.owner_set_role(text, text) from public, anon;
grant execute on function public.owner_review(uuid[], boolean) to authenticated;
grant execute on function public.owner_day_transactions(date) to authenticated;
grant execute on function public.owner_pending_days() to authenticated;
grant execute on function public.owner_team() to authenticated;
grant execute on function public.owner_set_role(text, text) to authenticated;

-- ---------- owner-only settings and catalogue ----------
drop policy "services admin write" on public.services;
create policy "services owner write" on public.services for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "prices admin write" on public.service_prices;
create policy "prices owner write" on public.service_prices for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "settings admin write" on public.salon_settings;
create policy "settings owner write" on public.salon_settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "closures admin write" on public.closures;
create policy "closures owner write" on public.closures for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "products admin write" on public.products;
create policy "products owner write" on public.products for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "rewards admin write" on public.rewards;
create policy "rewards owner write" on public.rewards for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "loyalty settings admin write" on public.loyalty_settings;
create policy "loyalty settings owner write" on public.loyalty_settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "notification settings admin read" on public.notification_settings;
drop policy "notification settings admin update" on public.notification_settings;
create policy "notification settings owner read" on public.notification_settings for select to authenticated using ((select public.is_owner()));
create policy "notification settings owner update" on public.notification_settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy "profiles admin update" on public.profiles;
create policy "profiles owner update" on public.profiles for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
