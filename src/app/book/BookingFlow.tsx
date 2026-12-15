"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";
import type { Pet, Service } from "@/lib/types";
import { money, priceFor, priceLabel, sgDate, sgTime, sizeLabel } from "@/lib/format";
import { PetForm } from "@/components/PetForm";
import { PetAvatar } from "@/components/PetAvatar";

type Slot = { starts_at: string; remaining: number };

export function BookingFlow() {
  const user = useUser();
  const sb = supabaseBrowser();
  const [services, setServices] = useState<Service[]>([]);
  const [surcharge, setSurcharge] = useState(500);
  const [pets, setPets] = useState<Pet[]>([]);
  const [addingPet, setAddingPet] = useState(false);
  const [petId, setPetId] = useState<string>("");
  const [serviceId, setServiceId] = useState<string>("");
  const [addons, setAddons] = useState<string[]>([]);
  const [transportId, setTransportId] = useState<string>("");
  const [day, setDay] = useState(sgDate(1));
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneId, setDoneId] = useState("");
  const [booked, setBooked] = useState<{ pet: string; service: string; at: string } | null>(null);

  useEffect(() => {
    sb.from("services")
      .select("id, slug, name, description, kind, category, species, is_from_price, weekend_surcharge, sort_order, service_prices(size, price_cents)")
      .eq("active", true)
      .order("sort_order")
      .then(({ data }) => setServices((data ?? []) as Service[]));
    sb.from("salon_settings").select("weekend_surcharge_cents").eq("id", 1).maybeSingle()
      .then(({ data }) => data && setSurcharge(data.weekend_surcharge_cents));
  }, [sb]);

  useEffect(() => {
    if (!user) return;
    sb.from("pets").select("*").eq("owner_id", user.id).order("created_at").then(({ data }) => {
      const list = (data ?? []) as Pet[];
      setPets(list);
      const wanted = new URLSearchParams(window.location.search).get("pet");
      if (list.length && !petId) setPetId(list.find((x) => x.id === wanted)?.id ?? list[0].id);
      if (!list.length) setAddingPet(true);
    });
  }, [user, sb]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSlots(null);
    setSlot("");
    sb.rpc("available_slots", { p_day: day }).then(({ data }) => setSlots((data ?? []) as Slot[]));
  }, [day, sb]);

  const pet = pets.find((p) => p.id === petId);
  const size = pet?.species === "dog" ? pet.size : null;
  const fits = (s: Service) => !s.species || s.species === pet?.species;
  const mains = services.filter((s) => s.kind === "main" && fits(s) && priceFor(s, size) !== null);
  const addonList = services.filter((s) => s.kind === "addon" && fits(s));
  const transports = services.filter((s) => s.kind === "transport");
  const main = mains.find((s) => s.id === serviceId);

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => sgDate(i)), []);
  const isWeekend = (d: string) => [0, 6].includes(new Date(`${d}T12:00:00+08:00`).getUTCDay());

  const lines: { label: string; cents: number }[] = [];
  if (main) {
    lines.push({ label: main.name + (size ? ` (${sizeLabel[size].toLowerCase()})` : ""), cents: priceFor(main, size)! });
    if (main.weekend_surcharge && isWeekend(day)) lines.push({ label: "Weekend surcharge", cents: surcharge });
  }
  addons.forEach((id) => {
    const a = services.find((s) => s.id === id);
    if (a) lines.push({ label: a.name, cents: priceFor(a, size) ?? 0 });
  });
  const tr = transports.find((t) => t.id === transportId);
  if (tr) lines.push({ label: tr.name, cents: priceFor(tr, size) ?? 0 });
  const total = lines.reduce((n, l) => n + l.cents, 0);
  const hasFrom = !!main?.is_from_price || addons.some((id) => services.find((s) => s.id === id)?.is_from_price);

  async function confirm() {
    setBusy(true);
    setError("");
    const { data, error } = await sb.rpc("create_booking", {
      p_pet_id: petId,
      p_service_id: serviceId,
      p_starts_at: slot,
      p_addon_ids: addons,
      p_transport_service_id: transportId || null,
      p_notes: notes || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setBooked({ pet: pet?.name ?? "", service: main?.name ?? "", at: slot });
    setDoneId(data as string);
  }

  if (user === undefined) return <div className="container-lc py-20 text-ink-soft">Loading…</div>;
  if (user === null) {
    return (
      <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
        <h1 className="text-4xl">Book a groom</h1>
        <p className="text-lg text-ink-soft">Log in or create a free account to book. You&apos;ll start earning Cuddle Points straight away.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/login?next=/book" className="btn-primary">Log in</Link>
          <Link href="/services" className="btn-outline">See prices first</Link>
        </div>
      </div>
    );
  }
  if (doneId && booked) {
    const date = new Date(booked.at).toLocaleDateString("en-SG", { timeZone: "Asia/Singapore", weekday: "long", day: "numeric", month: "long" });
    return (
      <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
        <h1 className="text-4xl">You&apos;re booked!</h1>
        <p className="text-lg text-ink-soft">
          {booked.pet}&apos;s {booked.service.toLowerCase()} is booked for {date} at {sgTime(booked.at)}. We&apos;ll confirm by WhatsApp.
        </p>
        <Link href="/account" className="btn-primary self-start">View my bookings</Link>
      </div>
    );
  }

  const section = "card flex flex-col gap-4";
  return (
    <div className="bg-mint">
      <div className="container-lc flex flex-wrap items-start gap-8 py-12">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <h1 className="text-5xl">Book a groom</h1>

          <div className={section}>
            <h2 className="text-2xl">1. Your pet</h2>
            {pets.length > 0 && !addingPet && (
              <div className="flex flex-wrap gap-2.5">
                {pets.map((p) => (
                  <button key={p.id} className={`${petId === p.id ? "pill-on" : "pill-off"} flex items-center gap-2 py-1.5 pl-1.5`} onClick={() => { setPetId(p.id); setServiceId(""); setAddons([]); }}>
                    <PetAvatar pet={p} size={32} />
                    {p.name} · {p.species === "dog" && p.size ? sizeLabel[p.size].toLowerCase() : p.species}
                  </button>
                ))}
                <button className="pill-off border-dashed" onClick={() => setAddingPet(true)}>Add a pet</button>
              </div>
            )}
            {addingPet && (
              <PetForm
                ownerId={user.id}
                onSaved={(p) => { setPets((prev) => [...prev, p]); setPetId(p.id); setAddingPet(false); }}
                onCancel={pets.length ? () => setAddingPet(false) : undefined}
              />
            )}
          </div>

          {pet && !addingPet && (
            <div className={section}>
              <h2 className="text-2xl">2. Service</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {mains.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setServiceId(s.id)}
                    className={`flex flex-col items-start gap-1 rounded-2xl border-2 p-4 text-left ${serviceId === s.id ? "border-teal bg-teal text-white" : "border-mint-line bg-white"}`}
                  >
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm">{priceLabel(s, size)}</span>
                  </button>
                ))}
              </div>
              <span className="mt-2 font-semibold">Add-ons</span>
              <div className="flex flex-wrap gap-2.5">
                {addonList.map((a) => {
                  const on = addons.includes(a.id);
                  return (
                    <button key={a.id} className={on ? "pill-on" : "pill-off"} onClick={() => setAddons((prev) => (on ? prev.filter((x) => x !== a.id) : [...prev, a.id]))}>
                      {a.name} {priceLabel(a, size)}
                    </button>
                  );
                })}
              </div>
              <span className="mt-2 font-semibold">Pet transport</span>
              <div className="flex flex-wrap gap-2.5">
                <button className={!transportId ? "pill-on" : "pill-off"} onClick={() => setTransportId("")}>No transport</button>
                {transports.map((t) => (
                  <button key={t.id} className={transportId === t.id ? "pill-on" : "pill-off"} onClick={() => setTransportId(t.id)}>
                    {t.name} {priceLabel(t, null)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {main && (
            <div className={section}>
              <h2 className="text-2xl">3. Date and time</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2.5">
                {days.map((d) => {
                  const dt = new Date(`${d}T12:00:00+08:00`);
                  return (
                    <button key={d} onClick={() => setDay(d)} className={`flex flex-col items-center rounded-2xl border-2 p-2.5 ${day === d ? "border-teal bg-teal text-white" : "border-mint-line bg-white"}`}>
                      <span className="text-xs">{dt.toLocaleDateString("en-SG", { weekday: "short", timeZone: "Asia/Singapore" })}</span>
                      <span className="font-display text-2xl">{dt.toLocaleDateString("en-SG", { day: "numeric", timeZone: "Asia/Singapore" })}</span>
                      <span className="text-xs">{dt.toLocaleDateString("en-SG", { month: "short", timeZone: "Asia/Singapore" })}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {slots === null && <span className="text-ink-soft">Checking times…</span>}
                {slots?.length === 0 && <span className="text-ink-soft">No times left on this day. Please pick another day.</span>}
                {slots?.map((s) => (
                  <button key={s.starts_at} className={slot === s.starts_at ? "pill-on" : "pill-off"} onClick={() => setSlot(s.starts_at)}>
                    {sgTime(s.starts_at)}
                  </button>
                ))}
              </div>
              <label className="label">Notes for the groomer (optional)<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. keep the ears long" /></label>
            </div>
          )}
        </div>

        <aside className="flex flex-[1_1_320px] flex-col gap-3.5 rounded-3xl border-2 border-teal-light bg-white p-6 lg:sticky lg:top-28">
          <h2 className="text-2xl">Your booking</h2>
          {pet && <span className="text-[15px] text-ink-soft">{pet.name}{slot ? ` · ${new Date(slot).toLocaleDateString("en-SG", { timeZone: "Asia/Singapore", weekday: "short", day: "numeric", month: "short" })}, ${sgTime(slot)}` : ""}</span>}
          {lines.length === 0 && <span className="text-[15px] text-ink-soft">Choose a service to see your estimate.</span>}
          {lines.map((l) => (
            <div key={l.label} className="flex justify-between gap-3 text-[15px]">
              <span>{l.label}</span>
              <span className="font-semibold">{money(l.cents)}</span>
            </div>
          ))}
          <div className="flex items-baseline justify-between border-t-2 border-mint-line pt-3.5">
            <span className="font-semibold">Estimated total</span>
            <span className="font-display text-3xl">{hasFrom ? "from " : ""}{money(total)}</span>
          </div>
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Final price is confirmed by your groomer after checking your pet&apos;s coat. You&apos;ll earn about {Math.floor(total / 100)} Cuddle Points.
          </p>
          {error && <p className="rounded-xl bg-mint p-3 text-sm text-[#9f1239]">{error}</p>}
          <button className="btn-primary" disabled={!pet || !main || !slot || busy} onClick={confirm}>
            {busy ? "Booking…" : "Confirm booking"}
          </button>
        </aside>
      </div>
    </div>
  );
}
