# Le Cuddles

Website, booking portal, shop and Cuddle Rewards loyalty programme for Le Cuddles Pet Grooming.

- **Frontend:** Next.js 16 (App Router) with Tailwind CSS 4, in Le Cuddles teal.
- **Backend:** Supabase (Postgres, Auth, row level security and database functions).
- **Hosting:** Vercel.

## What's in it

| Page | What it does |
|---|---|
| `/` | Home: offer, popular grooms, rewards, featured products |
| `/services` | Full price list, read live from the database |
| `/book` | Booking flow: pet, service, add-ons, transport, date and time, live estimate |
| `/shop`, `/shop/[slug]`, `/cart` | Shop with categories, cart and checkout (collect or delivery) |
| `/rewards` | How Cuddle Rewards works and what points buy |
| `/account` | Points, stamp card, referral code, bookings (cancel), orders, reward codes, pets, details |
| `/admin` | Staff and owner tools (see Roles below) |
| `/login` | Sign up / log in (email and password, optional referral code) |

## Database

Migrations are in `supabase/migrations` and have already been applied to the Supabase project `le-cuddles` (ref `kwqwisiogyrjxfuhjpxg`).

Tables: `profiles`, `pets`, `services`, `service_prices`, `salon_settings`, `closures`, `bookings`, `booking_addons`, `products`, `orders`, `order_items`, `rewards`, `reward_redemptions`, `loyalty_ledger`, `loyalty_settings`. Views: `my_points`, `my_stamps`.

All prices are worked out in the database, never trusted from the browser:

- `create_booking(...)` checks the slot is free, the service fits the pet, and calculates the estimate (size price, add-ons, transport, weekend surcharge).
- `place_order(...)` prices items from the products table and reduces stock.
- `redeem_reward(...)` checks the points balance and issues a reward code.
- `available_slots(day)` returns open times, using `salon_settings` (slot times, capacity per slot, closed weekdays) and `closures`.
- Points are added automatically when staff mark a booking **completed** (1 point per $1 of the final price) or an order **paid**. A referrer gets bonus points after their friend's first completed groom.

Row level security is on for every table: customers see only their own data, the catalogue is public, and only admins can change bookings, orders and the catalogue.

### Things to set before launch

- **Salon settings:** edit the `salon_settings` row (slot times, groomers per slot, closed weekdays) and add holidays to `closures`.
- **Products:** the products are samples. Replace names, prices, stock and add `image_url` in the `products` table.
- **Rewards:** the points values are a starting proposal. Adjust `rewards` and `loyalty_settings`.
- **Contact details:** replace the `[SALON ADDRESS]`, `[OPENING HOURS]`, `[EMAIL]` placeholders in `src/components/Footer.tsx` and the cancellation notice in `src/app/policies/page.tsx`.
- **Staff and owner access:** the owner gives access from **Admin, Team** (the person signs up on the site first). To set the very first owner, run in the Supabase SQL editor:

  ```sql
  update public.profiles set role = 'owner'
  where id = (select id from auth.users where email = 'owner@example.com');
  ```

### Roles

| | Staff | Owner |
|---|---|---|
| Point of sale: ring up sales (cash, PayNow), receipts, close the day | Yes | Yes |
| Void a sale | | Yes |
| Bookings: view, status, final price, WhatsApp | Yes | Yes |
| Customers: search, in-store points, corrections | Yes (wait for approval) | Yes (approved straight away) |
| Shop orders, reward codes | Yes | Yes |
| Daily approvals (day closings and points) | | Yes |
| Accounts (all transactions, expenses, CSV for the accountant) | | Yes |
| Products and prices (shop items, photos, stock, grooming prices) | | Yes |
| Opening times, holidays | | Yes |
| Team access | | Yes |

Points created by staff (in-store sales, corrections, completed grooms, paid orders, referral bonuses) are **pending** until the owner approves them in **Daily approvals**. Customers see pending points but can't spend them.

### Booking alerts

New and cancelled bookings are sent to Telegram by the database (`notify_booking`). The bot token is stored in Supabase Vault as `telegram_bot_token`; the chat is `notification_settings.telegram_chat_id`.

## Running locally

```bash
cp .env.example .env.local   # then fill in the values
npm install
npm run dev
```

## Deploying to Vercel

1. In Vercel, **Add New Project** and import this GitHub repository. The framework is detected as Next.js.
2. Add the environment variables from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase: Project Settings, API Keys, publishable key)
   - `NEXT_PUBLIC_SITE_URL` (your live address, e.g. `https://lecuddles.sg`)
   - `NEXT_PUBLIC_WHATSAPP_NUMBER` (digits only, with country code, e.g. `6591234567`)
3. Deploy.
4. In Supabase, **Authentication, URL Configuration**: set the Site URL to your live address and add `https://YOUR-DOMAIN/auth/callback` to the redirect URLs, so sign-up confirmation emails link back correctly.
5. For real customers, set up custom SMTP in Supabase (Authentication, Emails). The built-in email sender is only meant for testing and is heavily rate limited.

A business site needs the Vercel **Pro** plan; Hobby is for non-commercial use only.

## Not included yet

- **Online card payments.** Orders are placed as "pending" and paid at collection or by PayNow; staff mark them paid in `/admin`. Stripe Checkout can be added later.
- **WhatsApp or SMS reminders.** Confirmation messages are sent by staff for now.
