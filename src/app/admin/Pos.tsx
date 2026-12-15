"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money, priceFor, sgDate, sgTime, sizeLabel } from "@/lib/format";
import type { PetSize, Product, Service } from "@/lib/types";
import { SALON } from "@/components/Footer";
import { AddProof, ViewProof, uploadProof } from "./PaymentProof";

type Line =
  | { key: string; kind: "service"; service: Service; size: PetSize | null; quantity: number; price: number }
  | { key: string; kind: "product"; product: Product; quantity: number; price: number }
  | { key: string; kind: "custom"; name: string; quantity: number; price: number };

type Customer = { id: string; full_name: string | null; phone: string | null; email: string; points: number; pets: string | null };
type PetRow = { id: string; name: string; species: "dog" | "cat"; size: PetSize | null };
type TodayBooking = {
  id: string; starts_at: string; status: string; customer_id: string; pet_id: string;
  pets: { name: string; species: "dog" | "cat"; size: PetSize | null } | null;
  profiles: { full_name: string | null; phone: string | null } | null;
  service_id: string; transport_service_id: string | null;
  booking_addons: { service_id: string }[];
};
type Sale = {
  id: string; receipt_no: number; created_at: string; subtotal_cents: number; discount_cents: number; discount_note: string | null;
  total_cents: number; payment_method: "cash" | "paynow"; cash_received_cents: number | null; change_cents: number | null;
  paynow_ref: string | null; paynow_proof_path: string | null; status: string; walk_in_name: string | null; void_reason: string | null;
  customer: { full_name: string | null; phone: string | null } | null;
  sale_items: { name: string; quantity: number; unit_price_cents: number; line_total_cents: number }[];
};

const SALE_SELECT =
  "id, receipt_no, created_at, subtotal_cents, discount_cents, discount_note, total_cents, payment_method, cash_received_cents, change_cents, paynow_ref, paynow_proof_path, status, walk_in_name, void_reason, customer:profiles!sales_customer_id_fkey(full_name, phone), sale_items(name, quantity, unit_price_cents, line_total_cents)";

let keySeq = 0;
const newKey = () => `l${++keySeq}`;
const dollars = (s: string) => Math.round((parseFloat(s) || 0) * 100);

export function Pos({ onMessage, isOwner, startBookingId, onStarted }: {
  onMessage: (m: string) => void; isOwner: boolean; startBookingId?: string | null; onStarted?: () => void;
}) {
  const sb = supabaseBrowser();
  const [services, setServices] = useState<Service[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shelf, setShelf] = useState<"grooming" | "addons" | "shop" | "custom">("grooming");
  const [size, setSize] = useState<PetSize>("small");
  const [lines, setLines] = useState<Line[]>([]);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [pets, setPets] = useState<PetRow[]>([]);
  const [petId, setPetId] = useState("");
  const [walkIn, setWalkIn] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [todayBookings, setTodayBookings] = useState<TodayBooking[]>([]);

  const [discount, setDiscount] = useState("");
  const [discountNote, setDiscountNote] = useState("");
  const [rewardCode, setRewardCode] = useState("");
  const [method, setMethod] = useState<"cash" | "paynow">("cash");
  const [cashIn, setCashIn] = useState("");
  const [paynowRef, setPaynowRef] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);

  const [todaySales, setTodaySales] = useState<Sale[]>([]);
  const [totals, setTotals] = useState({ sales_count: 0, cash_cents: 0, paynow_cents: 0, total_cents: 0, voided_count: 0 });
  const [counted, setCounted] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [closeRow, setCloseRow] = useState<{ status: string; counted_cash_cents: number; expected_cash_cents: number } | null>(null);

  const today = sgDate(0);

  useEffect(() => {
    if (!proof) return;
    const url = URL.createObjectURL(proof);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProofUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [proof]);

  const loadToday = useCallback(async () => {
    const start = new Date(`${today}T00:00:00+08:00`).toISOString();
    const end = new Date(`${today}T23:59:59+08:00`).toISOString();
    const [s, t, c, b] = await Promise.all([
      sb.from("sales").select(SALE_SELECT).gte("created_at", start).lte("created_at", end).order("created_at", { ascending: false }),
      sb.rpc("pos_day_totals", { p_day: today }),
      sb.from("day_closes").select("status, counted_cash_cents, expected_cash_cents").eq("day", today).maybeSingle(),
      sb.from("bookings")
        .select("id, starts_at, status, customer_id, pet_id, service_id, transport_service_id, pets(name, species, size), profiles(full_name, phone), booking_addons(service_id)")
        .gte("starts_at", start).lte("starts_at", end).in("status", ["pending", "confirmed"]).order("starts_at"),
    ]);
    setTodaySales((s.data ?? []) as unknown as Sale[]);
    if (t.data?.[0]) setTotals(t.data[0]);
    setCloseRow(c.data ?? null);
    setTodayBookings((b.data ?? []) as unknown as TodayBooking[]);
  }, [sb, today]);

  useEffect(() => {
    sb.from("services")
      .select("id, slug, name, description, kind, category, species, is_from_price, weekend_surcharge, sort_order, service_prices(size, price_cents)")
      .eq("active", true).order("sort_order")
      .then(({ data }: { data: Service[] | null }) => setServices(data ?? []));
    sb.from("products").select("id, slug, name, description, category, price_cents, image_url, stock").eq("active", true).order("sort_order")
      .then(({ data }: { data: Product[] | null }) => setProducts(data ?? []));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadToday();
  }, [sb, loadToday]);

  const subtotal = lines.reduce((n, l) => n + l.price * l.quantity, 0);
  const discountCents = Math.min(dollars(discount), subtotal);
  const total = subtotal - discountCents;
  const change = dollars(cashIn) - total;

  // ---------- cart ----------
  function addService(s: Service) {
    const sz = s.service_prices.some((p) => p.size !== null) ? size : null;
    const price = priceFor(s, sz);
    if (price === null) return onMessage(`${s.name} isn't offered for ${sizeLabel[size].toLowerCase()} pets.`);
    setLines((ls) => [...ls, { key: newKey(), kind: "service", service: s, size: sz, quantity: 1, price }]);
  }
  function addProduct(p: Product) {
    setLines((ls) => {
      const existing = ls.find((l) => l.kind === "product" && l.product.id === p.id);
      if (existing) return ls.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      return [...ls, { key: newKey(), kind: "product", product: p, quantity: 1, price: p.price_cents }];
    });
  }
  function addCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!customName.trim() || dollars(customPrice) < 0) return;
    setLines((ls) => [...ls, { key: newKey(), kind: "custom", name: customName.trim(), quantity: 1, price: dollars(customPrice) }]);
    setCustomName("");
    setCustomPrice("");
  }
  const setQty = (key: string, q: number) => setLines((ls) => (q <= 0 ? ls.filter((l) => l.key !== key) : ls.map((l) => (l.key === key ? { ...l, quantity: q } : l))));
  const setPrice = (key: string, cents: number) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, price: cents } : l)));
  const lineName = (l: Line) =>
    l.kind === "service" ? `${l.service.name}${l.size ? ` (${l.size})` : ""}` : l.kind === "product" ? l.product.name : l.name;

  // ---------- customer ----------
  async function searchCustomers(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await sb.rpc("admin_search_customers", { p_query: query });
    if (error) return onMessage(error.message);
    setFound((data ?? []) as Customer[]);
  }
  async function pickCustomer(c: Customer, preferPet?: string) {
    setCustomer(c);
    setFound([]);
    setQuery("");
    setWalkIn("");
    const { data } = await sb.from("pets").select("id, name, species, size").eq("owner_id", c.id).order("created_at");
    const list = (data ?? []) as PetRow[];
    setPets(list);
    const pet = list.find((p) => p.id === preferPet) ?? list[0];
    setPetId(pet?.id ?? "");
    if (pet?.size) setSize(pet.size);
  }
  function clearCustomer() {
    setCustomer(null);
    setPets([]);
    setPetId("");
    setBookingId("");
  }

  // Opened from the Bookings tab: load that booking (any day) once the price list is in.
  useEffect(() => {
    if (!startBookingId || services.length === 0) return;
    let live = true;
    sb.from("bookings")
      .select("id, starts_at, status, customer_id, pet_id, service_id, transport_service_id, pets(name, species, size), profiles(full_name, phone), booking_addons(service_id)")
      .eq("id", startBookingId).single()
      .then((res) => {
        const data = res.data as unknown as TodayBooking | null;
        const error = res.error;
        if (!live) return;
        onStarted?.();
        if (error || !data) return onMessage(error?.message ?? "Booking not found.");
        if (!["pending", "confirmed"].includes(data.status)) return onMessage(`This booking is already ${data.status}.`);
        checkOutBooking(data);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startBookingId, services.length]);

  function checkOutBooking(b: TodayBooking) {
    resetSale();
    setBookingId(b.id);
    const sz = b.pets?.species === "dog" ? b.pets.size : null;
    if (sz) setSize(sz);
    const items: Line[] = [];
    const ids = [b.service_id, ...b.booking_addons.map((a) => a.service_id), ...(b.transport_service_id ? [b.transport_service_id] : [])];
    ids.forEach((id) => {
      const s = services.find((x) => x.id === id);
      if (!s) return;
      const lineSize = s.service_prices.some((p) => p.size !== null) ? sz : null;
      const price = priceFor(s, lineSize);
      if (price !== null) items.push({ key: newKey(), kind: "service", service: s, size: lineSize, quantity: 1, price });
    });
    setLines(items);
    pickCustomer({ id: b.customer_id, full_name: b.profiles?.full_name ?? null, phone: b.profiles?.phone ?? null, email: "", points: 0, pets: null }, b.pet_id);
  }

  function resetSale() {
    setLines([]);
    clearCustomer();
    setWalkIn("");
    setDiscount("");
    setDiscountNote("");
    setRewardCode("");
    setCashIn("");
    setPaynowRef("");
    setProof(null);
    setProofUrl(null);
    setMethod("cash");
  }

  // ---------- charge ----------
  async function charge() {
    if (!lines.length) return;
    if (method === "cash" && dollars(cashIn) < total) return onMessage("Cash received is less than the total.");
    setBusy(true);
    const { data, error } = await sb.rpc("pos_create_sale", {
      p_items: lines.map((l) =>
        l.kind === "service"
          ? { kind: "service", service_id: l.service.id, size: l.size, quantity: l.quantity, price_cents: l.price }
          : l.kind === "product"
            ? { kind: "product", product_id: l.product.id, quantity: l.quantity }
            : { kind: "custom", name: l.name, price_cents: l.price, quantity: l.quantity },
      ),
      p_payment_method: method,
      p_customer_id: customer?.id ?? null,
      p_pet_id: petId || null,
      p_walk_in_name: customer ? null : walkIn || null,
      p_discount_cents: discountCents,
      p_discount_note: discountNote || null,
      p_cash_received_cents: method === "cash" ? dollars(cashIn) : null,
      p_paynow_ref: method === "paynow" ? paynowRef || null : null,
      p_reward_code: rewardCode || null,
      p_booking_id: bookingId || null,
    });
    if (error) {
      setBusy(false);
      return onMessage(error.message);
    }
    const created = data as { id: string; created_at: string };
    if (method === "paynow" && proof) {
      try {
        await uploadProof(created.id, created.created_at, proof);
      } catch (err) {
        onMessage(`Sale saved, but ${(err as Error).message.toLowerCase()}. Add the photo again from Today's sales.`);
      }
    }
    setBusy(false);
    const { data: full } = await sb.from("sales").select(SALE_SELECT).eq("id", created.id).single();
    setReceipt(full as unknown as Sale);
    resetSale();
    loadToday();
  }

  async function voidSale(s: Sale) {
    const reason = prompt(`Void receipt #${s.receipt_no} (${money(s.total_cents)})? Give a reason:`);
    if (!reason) return;
    const { error } = await sb.rpc("pos_void_sale", { p_sale_id: s.id, p_reason: reason });
    onMessage(error ? error.message : `Receipt #${s.receipt_no} voided. Stock and points have been reversed.`);
    loadToday();
  }

  async function closeDay(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await sb.rpc("pos_close_day", { p_day: today, p_counted_cash_cents: dollars(counted), p_notes: closeNotes || null });
    onMessage(error ? error.message : "Day closed. The owner will see it in Daily approvals.");
    loadToday();
  }

  const groomingServices = useMemo(() => services.filter((s) => s.kind === "main"), [services]);
  const addonServices = useMemo(() => services.filter((s) => s.kind !== "main"), [services]);
  const tile = "flex min-h-20 flex-col items-start justify-between gap-1 rounded-2xl border-2 border-mint-line bg-white p-3 text-left hover:border-teal";

  if (receipt) return <Receipt sale={receipt} onDone={() => setReceipt(null)} />;

  return (
    <div className="flex flex-col gap-6">
      {todayBookings.length > 0 && (
        <div className="card flex flex-col gap-3">
          <span className="font-semibold">Check out today&apos;s bookings</span>
          <div className="flex flex-wrap gap-2.5">
            {todayBookings.map((b) => (
              <button key={b.id} className={bookingId === b.id ? "pill-on" : "pill-off"} onClick={() => checkOutBooking(b)}>
                {sgTime(b.starts_at)} · {b.pets?.name} · {b.profiles?.full_name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-6">
        {/* catalogue */}
        <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-4">
          <div className="flex flex-wrap gap-2.5">
            {([["grooming", "Grooming"], ["addons", "Add-ons and transport"], ["shop", "Shop"], ["custom", "Other item"]] as const).map(([k, label]) => (
              <button key={k} className={shelf === k ? "pill-on" : "pill-off"} onClick={() => setShelf(k)}>{label}</button>
            ))}
          </div>
          {(shelf === "grooming" || shelf === "addons") && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Pet size:</span>
              {(["small", "medium", "large"] as const).map((s) => (
                <button key={s} className={size === s ? "pill-on" : "pill-off"} onClick={() => setSize(s)}>{sizeLabel[s]}</button>
              ))}
            </div>
          )}
          {shelf === "grooming" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {groomingServices.map((s) => {
                const sz = s.service_prices.some((p) => p.size !== null) ? size : null;
                const p = priceFor(s, sz);
                return (
                  <button key={s.id} className={`${tile} ${p === null ? "opacity-40" : ""}`} disabled={p === null} onClick={() => addService(s)}>
                    <span className="font-semibold leading-snug">{s.name}</span>
                    <span className="text-sm text-ink-soft">{p === null ? "n/a" : `${s.is_from_price ? "from " : ""}${money(p)}`}</span>
                  </button>
                );
              })}
            </div>
          )}
          {shelf === "addons" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {addonServices.map((s) => (
                <button key={s.id} className={tile} onClick={() => addService(s)}>
                  <span className="font-semibold leading-snug">{s.name}</span>
                  <span className="text-sm text-ink-soft">{s.is_from_price ? "from " : ""}{money(priceFor(s, null) ?? 0)}</span>
                </button>
              ))}
            </div>
          )}
          {shelf === "shop" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {products.map((p) => (
                <button key={p.id} className={`${tile} ${p.stock <= 0 ? "opacity-40" : ""}`} disabled={p.stock <= 0} onClick={() => addProduct(p)}>
                  <span className="font-semibold leading-snug">{p.name}</span>
                  <span className="text-sm text-ink-soft">{money(p.price_cents)} · {p.stock} left</span>
                </button>
              ))}
            </div>
          )}
          {shelf === "custom" && (
            <form onSubmit={addCustom} className="card flex flex-wrap items-end gap-3">
              <label className="label flex-1">Item<input className="input" required value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="e.g. Hair bow" /></label>
              <label className="label w-32">Price ($)<input className="input" inputMode="decimal" required value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} /></label>
              <button className="btn-outline">Add</button>
            </form>
          )}
        </div>

        {/* sale */}
        <aside className="flex flex-[2_1_340px] flex-col gap-4 rounded-3xl border-2 border-teal-light bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl">Current sale</h2>
            {(lines.length > 0 || customer) && <button className="text-sm text-ink-soft underline" onClick={resetSale}>Clear</button>}
          </div>

          {/* customer */}
          {customer ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-mint p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{customer.full_name || customer.email}</span>
                <button className="text-sm text-ink-soft underline" onClick={clearCustomer}>Change</button>
              </div>
              {pets.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pets.map((p) => (
                    <button key={p.id} className={petId === p.id ? "pill-on" : "pill-off"} onClick={() => { setPetId(p.id); if (p.size) setSize(p.size); }}>{p.name}</button>
                  ))}
                </div>
              )}
              <span className="text-sm text-ink-soft">Earns points on this sale{bookingId ? " (from their booking)" : ""}.</span>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <form onSubmit={searchCustomers} className="flex gap-2">
                <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find member: name, phone, pet" aria-label="Find member" />
                <button className="btn-outline px-4">Find</button>
              </form>
              {found.map((c) => (
                <button key={c.id} className="flex justify-between rounded-xl border border-mint-line p-2.5 text-left text-sm hover:bg-mint" onClick={() => pickCustomer(c)}>
                  <span><strong>{c.full_name || c.email}</strong> {c.phone}</span>
                  <span className="text-teal">{c.points} pts</span>
                </button>
              ))}
              <input className="input" value={walkIn} onChange={(e) => setWalkIn(e.target.value)} placeholder="Or walk-in name (optional)" aria-label="Walk-in name" />
            </div>
          )}

          {/* lines */}
          <div className="flex flex-col divide-y divide-mint">
            {lines.length === 0 && <p className="py-3 text-sm text-ink-soft">Tap items to add them.</p>}
            {lines.map((l) => (
              <div key={l.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0 flex-1 text-[15px]">{lineName(l)}</span>
                <div className="flex items-center gap-1.5">
                  <button className="pill-off h-9 min-h-9 w-9 px-0 py-0" aria-label="One less" onClick={() => setQty(l.key, l.quantity - 1)}>−</button>
                  <span className="w-5 text-center">{l.quantity}</span>
                  <button className="pill-off h-9 min-h-9 w-9 px-0 py-0" aria-label="One more" onClick={() => setQty(l.key, l.quantity + 1)}>+</button>
                  {l.kind === "service" && l.service.is_from_price ? (
                    <input
                      className="input h-9 w-20 px-2 py-1 text-right"
                      aria-label={`Price for ${lineName(l)}`}
                      inputMode="decimal"
                      defaultValue={(l.price / 100).toString()}
                      onBlur={(e) => setPrice(l.key, Math.max(dollars(e.target.value), priceFor(l.service, l.size) ?? 0))}
                    />
                  ) : (
                    <span className="w-20 text-right font-semibold">{money(l.price * l.quantity)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* discounts */}
          {lines.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <label className="label">Discount ($)<input className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
              <label className="label">Reason<input className="input" value={discountNote} onChange={(e) => setDiscountNote(e.target.value)} placeholder="e.g. reward" /></label>
              <label className="label col-span-2">Reward code (optional)<input className="input font-mono uppercase" value={rewardCode} onChange={(e) => setRewardCode(e.target.value)} /></label>
            </div>
          )}

          <div className="flex items-baseline justify-between border-t-2 border-mint-line pt-3">
            <span className="font-semibold">Total{discountCents > 0 ? ` (after ${money(discountCents)} off)` : ""}</span>
            <span className="font-display text-4xl">{money(total)}</span>
          </div>

          {/* payment */}
          <div className="grid grid-cols-2 gap-2">
            <button className={method === "cash" ? "pill-on" : "pill-off"} onClick={() => setMethod("cash")}>Cash</button>
            <button className={method === "paynow" ? "pill-on" : "pill-off"} onClick={() => setMethod("paynow")}>PayNow</button>
          </div>
          {method === "cash" ? (
            <div className="flex flex-col gap-2">
              <label className="label">Cash received ($)<input className="input text-xl" inputMode="decimal" value={cashIn} onChange={(e) => setCashIn(e.target.value)} /></label>
              <div className="flex flex-wrap gap-2">
                {[total, 5000, 10000].filter((v, i, a) => v > 0 && a.indexOf(v) === i && v >= total).map((v) => (
                  <button key={v} className="pill-off" onClick={() => setCashIn((v / 100).toString())}>{v === total ? "Exact" : money(v)}</button>
                ))}
              </div>
              {cashIn && <span className={`font-semibold ${change < 0 ? "text-[#9f1239]" : "text-teal"}`}>{change < 0 ? `Short by ${money(-change)}` : `Change: ${money(change)}`}</span>}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label className="label">PayNow reference (optional)<input className="input" value={paynowRef} onChange={(e) => setPaynowRef(e.target.value)} placeholder="Last 4 of the transaction ID" /></label>
              <div className="flex items-center gap-3">
                {proofUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={proofUrl} alt="Transfer photo" className="h-20 w-16 rounded-lg border border-mint-line object-cover" />
                )}
                <label className="btn-outline min-h-11 cursor-pointer py-2 text-sm">
                  {proof ? "Retake photo" : "Take photo of transfer"}
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <span className="text-sm text-ink-soft">A photo is only a record. Check the money has actually arrived in the salon&apos;s bank app before charging.</span>
            </div>
          )}
          <button className="btn-primary text-lg" disabled={busy || !lines.length || (method === "cash" && change < 0)} onClick={charge}>
            {busy ? "Saving…" : `Charge ${money(total)}`}
          </button>
        </aside>
      </div>

      {/* today */}
      <div className="flex flex-wrap items-start gap-6">
        <div className="card flex min-w-0 flex-[3_1_420px] flex-col gap-2">
          <h2 className="text-2xl">Today&apos;s sales</h2>
          {todaySales.length === 0 && <p className="text-ink-soft">No sales yet today.</p>}
          {todaySales.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-mint py-2.5 text-[15px]">
              <span className={s.status === "voided" ? "text-ink-soft line-through" : ""}>
                #{s.receipt_no} · {sgTime(s.created_at)} · {s.customer?.full_name ?? s.walk_in_name ?? "Walk-in"} · {s.payment_method === "cash" ? "Cash" : "PayNow"}
              </span>
              <span className="flex items-center gap-3">
                <strong className={s.status === "voided" ? "text-ink-soft line-through" : ""}>{money(s.total_cents)}</strong>
                {s.payment_method === "paynow" && s.status === "completed" &&
                  (s.paynow_proof_path ? (
                    <ViewProof path={s.paynow_proof_path} label="Photo" />
                  ) : (
                    <AddProof saleId={s.id} createdAt={s.created_at} onDone={(m) => { onMessage(m); loadToday(); }} />
                  ))}
                <button className="text-sm text-teal underline" onClick={() => setReceipt(s)}>Receipt</button>
                {isOwner && s.status === "completed" && <button className="text-sm text-ink-soft underline" onClick={() => voidSale(s)}>Void</button>}
              </span>
            </div>
          ))}
        </div>

        <form onSubmit={closeDay} className="card flex flex-[2_1_320px] flex-col gap-3">
          <h2 className="text-2xl">Close the day</h2>
          <div className="grid grid-cols-2 gap-2 text-[15px]">
            <span>Sales</span><strong className="text-right">{totals.sales_count}</strong>
            <span>PayNow</span><strong className="text-right">{money(totals.paynow_cents)}</strong>
            <span>Cash expected</span><strong className="text-right">{money(totals.cash_cents)}</strong>
          </div>
          <label className="label">Cash counted in the drawer ($)<input className="input" inputMode="decimal" required value={counted} onChange={(e) => setCounted(e.target.value)} /></label>
          {counted && (
            <span className={`font-semibold ${dollars(counted) === totals.cash_cents ? "text-teal" : "text-[#9f1239]"}`}>
              {dollars(counted) === totals.cash_cents ? "Matches" : `${dollars(counted) > totals.cash_cents ? "Over" : "Short"} by ${money(Math.abs(dollars(counted) - totals.cash_cents))}`}
            </span>
          )}
          <label className="label">Notes (optional)<input className="input" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="e.g. $5 float left in drawer" /></label>
          <button className="btn-primary" disabled={closeRow?.status === "approved"}>
            {closeRow?.status === "approved" ? "Approved by owner" : closeRow ? "Update closing" : "Close the day"}
          </button>
          {closeRow && closeRow.status !== "approved" && <span className="text-sm text-ink-soft">Closed. Waiting for the owner to approve.</span>}
          <span className="text-sm text-ink-soft">Don&apos;t count the float you start the day with as sales cash. Note it above.</span>
        </form>
      </div>
    </div>
  );
}

function receiptText(s: Sale) {
  const lines = [
    `Le Cuddles Pet Grooming`,
    `${SALON.address}`,
    `Receipt #${s.receipt_no}  ${new Date(s.created_at).toLocaleString("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}`,
    ``,
    ...s.sale_items.map((i) => `${i.quantity} x ${i.name}  ${money(i.line_total_cents)}`),
    ``,
    s.discount_cents ? `Discount${s.discount_note ? ` (${s.discount_note})` : ""}  -${money(s.discount_cents)}` : null,
    `Total  ${money(s.total_cents)}`,
    `Paid by ${s.payment_method === "cash" ? "cash" : "PayNow"}${s.payment_method === "cash" && s.cash_received_cents != null ? `: ${money(s.cash_received_cents)}, change ${money(s.change_cents ?? 0)}` : ""}`,
    s.status === "voided" ? `VOIDED: ${s.void_reason ?? ""}` : null,
    ``,
    `Thank you! Book your next groom at lecuddles.vercel.app`,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

function Receipt({ sale, onDone }: { sale: Sale; onDone: () => void }) {
  const phone = (sale.customer?.phone ?? "").replace(/\D/g, "");
  const wa = phone.length === 8 ? `65${phone}` : phone.length >= 10 ? phone : "";

  function print() {
    const w = window.open("", "_blank", "width=380,height=640");
    if (!w) return;
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    w.document.write(
      `<html><head><title>Receipt ${sale.receipt_no}</title><style>body{font:14px/1.5 ui-monospace,monospace;margin:16px;white-space:pre-wrap;color:#000}</style></head><body>${esc(receiptText(sale))}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="card w-full max-w-md">
        <pre className="font-mono text-[14px] leading-relaxed whitespace-pre-wrap">{receiptText(sale)}</pre>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button className="btn-outline" onClick={print}>Print</button>
        <a className="btn-outline" target="_blank" rel="noreferrer" href={`https://wa.me/${wa}?text=${encodeURIComponent(receiptText(sale))}`}>
          WhatsApp receipt
        </a>
        <button className="btn-primary" onClick={onDone}>New sale</button>
      </div>
    </div>
  );
}

