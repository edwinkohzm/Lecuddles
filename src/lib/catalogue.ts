import { createClient } from "@supabase/supabase-js";
import type { Product, Reward, Service } from "./types";

// Public catalogue reads (no user session needed).
const sb = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });

export async function getServices(): Promise<Service[]> {
  const { data, error } = await sb()
    .from("services")
    .select("id, slug, name, description, kind, category, species, is_from_price, weekend_surcharge, sort_order, service_prices(size, price_cents)")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []) as Service[];
}

export async function getProducts(): Promise<Product[]> {
  const { data, error } = await sb()
    .from("products")
    .select("id, slug, name, description, category, price_cents, image_url, stock")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []) as Product[];
}

export async function getProduct(slug: string): Promise<Product | null> {
  const { data } = await sb()
    .from("products")
    .select("id, slug, name, description, category, price_cents, image_url, stock")
    .eq("slug", slug)
    .maybeSingle();
  return (data as Product) ?? null;
}

export async function getRewards(): Promise<Reward[]> {
  const { data, error } = await sb().from("rewards").select("id, name, description, cost_points").order("sort_order");
  if (error) throw error;
  return (data ?? []) as Reward[];
}

export async function getLoyaltySettings() {
  const { data } = await sb().from("loyalty_settings").select("*").eq("id", 1).maybeSingle();
  return (
    data ?? { points_per_dollar: 1, stamps_for_free_reward: 6, stamp_reward_name: "Free milk spa", referral_points: 100 }
  );
}
