"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money } from "@/lib/format";
import { resizeImage } from "@/lib/image";

type P = {
  id: string; slug: string; name: string; description: string | null; category: string;
  price_cents: number; image_url: string | null; stock: number; active: boolean; sort_order: number;
};
type S = {
  id: string; name: string; description: string | null; kind: "main" | "addon" | "transport"; category: string;
  species: "dog" | "cat" | null; is_from_price: boolean; active: boolean; sort_order: number;
  service_prices: { id: string; size: "small" | "medium" | "large" | null; price_cents: number }[];
};

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
const toCents = (v: string) => Math.round(parseFloat(v) * 100);
const dollars = (c: number) => (c / 100).toFixed(2).replace(/\.00$/, "");

export function Products({ onMessage }: { onMessage: (m: string) => void }) {
  const [view, setView] = useState<"shop" | "grooming">("shop");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2">
        <button className={view === "shop" ? "pill-on" : "pill-off"} onClick={() => setView("shop")}>Shop products</button>
        <button className={view === "grooming" ? "pill-on" : "pill-off"} onClick={() => setView("grooming")}>Grooming prices</button>
      </div>
      {view === "shop" ? <ShopProducts onMessage={onMessage} /> : <GroomingPrices onMessage={onMessage} />}
    </div>
  );
}

/* ---------------- shop products ---------------- */

function ShopProducts({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [items, setItems] = useState<P[] | null>(null);
  const [editing, setEditing] = useState<P | "new" | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb.from("products")
      .select("id, slug, name, description, category, price_cents, image_url, stock, active, sort_order")
      .order("active", { ascending: false }).order("sort_order");
    if (error) onMessage(error.message);
    setItems((data ?? []) as P[]);
  }, [sb, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function quickStock(p: P, by: number) {
    const stock = Math.max(0, p.stock + by);
    setItems((xs) => xs?.map((x) => (x.id === p.id ? { ...x, stock } : x)) ?? null);
    const { error } = await sb.from("products").update({ stock }).eq("id", p.id);
    if (error) { onMessage(error.message); load(); }
  }

  const categories = Array.from(new Set((items ?? []).map((p) => p.category)));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-soft">Changes show on the website straight away. Hidden products stay in your records but customers can&apos;t see them.</p>
        <button className="btn-primary" onClick={() => setEditing("new")}>Add product</button>
      </div>

      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          categories={categories}
          nextSort={((items ?? []).reduce((m, p) => Math.max(m, p.sort_order), 0) || 0) + 10}
          onClose={() => setEditing(null)}
          onSaved={(m) => { onMessage(m); setEditing(null); load(); }}
          onError={onMessage}
        />
      )}

      {items === null && <p className="card text-ink-soft">Loading…</p>}
      {items?.length === 0 && <p className="card text-ink-soft">No products yet.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {items?.map((p) => (
          <div key={p.id} className={`card flex gap-4 py-4 ${p.active ? "" : "opacity-60"}`}>
            {p.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image_url} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-mint text-xs text-teal">No photo</div>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-semibold">{p.name}</span>
              <span className="text-sm text-ink-soft">{p.category} · {money(p.price_cents)}{p.active ? "" : " · Hidden"}</span>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm">Stock</span>
                <button className="pill-off h-9 w-9 justify-center p-0" aria-label={`One less ${p.name}`} onClick={() => quickStock(p, -1)}>−</button>
                <span className={`min-w-8 text-center font-semibold ${p.stock <= 3 ? "text-[#b91c1c]" : ""}`}>{p.stock}</span>
                <button className="pill-off h-9 w-9 justify-center p-0" aria-label={`One more ${p.name}`} onClick={() => quickStock(p, 1)}>+</button>
                <span className="flex-1" />
                <button className="text-sm font-semibold text-teal underline" onClick={() => setEditing(p)}>Edit</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProductForm({ product, categories, nextSort, onClose, onSaved, onError }: {
  product: P | null; categories: string[]; nextSort: number;
  onClose: () => void; onSaved: (m: string) => void; onError: (m: string) => void;
}) {
  const sb = supabaseBrowser();
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? categories[0] ?? "Care");
  const [price, setPrice] = useState(product ? dollars(product.price_cents) : "");
  const [stock, setStock] = useState(String(product?.stock ?? 0));
  const [description, setDescription] = useState(product?.description ?? "");
  const [active, setActive] = useState(product?.active ?? true);
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = toCents(price);
    if (!name.trim()) return onError("Give the product a name.");
    if (!(cents >= 0)) return onError("Enter a price.");
    setBusy(true);
    let image_url = imageUrl;
    if (file) {
      const blob = await resizeImage(file, 1000, 0.85);
      const path = `${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from("product-images").upload(path, blob, { contentType: "image/jpeg" });
      if (error) { setBusy(false); return onError(`Photo upload failed: ${error.message}`); }
      image_url = sb.storage.from("product-images").getPublicUrl(path).data.publicUrl;
    }
    const row = {
      name: name.trim(), category: category.trim() || "Other", price_cents: cents,
      stock: Math.max(0, parseInt(stock || "0", 10)), description: description.trim() || null, active, image_url,
    };
    const { error } = product
      ? await sb.from("products").update(row).eq("id", product.id)
      : await sb.from("products").insert({ ...row, slug: `${slugify(row.name)}-${crypto.randomUUID().slice(0, 4)}`, sort_order: nextSort });
    setBusy(false);
    if (error) return onError(error.message);
    onSaved(product ? `${row.name} updated.` : `${row.name} added to the shop.`);
  }

  return (
    <form onSubmit={save} className="card grid gap-3 border-teal sm:grid-cols-2">
      <h3 className="text-xl sm:col-span-2">{product ? `Edit ${product.name}` : "New product"}</h3>
      <label className="label sm:col-span-2">Name<input className="input" required value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="label">Category
        <input className="input" list="product-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
        <datalist id="product-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className="label">Price ($)<input className="input" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" /></label>
      <label className="label">In stock<input className="input" type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} /></label>
      <label className="flex items-center gap-3 self-end pb-3 font-semibold">
        <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Show on the website
      </label>
      <label className="label sm:col-span-2">Description<textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        {(preview || imageUrl) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview ?? imageUrl!} alt="" className="h-24 w-24 rounded-2xl object-cover" />
        )}
        <label className="btn-outline cursor-pointer">
          {preview || imageUrl ? "Change photo" : "Add photo"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {(preview || imageUrl) && (
          <button type="button" className="text-sm text-[#b91c1c] underline" onClick={() => { setFile(null); setPreview(null); setImageUrl(null); }}>Remove photo</button>
        )}
      </div>
      <div className="flex gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn-outline" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

/* ---------------- grooming prices ---------------- */

const KIND_LABEL = { main: "Grooms and spa", addon: "Add-ons", transport: "Transport" } as const;

function GroomingPrices({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [items, setItems] = useState<S[] | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb.from("services")
      .select("id, name, description, kind, category, species, is_from_price, active, sort_order, service_prices(id, size, price_cents)")
      .order("sort_order");
    if (error) onMessage(error.message);
    setItems((data ?? []) as S[]);
  }, [sb, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-ink-soft">
        New prices apply to new bookings and counter sales straight away. Bookings already made keep the price they were quoted.
      </p>
      {items === null && <p className="card text-ink-soft">Loading…</p>}
      {(["main", "addon", "transport"] as const).map((k) => {
        const list = (items ?? []).filter((s) => s.kind === k);
        if (!list.length) return null;
        return (
          <div key={k} className="flex flex-col gap-3">
            <h3 className="text-2xl">{KIND_LABEL[k]}</h3>
            {list.map((s) => <ServiceRow key={s.id} s={s} onMessage={onMessage} onSaved={load} />)}
          </div>
        );
      })}
    </div>
  );
}

function ServiceRow({ s, onMessage, onSaved }: { s: S; onMessage: (m: string) => void; onSaved: () => void }) {
  const sb = supabaseBrowser();
  const sized = s.service_prices.some((p) => p.size !== null);
  const sizes = sized ? (["small", "medium", "large"] as const) : ([null] as const);
  const initial = Object.fromEntries(sizes.map((z) => {
    const p = s.service_prices.find((x) => x.size === z);
    return [z ?? "flat", p ? dollars(p.price_cents) : ""];
  }));
  const [prices, setPrices] = useState<Record<string, string>>(initial);
  const [fromPrice, setFromPrice] = useState(s.is_from_price);
  const [active, setActive] = useState(s.active);
  const [description, setDescription] = useState(s.description ?? "");
  const [busy, setBusy] = useState(false);

  const dirty =
    JSON.stringify(prices) !== JSON.stringify(initial) || fromPrice !== s.is_from_price ||
    active !== s.active || description !== (s.description ?? "");

  async function save() {
    setBusy(true);
    for (const z of sizes) {
      const key = z ?? "flat";
      const v = prices[key]?.trim();
      const existing = s.service_prices.find((x) => x.size === z);
      if (!v) {
        if (existing) {
          const { error } = await sb.from("service_prices").delete().eq("id", existing.id);
          if (error) { setBusy(false); return onMessage(error.message); }
        }
        continue;
      }
      const cents = toCents(v);
      if (!(cents >= 0)) { setBusy(false); return onMessage(`Check the price for ${s.name}.`); }
      const { error } = existing
        ? await sb.from("service_prices").update({ price_cents: cents }).eq("id", existing.id)
        : await sb.from("service_prices").insert({ service_id: s.id, size: z, price_cents: cents });
      if (error) { setBusy(false); return onMessage(error.message); }
    }
    const { error } = await sb.from("services")
      .update({ is_from_price: fromPrice, active, description: description.trim() || null }).eq("id", s.id);
    setBusy(false);
    if (error) return onMessage(error.message);
    onMessage(`${s.name} saved.`);
    onSaved();
  }

  return (
    <div className={`card flex flex-col gap-3 py-4 ${active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">
          {s.name}
          <span className="ml-2 text-sm font-normal text-ink-soft">{s.species === "cat" ? "Cats" : s.species === "dog" ? "Dogs" : "Dogs and cats"}</span>
        </span>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Offered
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {sizes.map((z) => (
          <label key={z ?? "flat"} className="label">
            {z ? z[0].toUpperCase() + z.slice(1) : "Price"} ($)
            <input
              className="input w-24"
              inputMode="decimal"
              value={prices[z ?? "flat"] ?? ""}
              placeholder={z ? "n/a" : ""}
              onChange={(e) => setPrices({ ...prices, [z ?? "flat"]: e.target.value })}
            />
          </label>
        ))}
        <label className="flex items-center gap-2 pb-3 text-sm">
          <input type="checkbox" checked={fromPrice} onChange={(e) => setFromPrice(e.target.checked)} />
          Show as &quot;from&quot; price
        </label>
      </div>
      {s.kind === "main" && (
        <label className="label">Description<input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      )}
      {dirty && (
        <div className="flex gap-3">
          <button className="btn-primary min-h-11 py-2" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
          <button className="btn-outline min-h-11 py-2" onClick={() => { setPrices(initial); setFromPrice(s.is_from_price); setActive(s.active); setDescription(s.description ?? ""); }}>Undo</button>
        </div>
      )}
      {sized && <span className="text-xs text-ink-soft">Leave a size empty if this service isn&apos;t offered for that size.</span>}
    </div>
  );
}
