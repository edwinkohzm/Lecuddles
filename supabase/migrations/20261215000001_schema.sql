-- Le Cuddles: core schema
-- Money is stored in cents (SGD). Loyalty points: 1 point per S$1 spent.



-- ---------- enums ----------
create type public.user_role as enum ('customer', 'admin');
create type public.pet_species as enum ('dog', 'cat');
create type public.pet_size as enum ('small', 'medium', 'large');
create type public.service_kind as enum ('main', 'addon', 'transport');
create type public.booking_status as enum ('pending', 'confirmed', 'completed', 'cancelled', 'no_show');
create type public.order_status as enum ('pending', 'paid', 'fulfilled', 'cancelled');
create type public.fulfilment_method as enum ('collect', 'delivery');
create type public.ledger_reason as enum ('booking', 'order', 'redeem', 'referral', 'adjustment');

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  role public.user_role not null default 'customer',
  referral_code text unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  referred_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- ---------- pets ----------
create table public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  species public.pet_species not null,
  breed text,
  size public.pet_size,
  is_anxious_or_aggressive boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);
create index pets_owner_idx on public.pets (owner_id);

-- ---------- services and prices ----------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  kind public.service_kind not null default 'main',
  category text not null,               -- e.g. Grooming, Spa, Add-on, Transport
  species public.pet_species,           -- null = any species
  is_from_price boolean not null default false,  -- price shown as "from"
  weekend_surcharge boolean not null default false, -- adds salon weekend surcharge
  duration_minutes int not null default 60,
  active boolean not null default true,
  sort_order int not null default 0
);

create table public.service_prices (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete cascade,
  size public.pet_size,                 -- null = flat price for all sizes
  price_cents int not null check (price_cents >= 0),
  unique nulls not distinct (service_id, size)
);

-- ---------- salon settings ----------
create table public.salon_settings (
  id int primary key default 1 check (id = 1),
  slot_times time[] not null default array['10:00','11:30','13:00','14:30','16:00']::time[],
  capacity_per_slot int not null default 2,
  weekend_surcharge_cents int not null default 500,  -- applies to full grooming
  closed_weekdays int[] not null default '{}',       -- 0 = Sunday ... 6 = Saturday
  timezone text not null default 'Asia/Singapore',
  booking_window_days int not null default 30
);

create table public.closures (
  day date primary key,
  reason text
);

-- ---------- bookings ----------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  pet_id uuid not null references public.pets (id) on delete restrict,
  service_id uuid not null references public.services (id),
  starts_at timestamptz not null,
  status public.booking_status not null default 'pending',
  transport_service_id uuid references public.services (id),
  notes text,
  estimated_total_cents int not null,
  final_total_cents int,
  created_at timestamptz not null default now()
);
create index bookings_customer_idx on public.bookings (customer_id);
create index bookings_starts_idx on public.bookings (starts_at);

create table public.booking_addons (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  service_id uuid not null references public.services (id),
  price_cents int not null,
  primary key (booking_id, service_id)
);

-- ---------- shop ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  category text not null,
  price_cents int not null check (price_cents >= 0),
  image_url text,
  stock int not null default 0,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  status public.order_status not null default 'pending',
  fulfilment public.fulfilment_method not null default 'collect',
  delivery_address text,
  subtotal_cents int not null,
  delivery_cents int not null default 0,
  total_cents int not null,
  created_at timestamptz not null default now()
);
create index orders_customer_idx on public.orders (customer_id);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity int not null check (quantity > 0),
  unit_price_cents int not null,
  primary key (order_id, product_id)
);

-- ---------- loyalty ----------
create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  cost_points int not null check (cost_points > 0),
  active boolean not null default true,
  sort_order int not null default 0
);

create table public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  reward_id uuid not null references public.rewards (id),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  delta int not null,
  reason public.ledger_reason not null,
  booking_id uuid references public.bookings (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  redemption_id uuid references public.reward_redemptions (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index ledger_customer_idx on public.loyalty_ledger (customer_id);
-- one earning entry per booking / order
create unique index ledger_booking_once on public.loyalty_ledger (booking_id) where reason = 'booking';
create unique index ledger_order_once on public.loyalty_ledger (order_id) where reason = 'order';

create table public.loyalty_settings (
  id int primary key default 1 check (id = 1),
  points_per_dollar int not null default 1,
  stamps_for_free_reward int not null default 6,
  stamp_reward_name text not null default 'Free milk spa',
  referral_points int not null default 100
);
