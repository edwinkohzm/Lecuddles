import type { PetSize, Service } from "./types";

export const money = (cents: number) =>
  `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

export const sizeLabel: Record<PetSize, string> = {
  small: "Small breed",
  medium: "Medium breed",
  large: "Large breed",
};

/** Price for a pet size, falling back to a flat price. */
export function priceFor(service: Service, size: PetSize | null): number | null {
  const exact = service.service_prices.find((p) => p.size === size && size !== null);
  if (exact) return exact.price_cents;
  const flat = service.service_prices.find((p) => p.size === null);
  return flat ? flat.price_cents : null;
}

export function priceLabel(service: Service, size: PetSize | null) {
  const p = priceFor(service, size);
  if (p === null) return "Not available";
  return `${service.is_from_price ? "from " : ""}${money(p)}`;
}

export const sgDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-SG", {
    timeZone: "Asia/Singapore",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export const sgTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-SG", { timeZone: "Asia/Singapore", hour: "numeric", minute: "2-digit" });

/** Today's date in Singapore as YYYY-MM-DD, plus an offset in days. */
export function sgDate(offsetDays = 0) {
  const now = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(now);
}
