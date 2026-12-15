"use client";

import Link from "next/link";
import type { Product } from "@/lib/types";
import { money } from "@/lib/format";
import { useCart } from "./CartProvider";

export function ProductImage({ product, className = "" }: { product: Product; className?: string }) {
  if (product.image_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={product.image_url} alt={product.name} className={`aspect-square w-full rounded-2xl object-cover ${className}`} />;
  }
  return (
    <div className={`flex aspect-square w-full items-center justify-center rounded-2xl bg-mint ${className}`}>
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#14B8A6" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </svg>
    </div>
  );
}

export function AddToCart({ product, qty = 1, className = "" }: { product: Product; qty?: number; className?: string }) {
  const { add, lines } = useCart();
  const inCart = lines.find((l) => l.product_id === product.id)?.quantity ?? 0;
  const soldOut = product.stock <= 0;
  return (
    <button
      className={`${inCart ? "btn-outline" : "btn-primary"} min-h-11 py-2.5 text-sm ${className}`}
      disabled={soldOut}
      onClick={() => add({ product_id: product.id, slug: product.slug, name: product.name, price_cents: product.price_cents }, qty)}
    >
      {soldOut ? "Sold out" : inCart ? `Added (${inCart})` : "Add to cart"}
    </button>
  );
}

export function ProductCard({ product }: { product: Product }) {
  return (
    <div className="flex flex-col gap-3 rounded-3xl border-2 border-mint-line p-4">
      <Link href={`/shop/${product.slug}`} className="flex flex-col gap-3">
        <ProductImage product={product} />
        <span className="text-xs font-semibold tracking-widest text-teal uppercase">{product.category}</span>
        <span className="min-h-12 font-semibold leading-snug text-ink">{product.name}</span>
      </Link>
      <span className="text-ink-soft">{money(product.price_cents)}</span>
      <AddToCart product={product} />
    </div>
  );
}
