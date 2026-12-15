export type PetSize = "small" | "medium" | "large";
export type Species = "dog" | "cat";

export type ServicePrice = { size: PetSize | null; price_cents: number };

export type Service = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: "main" | "addon" | "transport";
  category: string;
  species: Species | null;
  is_from_price: boolean;
  weekend_surcharge: boolean;
  sort_order: number;
  service_prices: ServicePrice[];
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: string;
  price_cents: number;
  image_url: string | null;
  stock: number;
};

export type Pet = {
  id: string;
  name: string;
  species: Species;
  breed: string | null;
  size: PetSize | null;
  is_anxious_or_aggressive: boolean;
  notes: string | null;
  photo_url: string | null;
  birthday: string | null;
};

export type Reward = { id: string; name: string; description: string | null; cost_points: number };
