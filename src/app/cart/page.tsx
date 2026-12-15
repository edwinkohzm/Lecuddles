"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/components/CartProvider";
import { money } from "@/lib/format";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";

export default function CartPage() {
  const { lines, subtotal, setQty, clear } = useCart();
  const user = useUser();
  const router = useRouter();
  const [fulfilment, setFulfilment] = useState<"collect" | "delivery">("collect");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState("");

  async function checkout() {
    setBusy(true);
    setError("");
    const { data, error } = await supabaseBrowser().rpc("place_order", {
      p_items: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
      p_fulfilment: fulfilment,
      p_delivery_address: fulfilment === "delivery" ? address : null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    clear();
    setOrderId(data as string);
  }

  if (orderId) {
    return (
      <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
        <h1 className="text-4xl">Order placed</h1>
        <p className="text-lg text-ink-soft">
          Thank you! Your order reference is <strong>{orderId.slice(0, 8).toUpperCase()}</strong>. We&apos;ll be in touch about payment and{" "}
          {fulfilment === "collect" ? "collection at your next groom" : "delivery"}. You&apos;ll earn Cuddle Points once it&apos;s paid.
        </p>
        <Link href="/account" className="btn-primary self-start">View my orders</Link>
      </div>
    );
  }

  return (
    <div className="container-lc flex flex-wrap items-start gap-8 py-14">
      <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5">
        <h1 className="text-5xl">Your cart</h1>
        {lines.length === 0 ? (
          <div className="card flex flex-col items-start gap-4">
            <p className="text-ink-soft">Your cart is empty.</p>
            <Link href="/shop" className="btn-primary">Go to the shop</Link>
          </div>
        ) : (
          <div className="card flex flex-col divide-y divide-mint">
            {lines.map((l) => (
              <div key={l.product_id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <Link href={`/shop/${l.slug}`} className="font-semibold">{l.name}</Link>
                <div className="flex items-center gap-3">
                  <button className="pill-off w-11 px-0" aria-label={`One less ${l.name}`} onClick={() => setQty(l.product_id, l.quantity - 1)}>−</button>
                  <span className="w-6 text-center font-semibold">{l.quantity}</span>
                  <button className="pill-off w-11 px-0" aria-label={`One more ${l.name}`} onClick={() => setQty(l.product_id, l.quantity + 1)}>+</button>
                  <span className="w-20 text-right font-semibold">{money(l.price_cents * l.quantity)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {lines.length > 0 && (
        <aside className="flex flex-[1_1_320px] flex-col gap-4 rounded-3xl bg-mint p-6">
          <h2 className="text-2xl">Checkout</h2>
          <div className="flex flex-col gap-2.5">
            <span className="text-sm font-semibold">How to get it</span>
            <button className={fulfilment === "collect" ? "pill-on text-left" : "pill-off text-left"} onClick={() => setFulfilment("collect")}>
              Collect at my next groom
            </button>
            <button className={fulfilment === "delivery" ? "pill-on text-left" : "pill-off text-left"} onClick={() => setFulfilment("delivery")}>
              Deliver to me
            </button>
            {fulfilment === "delivery" && (
              <label className="label">
                Delivery address
                <textarea className="input" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} />
              </label>
            )}
          </div>
          <div className="flex items-baseline justify-between border-t-2 border-mint-line pt-4">
            <span className="font-semibold">Subtotal</span>
            <span className="font-display text-3xl">{money(subtotal)}</span>
          </div>
          <p className="text-sm text-ink-soft">Payment is collected at pickup or by PayNow. Delivery fee, if any, is confirmed by the salon.</p>
          {error && <p className="rounded-xl bg-white p-3 text-sm text-[#9f1239]">{error}</p>}
          {user ? (
            <button className="btn-primary" disabled={busy} onClick={checkout}>
              {busy ? "Placing order…" : "Place order"}
            </button>
          ) : (
            <button className="btn-primary" onClick={() => router.push("/login?next=/cart")}>
              Log in to check out
            </button>
          )}
        </aside>
      )}
    </div>
  );
}
