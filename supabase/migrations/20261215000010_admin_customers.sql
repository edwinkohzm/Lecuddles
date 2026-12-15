-- Staff tools: search customers and add Cuddle Points for in-store spending.

alter type public.ledger_reason add value if not exists 'in_store';

-- Search by name, phone, email or pet name (admins only)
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
           coalesce((select sum(l.delta) from public.loyalty_ledger l where l.customer_id = pr.id), 0)::int,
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

-- Record an in-store purchase: points = whole dollars spent x points_per_dollar
create or replace function public.admin_add_store_points(p_customer_id uuid, p_amount_cents int, p_note text default null)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_points int;
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Enter the amount spent'; end if;
  if not exists (select 1 from public.profiles where id = p_customer_id) then raise exception 'Customer not found'; end if;
  select (p_amount_cents / 100) * points_per_dollar into v_points from public.loyalty_settings where id = 1;
  if v_points <= 0 then raise exception 'Amount is too small to earn points'; end if;
  insert into public.loyalty_ledger (customer_id, delta, reason, note)
  values (p_customer_id, v_points, 'in_store',
          concat_ws(' · ', 'In-store purchase $' || trim(to_char(p_amount_cents / 100.0, 'FM999990.00')), nullif(trim(p_note), '')));
  return v_points;
end;
$$;

-- Manual correction (plus or minus points), with a reason
create or replace function public.admin_adjust_points(p_customer_id uuid, p_points int, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if p_points is null or p_points = 0 then raise exception 'Enter a number of points'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Please give a reason'; end if;
  insert into public.loyalty_ledger (customer_id, delta, reason, note)
  values (p_customer_id, p_points, 'adjustment', trim(p_note));
end;
$$;

revoke execute on function public.admin_search_customers(text) from public, anon;
revoke execute on function public.admin_add_store_points(uuid, int, text) from public, anon;
revoke execute on function public.admin_adjust_points(uuid, int, text) from public, anon;
grant execute on function public.admin_search_customers(text) to authenticated;
grant execute on function public.admin_add_store_points(uuid, int, text) to authenticated;
grant execute on function public.admin_adjust_points(uuid, int, text) to authenticated;
