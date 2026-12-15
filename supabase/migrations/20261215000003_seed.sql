-- Le Cuddles: starting data (prices from the salon's current price list)

insert into public.salon_settings (id) values (1) on conflict do nothing;
insert into public.loyalty_settings (id) values (1) on conflict do nothing;

-- helper to add a service with prices: sizes small/medium/large (null price = not offered), or a flat price
create or replace function pg_temp.add_service(
  p_slug text, p_name text, p_kind public.service_kind, p_category text, p_species public.pet_species,
  p_from boolean, p_weekend boolean, p_sort int, p_desc text,
  p_small int, p_medium int, p_large int, p_flat int default null)
returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.services (slug, name, kind, category, species, is_from_price, weekend_surcharge, sort_order, description)
  values (p_slug, p_name, p_kind, p_category, p_species, p_from, p_weekend, p_sort, p_desc)
  returning id into v_id;
  if p_flat is not null then
    insert into public.service_prices (service_id, size, price_cents) values (v_id, null, p_flat * 100);
  else
    if p_small is not null then insert into public.service_prices (service_id, size, price_cents) values (v_id, 'small', p_small * 100); end if;
    if p_medium is not null then insert into public.service_prices (service_id, size, price_cents) values (v_id, 'medium', p_medium * 100); end if;
    if p_large is not null then insert into public.service_prices (service_id, size, price_cents) values (v_id, 'large', p_large * 100); end if;
  end if;
end $$;

-- dog grooming
select pg_temp.add_service('dog-bath', 'Bathing', 'main', 'Grooming', 'dog', true, false, 10,
  'Shampoo, conditioning and blow dry.', 20, 30, 50);
select pg_temp.add_service('dog-basic-groom', 'Basic grooming', 'main', 'Grooming', 'dog', true, false, 20,
  'Bath plus tidy up of face, paws and hygiene areas.', 35, 45, 65);
select pg_temp.add_service('dog-full-groom', 'Full grooming', 'main', 'Grooming', 'dog', true, true, 30,
  'Bath and full haircut styled the way you like.', 55, 65, 100);
-- dog spa
select pg_temp.add_service('dog-milk-spa', 'Milk spa', 'main', 'Spa', 'dog', false, false, 40,
  'Moisturising milk soak for soft, shiny coats.', 25, 35, 45);
select pg_temp.add_service('dog-dead-sea-mud', 'Dead Sea mud spa', 'main', 'Spa', 'dog', false, false, 50,
  'Mineral mud treatment for skin and coat.', 25, 35, 45);
select pg_temp.add_service('dog-jacuzzi-spa', 'Jacuzzi spa', 'main', 'Spa', 'dog', false, false, 60,
  'Relaxing jacuzzi soak. Small and medium breeds only.', 30, 30, null);
-- cat grooming
select pg_temp.add_service('cat-bath', 'Cat bathing', 'main', 'Cat grooming', 'cat', false, false, 70,
  'Gentle bath and dry for cats.', null, null, null, 45);
select pg_temp.add_service('cat-basic-groom', 'Cat basic grooming', 'main', 'Cat grooming', 'cat', false, false, 80,
  'Bath plus tidy up.', null, null, null, 65);
select pg_temp.add_service('cat-full-groom', 'Cat full grooming', 'main', 'Cat grooming', 'cat', false, true, 90,
  'Bath and full trim.', null, null, null, 85);

-- add-ons (flat prices)
select pg_temp.add_service('addon-nails', 'Nail cutting', 'addon', 'Add-on', null, false, false, 100, null, null, null, null, 10);
select pg_temp.add_service('addon-ear-clean', 'Ear cleaning', 'addon', 'Add-on', null, false, false, 110, null, null, null, null, 5);
select pg_temp.add_service('addon-face-trim', 'Face trim', 'addon', 'Add-on', 'dog', false, false, 120, null, null, null, null, 10);
select pg_temp.add_service('addon-paws-round', 'Paws round trim', 'addon', 'Add-on', 'dog', false, false, 130, null, null, null, null, 10);
select pg_temp.add_service('addon-ear-trim', 'Ear trim', 'addon', 'Add-on', 'dog', false, false, 140, null, null, null, null, 5);
select pg_temp.add_service('addon-backside-trim', 'Backside fur trim', 'addon', 'Add-on', 'dog', true, false, 150, null, null, null, null, 10);
select pg_temp.add_service('addon-sanitary-shave', 'Belly and sanitary shave', 'addon', 'Add-on', 'dog', false, false, 160, null, null, null, null, 5);
select pg_temp.add_service('addon-anal-gland', 'Anal gland express', 'addon', 'Add-on', 'dog', false, false, 170, null, null, null, null, 10);
select pg_temp.add_service('addon-dematting', 'Dematting', 'addon', 'Add-on', null, true, false, 180, null, null, null, null, 15);
select pg_temp.add_service('addon-deticking', 'Deticking', 'addon', 'Add-on', 'dog', true, false, 190, null, null, null, null, 25);
select pg_temp.add_service('addon-undercoat', 'Undercoat removal', 'addon', 'Add-on', null, true, false, 200, null, null, null, null, 20);
select pg_temp.add_service('addon-medicated-soak', 'Medicated soak', 'addon', 'Add-on', 'dog', true, false, 210, null, null, null, null, 10);
select pg_temp.add_service('addon-teeth-scaling', 'Teeth scaling', 'addon', 'Add-on', 'dog', true, false, 220, null, null, null, null, 150);

-- transport
select pg_temp.add_service('transport-one-way', 'One way transport', 'transport', 'Transport', null, false, false, 300, null, null, null, null, 25);
select pg_temp.add_service('transport-two-way', 'Two way transport', 'transport', 'Transport', null, false, false, 310, null, null, null, null, 40);

-- rewards (proposed; adjust in the rewards table)
insert into public.rewards (name, description, cost_points, sort_order) values
  ('Free ear cleaning', 'Added to your next groom.', 50, 10),
  ('Free nail cutting', 'Added to your next groom.', 100, 20),
  ('S$10 shop voucher', 'Use on any shop order.', 200, 30),
  ('Free milk spa (small breed)', 'Added to your next groom.', 250, 40),
  ('Free basic groom (small breed)', 'One basic groom on us.', 400, 50);

-- sample products: REPLACE names, prices and stock with the salon's real products
insert into public.products (slug, name, description, category, price_cents, stock, sort_order) values
  ('oatmeal-shampoo', 'Oatmeal sensitive skin shampoo', 'Gentle shampoo for itchy or sensitive skin.', 'Care', 2400, 20, 10),
  ('detangling-spray', 'Detangling and shine spray', 'Helps brush out knots between grooms.', 'Care', 1800, 20, 20),
  ('paw-balm', 'Paw and nose balm', 'Soothes dry paws and noses.', 'Care', 1500, 20, 30),
  ('chicken-jerky', 'Chicken jerky training treats', 'Single ingredient training treats.', 'Treats', 1200, 30, 40),
  ('dental-chews', 'Dental chews (small breed)', 'Helps keep teeth clean between scaling.', 'Treats', 1600, 30, 50),
  ('lickable-cat-treats', 'Lickable cat treats', 'A tasty reward after a groom.', 'Treats', 900, 30, 60),
  ('slicker-brush', 'Slicker brush', 'The brush our groomers use for daily brushing.', 'Accessories', 2200, 10, 70),
  ('le-cuddles-bandana', 'Le Cuddles bandana', 'Teal bandana in small, medium or large.', 'Accessories', 1000, 25, 80);
