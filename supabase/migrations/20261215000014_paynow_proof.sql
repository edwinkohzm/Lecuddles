-- Photo of the customer's PayNow transfer, kept privately for staff and the owner.

alter table public.sales add column paynow_proof_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "payment proofs staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (select public.is_admin()));
create policy "payment proofs staff read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (select public.is_admin()));

create or replace function public.pos_attach_proof(p_sale_id uuid, p_path text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  update public.sales set paynow_proof_path = p_path
   where id = p_sale_id and payment_method = 'paynow' and status = 'completed';
  if not found then raise exception 'PayNow sale not found'; end if;
end;
$$;
revoke execute on function public.pos_attach_proof(uuid, text) from public, anon;
grant execute on function public.pos_attach_proof(uuid, text) to authenticated;
