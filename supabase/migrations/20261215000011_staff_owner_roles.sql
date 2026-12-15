-- Two levels of admin:
--   staff: bookings, customers, in-store points, shop orders, reward codes. Their point entries wait for approval.
--   owner: everything staff can do, plus approving daily transactions, opening times, catalogue and team.
-- The old 'admin' role is treated as owner.

alter type public.user_role add value if not exists 'staff';
alter type public.user_role add value if not exists 'owner';
