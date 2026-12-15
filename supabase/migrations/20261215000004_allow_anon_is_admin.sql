-- Public catalogue policies call is_admin(); signed-out visitors need to run it (it simply returns false for them).
grant execute on function public.is_admin() to anon;
