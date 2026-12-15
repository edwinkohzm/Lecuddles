"use client";

import { useState } from "react";
import type { Product } from "@/lib/types";
import { ProductCard } from "@/components/ProductCard";

export function ShopGrid({ products }: { products: Product[] }) {
  const cats = ["All", ...Array.from(new Set(products.map((p) => p.category)))];
  const [cat, setCat] = useState("All");
  const shown = products.filter((p) => cat === "All" || p.category === cat);
  return (
    <>
      <div className="flex flex-wrap gap-2.5">
        {cats.map((c) => (
          <button key={c} className={cat === c ? "pill-on" : "pill-off"} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
        {shown.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </>
  );
}
