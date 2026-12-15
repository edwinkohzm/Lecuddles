-- Open 11am to 8pm, closed Wednesdays (0 = Sunday ... 3 = Wednesday)
update public.salon_settings
   set closed_weekdays = '{3}',
       slot_times = array['11:00','12:30','14:00','15:30','17:00']::time[]
 where id = 1;
