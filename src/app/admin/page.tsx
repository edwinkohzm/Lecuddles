"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";
import { money, sgDate, sgTime, sizeLabel } from "@/lib/format";
import { PetAvatar, ageLabel, birthdayLabel } from "@/components/PetAvatar";
import { OpeningTimes } from "./OpeningTimes";
import { Customers } from "./Customers";
import { Approvals } from "./Approvals";
import { Accounts } from "./Accounts";
import { Products } from "./Products";
import { DueForGroom } from "./DueForGroom";
import { Team } from "./Team";
import { Pos } from "./Pos";

type Tab = "pos" | "bookings" | "due" | "customers" | "approvals" | "accounts" | "products" | "times" | "team" | "orders" | "rewards";
const TABS: { id: Tab; label: string; ownerOnly?: boolean }[] = [
  { id: "pos", label: "Point of sale" },
  { id: "bookings", label: "Bookings" },
  { id: "due", label: "Due for a groom" },
  { id: "customers", label: "Customers and points" },
  { id: "approvals", label: "Daily approvals", ownerOnly: true },
  { id: "accounts", label: "Accounts", ownerOnly: true },
  { id: "orders", label: "Shop orders" },
  { id: "rewards", label: "Reward codes" },
  { id: "products", label: "Products and prices", ownerOnly: true },
  { id: "times", label: "Opening times", ownerOnly: true },
  { id: "team", label: "Team", ownerOnly: true },
];

type AdminBooking = {
  id: string; starts_at: string; status: string; notes: string | null;
  estimated_total_cents: number; final_total_cents: number | null;
  pets: { name: string; species: string; size: "small" | "medium" | "large" | null; breed: string | null; is_anxious_or_aggressive: boolean; notes: string | null; photo_url: string | null; birthday: string | null } | null;
  profiles: { full_name: string | null; phone: string | null } | null;
  service: { name: string } | null;
  transport: { name: string } | null;
  booking_addons: { services: { name: string } | null }[];
};
type AdminOrder = {
  id: string; created_at: string; status: string; payment_method: string | null; fulfilment: string; delivery_address: string | null; total_cents: number;
  profiles: { full_name: string | null; phone: string | null } | null;
  order_items: { quantity: number; products: { name: string } | null }[];
};

const BOOKING_STATUSES = ["pending", "confirmed", "completed", "cancelled", "no_show"];
const ORDER_STATUSES = ["pending", "paid", "fulfilled", "cancelled"];

export default function AdminPage() {
  const user = useUser();
  const sb = supabaseBrowser();
  const [role, setRole] = useState<string | null | undefined>(undefined);
  const isAdmin = role === "staff" || role === "owner";
  const isOwner = role === "owner";
  const [tab, setTab] = useState<Tab>("bookings");
  const [chargeId, setChargeId] = useState<string | null>(null);
  const [day, setDay] = useState(sgDate(0));
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!user) return;
    sb.rpc("my_role").then(({ data }: { data: string | null }) => setRole(data ?? null));
  }, [user, sb]);

  const loadBookings = useCallback(async () => {
    const start = new Date(`${day}T00:00:00+08:00`).toISOString();
    const end = new Date(`${day}T23:59:59+08:00`).toISOString();
    const { data, error } = await sb
      .from("bookings")
      .select(
        "id, starts_at, status, notes, estimated_total_cents, final_total_cents, pets(name, species, size, breed, is_anxious_or_aggressive, notes, photo_url, birthday), profiles(full_name, phone), service:services!bookings_service_id_fkey(name), transport:services!bookings_transport_service_id_fkey(name), booking_addons(services(name))",
      )
      .gte("starts_at", start)
      .lte("starts_at", end)
      .order("starts_at");
    if (error) setMsg(error.message);
    setBookings((data ?? []) as unknown as AdminBooking[]);
  }, [day, sb]);

  const loadOrders = useCallback(async () => {
    const { data, error } = await sb
      .from("orders")
      .select("id, created_at, status, payment_method, fulfilment, delivery_address, total_cents, profiles(full_name, phone), order_items(quantity, products(name))")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) setMsg(error.message);
    setOrders((data ?? []) as unknown as AdminOrder[]);
  }, [sb]);

  useEffect(() => {
    if (!isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (tab === "bookings") loadBookings();
    if (tab === "orders") loadOrders();
  }, [isAdmin, tab, loadBookings, loadOrders]);

  async function updateBooking(id: string, status: string, finalDollars: string) {
    const final = finalDollars.trim() ? Math.round(parseFloat(finalDollars) * 100) : null;
    const { error } = await sb.from("bookings").update({ status, final_total_cents: final }).eq("id", id);
    setMsg(error ? error.message : status === "completed" ? "Saved. Points added to the customer." : "Saved.");
    loadBookings();
  }

  async function updateOrder(id: string, change: { status?: string; payment_method?: string | null }) {
    const { error } = await sb.from("orders").update(change).eq("id", id);
    setMsg(error ? error.message : "Order updated.");
    loadOrders();
  }

  async function markCodeUsed(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await sb
      .from("reward_redemptions")
      .update({ used_at: new Date().toISOString() })
      .eq("code", code.trim().toUpperCase())
      .is("used_at", null)
      .select("code, rewards(name)");
    if (error) return setMsg(error.message);
    const row = data?.[0] as unknown as { code: string; rewards: { name: string } | null } | undefined;
    setMsg(row ? `Code ${row.code} used: ${row.rewards?.name}.` : "Code not found or already used.");
    setCode("");
  }

  if (user === undefined || (user && role === undefined)) return <div className="container-lc py-20 text-ink-soft">Loading…</div>;
  if (!user || !isAdmin) {
    return (
      <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
        <h1 className="text-4xl">Salon admin</h1>
        <p className="text-ink-soft">This page is for Le Cuddles staff only.</p>
        <Link href={user ? "/account" : "/login?next=/admin"} className="btn-primary self-start">{user ? "Back to my account" : "Log in"}</Link>
      </div>
    );
  }

  return (
    <div className="bg-mint">
      <div className="container-lc flex flex-col gap-6 py-12">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-5xl">Salon admin</h1>
          <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-teal">{isOwner ? "Owner" : "Staff"}</span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {TABS.filter((t) => isOwner || !t.ownerOnly).map(({ id: t, label }) => (
            <button key={t} className={tab === t ? "pill-on" : "pill-off"} onClick={() => { setTab(t); setMsg(""); }}>
              {label}
            </button>
          ))}
        </div>
        {msg && <p className="rounded-2xl bg-white p-4 font-medium">{msg}</p>}

        {tab === "bookings" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <button className="btn-outline" aria-label="Previous day" onClick={() => setDay(shiftDay(day, -1))}>‹</button>
              <label className="label">Day<input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></label>
              <button className="btn-outline" aria-label="Next day" onClick={() => setDay(shiftDay(day, 1))}>›</button>
              <button className="btn-outline" onClick={() => setDay(sgDate(0))}>Today</button>
              <span className="pb-3 font-semibold">{new Date(`${day}T12:00:00+08:00`).toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long" })} · {bookings.filter((b) => !["cancelled", "no_show"].includes(b.status)).length} booked</span>
            </div>
            {bookings.length === 0 && <p className="card text-ink-soft">No bookings on this day.</p>}
            {bookings.map((b) => (
              <BookingRow key={b.id} b={b} onSave={updateBooking} onCharge={(id) => { setChargeId(id); setTab("pos"); setMsg(""); }} />
            ))}
          </div>
        )}

        {tab === "pos" && <Pos onMessage={setMsg} isOwner={isOwner} startBookingId={chargeId} onStarted={() => setChargeId(null)} />}

        {tab === "customers" && <Customers onMessage={setMsg} isOwner={isOwner} />}

        {isOwner && tab === "approvals" && <Approvals onMessage={setMsg} />}
        {isOwner && tab === "accounts" && <Accounts onMessage={setMsg} />}
        {isOwner && tab === "products" && <Products onMessage={setMsg} />}
        {tab === "due" && <DueForGroom onMessage={setMsg} />}

        {isOwner && tab === "times" && <OpeningTimes onMessage={setMsg} />}

        {isOwner && tab === "team" && <Team onMessage={setMsg} myId={user.id} />}

        {tab === "orders" && (
          <div className="flex flex-col gap-4">
            {orders.length === 0 && <p className="card text-ink-soft">No orders yet.</p>}
            {orders.map((o) => (
              <div key={o.id} className="card flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold">{o.id.slice(0, 8).toUpperCase()} · {money(o.total_cents)}</span>
                  <span className="text-sm text-ink-soft">{o.profiles?.full_name} · {o.profiles?.phone} · {new Date(o.created_at).toLocaleDateString("en-SG")}</span>
                  <span className="text-sm">{o.order_items.map((i) => `${i.quantity} × ${i.products?.name}`).join(", ")}</span>
                  <span className="text-sm text-ink-soft">{o.fulfilment === "collect" ? "Collect at next groom" : `Deliver to: ${o.delivery_address}`}</span>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <select className="input w-auto" value={o.status} onChange={(e) => updateOrder(o.id, { status: e.target.value })} aria-label="Order status">
                    {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <select className="input w-auto" value={o.payment_method ?? ""} onChange={(e) => updateOrder(o.id, { payment_method: e.target.value || null })} aria-label="Paid by">
                    <option value="">Paid by…</option>
                    <option value="cash">Cash</option>
                    <option value="paynow">PayNow</option>
                  </select>
                  {(o.status === "paid" || o.status === "fulfilled") && !o.payment_method && (
                    <span className="text-sm font-semibold text-[#92400e]">Choose how it was paid, for the accounts</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "rewards" && (
          <form onSubmit={markCodeUsed} className="card flex max-w-md flex-col gap-3">
            <h2 className="text-2xl">Use a reward code</h2>
            <label className="label">Code from the customer<input className="input font-mono uppercase" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
            <button className="btn-primary">Mark as used</button>
          </form>
        )}
      </div>
    </div>
  );
}

function BookingRow({ b, onSave, onCharge }: { b: AdminBooking; onSave: (id: string, status: string, final: string) => void; onCharge: (id: string) => void }) {
  const [status, setStatus] = useState(b.status);
  const [final, setFinal] = useState(b.final_total_cents != null ? String(b.final_total_cents / 100) : "");
  const extras = [...b.booking_addons.map((a) => a.services?.name), b.transport?.name].filter(Boolean).join(", ");
  return (
    <div className="card flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <span className="flex items-center gap-3">
          {b.pets && <PetAvatar pet={b.pets} size={44} />}
          <span className="font-display text-2xl">{sgTime(b.starts_at)} · {b.pets?.name}</span>
        </span>
        {b.pets?.birthday && <span className="text-sm text-teal">Birthday {birthdayLabel(b.pets.birthday)} · {ageLabel(b.pets.birthday)}</span>}
        <span className="text-[15px]">
          {b.service?.name}{extras ? ` + ${extras}` : ""} · est. {money(b.estimated_total_cents)}
        </span>
        <span className="text-sm text-ink-soft">
          {[b.pets?.breed, b.pets?.size ? sizeLabel[b.pets.size] : b.pets?.species].filter(Boolean).join(" · ")}
          {b.pets?.notes ? ` · ${b.pets.notes}` : ""}
        </span>
        {b.pets?.is_anxious_or_aggressive && <span className="self-start rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-semibold text-[#92400e]">Anxious or aggressive</span>}
        <span className="text-sm text-ink-soft">{b.profiles?.full_name} · {b.profiles?.phone}</span>
        {b.notes && <span className="text-sm">Note: {b.notes}</span>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="label">Status
          <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            {BOOKING_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="label">Final price ($)
          <input className="input w-28" inputMode="decimal" value={final} onChange={(e) => setFinal(e.target.value)} placeholder={String(b.estimated_total_cents / 100)} />
        </label>
        <button
          className="btn-outline min-h-12"
          onClick={() => {
            if (status === "completed" && b.status !== "completed" &&
              !confirm("Completing here skips the till, so this groom won't appear in the day's takings or the accounts. Use \"Charge at counter\" instead unless it was already paid. Complete anyway?")) return;
            onSave(b.id, status, final);
          }}
        >Save</button>
      </div>
      <div className="flex w-full flex-wrap gap-2.5 border-t border-mint pt-3">
        {(b.status === "pending" || b.status === "confirmed") && (
          <button className="btn-primary min-h-11 py-2" onClick={() => onCharge(b.id)}>Charge at counter</button>
        )}
        {waNumber(b.profiles?.phone) && (
          <a className="pill-off" target="_blank" rel="noreferrer" href={`https://wa.me/${waNumber(b.profiles?.phone)}?text=${encodeURIComponent(customerMessage(b))}`}>
            WhatsApp customer to confirm
          </a>
        )}
        <a className="pill-off" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(groomerMessage(b))}`}>
          Send to groomer
        </a>
      </div>
    </div>
  );
}

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() + by);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(d);
}

/** Singapore numbers: 8 digits become 65XXXXXXXX. Returns null if it doesn't look like a phone number. */
function waNumber(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 8) return `65${digits}`;
  if (digits.length >= 10) return digits;
  return null;
}

function whenText(b: AdminBooking) {
  const date = new Date(b.starts_at).toLocaleDateString("en-SG", { timeZone: "Asia/Singapore", weekday: "long", day: "numeric", month: "long" });
  return `${date} at ${sgTime(b.starts_at)}`;
}

function extrasText(b: AdminBooking) {
  return [...b.booking_addons.map((a) => a.services?.name), b.transport?.name].filter(Boolean).join(", ");
}

function customerMessage(b: AdminBooking) {
  const first = b.profiles?.full_name?.split(" ")[0] ?? "there";
  return `Hi ${first}, this is Le Cuddles. We've received ${b.pets?.name}'s booking for ${b.service?.name?.toLowerCase()} on ${whenText(b)}${extrasText(b) ? ` (with ${extrasText(b).toLowerCase()})` : ""}. Estimated total ${money(b.estimated_total_cents)}, final price confirmed on the day. Reply YES to confirm, or let us know if you need to change anything.`;
}

function groomerMessage(b: AdminBooking) {
  const pet = b.pets;
  return [
    `New booking: ${whenText(b)}`,
    `Pet: ${pet?.name} (${[pet?.breed, pet?.size ? sizeLabel[pet.size] : pet?.species].filter(Boolean).join(", ")})`,
    `Service: ${b.service?.name}${extrasText(b) ? ` + ${extrasText(b)}` : ""}`,
    pet?.is_anxious_or_aggressive ? "Note: anxious or aggressive with strangers" : null,
    pet?.notes ? `Pet notes: ${pet.notes}` : null,
    b.notes ? `Customer notes: ${b.notes}` : null,
    `Owner: ${b.profiles?.full_name ?? ""} ${b.profiles?.phone ?? ""}`.trim(),
    `Estimate: ${money(b.estimated_total_cents)}`,
  ]
    .filter(Boolean)
    .join("\n");
}
