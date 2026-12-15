import { getProducts } from "@/lib/catalogue";
import { ShopGrid } from "./ShopGrid";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop" };

export default async function ShopPage() {
  const products = await getProducts();
  return (
    <div className="container-lc flex flex-col gap-8 py-14">
      <div className="flex flex-col gap-2">
        <span className="eyebrow">Shop</span>
        <h1 className="text-5xl">The salon shelf</h1>
        <p className="text-lg text-ink-soft">The same products we use in the salon. Collect at your next groom or get it delivered.</p>
      </div>
      <ShopGrid products={products} />
    </div>
  );
}
