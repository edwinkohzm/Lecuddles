-- Stop the same pet being booked twice into the same time slot.
create or replace function public.prevent_double_booking()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('pending', 'confirmed') and exists (
    select 1 from public.bookings
     where pet_id = new.pet_id and starts_at = new.starts_at
       and status in ('pending', 'confirmed') and id <> new.id
  ) then
    raise exception 'This pet is already booked at that time';
  end if;
  return new;
end;
$$;

revoke execute on function public.prevent_double_booking() from public, anon, authenticated;

create trigger bookings_no_double
  before insert on public.bookings
  for each row execute function public.prevent_double_booking();
