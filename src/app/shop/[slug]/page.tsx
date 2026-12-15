import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct } from "@/lib/catalogue";
import { money } from "@/lib/format";
import { AddToCart, ProductImage } from "@/components/ProductCard";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  return (
    <div className="container-lc flex flex-col gap-6 py-14">
      <Link href="/shop" className="font-semibold text-teal">Back to shop</Link>
      <div className="flex flex-wrap gap-10">
        <div className="flex-[1_1_320px]">
          <ProductImage product={product} />
        </div>
        <div className="flex flex-[1_1_360px] flex-col gap-4">
          <span className="eyebrow">{product.category}</span>
          <h1 className="text-4xl">{product.name}</h1>
          <span className="text-2xl font-semibold">{money(product.price_cents)}</span>
          {product.description && <p className="text-lg leading-relaxed text-ink-soft">{product.description}</p>}
          <span className="text-sm text-ink-soft">{product.stock > 0 ? `${product.stock} in stock` : "Out of stock"}</span>
          <div>
            <AddToCart product={product} />
          </div>
          <p className="text-sm text-ink-soft">Shop orders earn Cuddle Points too.</p>
        </div>
      </div>
    </div>
  );
}
