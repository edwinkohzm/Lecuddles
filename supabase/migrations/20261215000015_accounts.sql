-- Accounts: expenses, payment method on shop orders, and one transaction list for the owner.

alter table public.orders add column payment_method public.payment_method;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default (now() at time zone 'Asia/Singapore')::date,
  category text not null check (category in (
    'Grooming supplies', 'Stock for resale', 'Rent', 'Utilities', 'Salaries and CPF',
    'Equipment', 'Marketing', 'Transport', 'Repairs', 'Software and fees', 'Other')),
  supplier text,
  description text,
  amount_cents int not null check (amount_cents > 0),
  paid_by text not null check (paid_by in ('cash', 'paynow', 'bank_transfer', 'card', 'giro')),
  receipt_path text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index expenses_spent_on_idx on public.expenses (spent_on);
alter table public.expenses enable row level security;
create policy "expenses owner all" on public.expenses for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-receipts', 'expense-receipts', false, 8388608, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
create policy "expense receipts owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'expense-receipts' and (select public.is_owner()));
create policy "expense receipts owner read" on storage.objects for select to authenticated
  using (bucket_id = 'expense-receipts' and (select public.is_owner()));
create policy "expense receipts owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'expense-receipts' and (select public.is_owner()));

-- Every money movement between two Singapore dates (inclusive). Income positive, expenses negative.
create or replace function public.owner_transactions(p_from date, p_to date)
returns table (
  id uuid, source text, ref text, occurred_at timestamptz, day date, party text, description text,
  category text, method text, services_cents int, products_cents int, other_cents int,
  discount_cents int, amount_cents int, status text, counted boolean, proof_path text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can view the accounts'; end if;
  return query
  -- counter sales
  select s.id, 'sale'::text, 'R' || s.receipt_no::text, s.created_at,
         (s.created_at at time zone 'Asia/Singapore')::date,
         coalesce(p.full_name, s.walk_in_name, 'Walk-in'),
         (select string_agg(si.quantity || ' x ' || si.name, ', ' order by si.name) from public.sale_items si where si.sale_id = s.id),
         'Sales'::text, s.payment_method::text,
         coalesce((select sum(si.line_total_cents) from public.sale_items si where si.sale_id = s.id and si.kind = 'service'), 0)::int,
         coalesce((select sum(si.line_total_cents) from public.sale_items si where si.sale_id = s.id and si.kind = 'product'), 0)::int,
         coalesce((select sum(si.line_total_cents) from public.sale_items si where si.sale_id = s.id and si.kind = 'custom'), 0)::int,
         s.discount_cents, s.total_cents, s.status, (s.status = 'completed'), s.paynow_proof_path
  from public.sales s
  left join public.profiles p on p.id = s.customer_id
  where (s.created_at at time zone 'Asia/Singapore')::date between p_from and p_to
  union all
  -- online shop orders (counted once marked paid or fulfilled)
  select o.id, 'order'::text, 'W' || upper(substr(o.id::text, 1, 8)), o.created_at,
         (o.created_at at time zone 'Asia/Singapore')::date,
         coalesce(p.full_name, 'Online customer'),
         (select string_agg(oi.quantity || ' x ' || pr.name, ', ' order by pr.name)
            from public.order_items oi join public.products pr on pr.id = oi.product_id where oi.order_id = o.id)
           || case when o.delivery_cents > 0 then ', delivery' else '' end,
         'Online shop'::text, coalesce(o.payment_method::text, 'unrecorded'),
         0, o.subtotal_cents, o.delivery_cents, 0, o.total_cents, o.status::text,
         (o.status in ('paid', 'fulfilled')), null::text
  from public.orders o
  left join public.profiles p on p.id = o.customer_id
  where (o.created_at at time zone 'Asia/Singapore')::date between p_from and p_to
    and o.status <> 'pending'
  union all
  -- expenses
  select e.id, 'expense'::text, 'E' || upper(substr(e.id::text, 1, 6)),
         (e.spent_on::timestamp + time '12:00') at time zone 'Asia/Singapore', e.spent_on,
         coalesce(e.supplier, ''), coalesce(e.description, ''), e.category, e.paid_by,
         0, 0, 0, 0, -e.amount_cents, 'paid'::text, true, e.receipt_path
  from public.expenses e
  where e.spent_on between p_from and p_to
  order by 4;
end;
$$;
revoke execute on function public.owner_transactions(date, date) from public, anon;
grant execute on function public.owner_transactions(date, date) to authenticated;
