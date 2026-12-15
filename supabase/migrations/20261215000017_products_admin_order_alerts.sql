-- Product photos, Telegram alerts for new shop orders and low stock.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "product images owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_owner()));
create policy "product images owner update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_owner()));
create policy "product images owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_owner()));

alter table public.notification_settings
  add column notify_orders boolean not null default true,
  add column low_stock_at int not null default 3;

-- shared sender
create or replace function public.telegram_send(p_text text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_chat text;
  v_token text;
begin
  select telegram_chat_id into v_chat from public.notification_settings where id = 1;
  if v_chat is null then return; end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'telegram_bot_token' limit 1;
  if v_token is null then return; end if;
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
    body := jsonb_build_object('chat_id', v_chat, 'text', p_text, 'disable_web_page_preview', true),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  raise warning 'telegram_send failed: %', sqlerrm;
end;
$$;
revoke execute on function public.telegram_send(text) from public, anon, authenticated;

-- new shop order: runs at commit so the order's items are already saved
create or replace function public.on_order_created()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  ns public.notification_settings;
  r record;
begin
  select * into ns from public.notification_settings where id = 1;
  if not ns.notify_orders then return null; end if;
  select o.total_cents, o.delivery_cents, o.fulfilment::text as fulfilment, o.delivery_address,
         pr.full_name, pr.phone,
         (select string_agg(oi.quantity || ' x ' || p.name || ' ($' || trim(to_char(oi.unit_price_cents * oi.quantity / 100.0, 'FM999990.00')) || ')', E'\n' order by p.name)
            from public.order_items oi join public.products p on p.id = oi.product_id where oi.order_id = o.id) as items
    into r
    from public.orders o left join public.profiles pr on pr.id = o.customer_id
   where o.id = new.id;
  perform public.telegram_send(concat_ws(E'\n',
    'NEW SHOP ORDER ' || upper(substr(new.id::text, 1, 8)),
    '',
    coalesce(r.items, '(no items)'),
    'Total: $' || trim(to_char(r.total_cents / 100.0, 'FM999990.00')),
    case when r.fulfilment = 'delivery' then 'Deliver to: ' || coalesce(r.delivery_address, '?') else 'Collect at next groom' end,
    'Customer: ' || concat_ws(' ', r.full_name, r.phone),
    'Payment: not yet received',
    '',
    ns.site_url || '/admin'
  ));
  return null;
exception when others then
  raise warning 'order alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke execute on function public.on_order_created() from public, anon, authenticated;

create constraint trigger orders_notify_new
  after insert on public.orders
  deferrable initially deferred
  for each row execute function public.on_order_created();

-- low stock: alert once when stock crosses down to the threshold, and when it sells out
create or replace function public.on_stock_low()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_at int;
begin
  if not new.active then return null; end if;
  select low_stock_at into v_at from public.notification_settings where id = 1;
  if new.stock <= 0 and old.stock > 0 then
    perform public.telegram_send('SOLD OUT: ' || new.name || E'\nCustomers can''t order it online until you add stock in Admin, Products and prices.');
  elsif new.stock <= v_at and old.stock > v_at then
    perform public.telegram_send('LOW STOCK: ' || new.name || ' has ' || new.stock || ' left.');
  end if;
  return null;
end;
$$;
revoke execute on function public.on_stock_low() from public, anon, authenticated;

create trigger products_notify_low_stock
  after update of stock on public.products
  for each row execute function public.on_stock_low();
