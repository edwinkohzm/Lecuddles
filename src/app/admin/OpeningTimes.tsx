"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { sgDate } from "@/lib/format";

type Settings = {
  slot_times: string[];
  capacity_per_slot: number;
  closed_weekdays: number[];
  booking_window_days: number;
  weekend_surcharge_cents: number;
  groom_interval_weeks: number;
};
type Closure = { day: string; reason: string | null };

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const label12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export function OpeningTimes({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [s, setS] = useState<Settings | null>(null);
  const [closures, setClosures] = useState<Closure[]>([]);
  const [newTime, setNewTime] = useState("");
  const [newDay, setNewDay] = useState("");
  const [newReason, setNewReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: st }, { data: cl }] = await Promise.all([
      sb.from("salon_settings").select("slot_times, capacity_per_slot, closed_weekdays, booking_window_days, weekend_surcharge_cents, groom_interval_weeks").eq("id", 1).single(),
      sb.from("closures").select("day, reason").gte("day", sgDate(0)).order("day"),
    ]);
    if (st) setS({ ...st, slot_times: (st.slot_times as string[]).map((t) => t.slice(0, 5)).sort() });
    setClosures((cl ?? []) as Closure[]);
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (!s) return <p className="card text-ink-soft">Loading…</p>;

  const update = (patch: Partial<Settings>) => setS({ ...s, ...patch });

  function addTime() {
    if (!newTime || s!.slot_times.includes(newTime)) return;
    update({ slot_times: [...s!.slot_times, newTime].sort() });
    setNewTime("");
  }

  async function save() {
    if (s!.slot_times.length === 0) return onMessage("Add at least one booking time.");
    setBusy(true);
    const { error } = await sb
      .from("salon_settings")
      .update({
        slot_times: s!.slot_times,
        capacity_per_slot: s!.capacity_per_slot,
        closed_weekdays: s!.closed_weekdays,
        booking_window_days: s!.booking_window_days,
        weekend_surcharge_cents: s!.weekend_surcharge_cents,
        groom_interval_weeks: s!.groom_interval_weeks,
      })
      .eq("id", 1);
    setBusy(false);
    onMessage(error ? error.message : "Opening times saved. Customers see the new times straight away.");
    load();
  }

  async function addClosure(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await sb.from("closures").upsert({ day: newDay, reason: newReason || null });
    onMessage(error ? error.message : "Day closed for bookings.");
    setNewDay("");
    setNewReason("");
    load();
  }

  async function removeClosure(day: string) {
    const { error } = await sb.from("closures").delete().eq("day", day);
    onMessage(error ? error.message : "Day reopened for bookings.");
    load();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="card flex flex-col gap-4">
        <h2 className="text-2xl">Days open</h2>
        <div className="flex flex-wrap gap-2.5">
          {DAYS.map((d, i) => {
            const open = !s.closed_weekdays.includes(i);
            return (
              <button
                key={d}
                className={open ? "pill-on" : "pill-off line-through"}
                aria-pressed={open}
                onClick={() =>
                  update({ closed_weekdays: open ? [...s.closed_weekdays, i] : s.closed_weekdays.filter((x) => x !== i) })
                }
              >
                {d}
              </button>
            );
          })}
        </div>
        <p className="text-sm text-ink-soft">Tap a day to open or close it every week.</p>
      </div>

      <div className="card flex flex-col gap-4">
        <h2 className="text-2xl">Booking times</h2>
        <div className="flex flex-wrap gap-2.5">
          {s.slot_times.map((t) => (
            <span key={t} className="pill-on flex items-center gap-2">
              {label12(t)}
              <button aria-label={`Remove ${label12(t)}`} className="rounded-full px-1.5 text-white/80 hover:text-white" onClick={() => update({ slot_times: s.slot_times.filter((x) => x !== t) })}>
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="label">Add a time<input type="time" step={900} className="input w-40" value={newTime} onChange={(e) => setNewTime(e.target.value)} /></label>
          <button className="btn-outline" onClick={addTime} disabled={!newTime}>Add time</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="label">
            Pets per time slot
            <input type="number" min={1} max={20} className="input" value={s.capacity_per_slot} onChange={(e) => update({ capacity_per_slot: Math.max(1, Number(e.target.value)) })} />
          </label>
          <label className="label">
            Bookable days ahead
            <input type="number" min={1} max={180} className="input" value={s.booking_window_days} onChange={(e) => update({ booking_window_days: Math.max(1, Number(e.target.value)) })} />
          </label>
          <label className="label">
            Remind customers after (weeks)
            <input type="number" min={1} max={26} className="input" value={s.groom_interval_weeks} onChange={(e) => update({ groom_interval_weeks: Math.min(26, Math.max(1, Number(e.target.value))) })} />
          </label>
          <label className="label">
            Weekend surcharge ($)
            <input type="number" min={0} step={1} className="input" value={s.weekend_surcharge_cents / 100} onChange={(e) => update({ weekend_surcharge_cents: Math.round(Number(e.target.value) * 100) })} />
          </label>
        </div>
        <p className="text-sm text-ink-soft">Changes only affect new bookings. Existing bookings keep their times.</p>
        <button className="btn-primary self-start" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save opening times"}</button>
      </div>

      <div className="card flex flex-col gap-4">
        <h2 className="text-2xl">Holidays and closed days</h2>
        <form onSubmit={addClosure} className="flex flex-wrap items-end gap-3">
          <label className="label">Date<input type="date" required min={sgDate(0)} className="input w-48" value={newDay} onChange={(e) => setNewDay(e.target.value)} /></label>
          <label className="label">Reason (optional)<input className="input w-56" value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="e.g. Chinese New Year" /></label>
          <button className="btn-outline">Close this day</button>
        </form>
        {closures.length === 0 && <p className="text-sm text-ink-soft">No upcoming closures.</p>}
        {closures.map((c) => (
          <div key={c.day} className="flex flex-wrap items-center justify-between gap-3 border-t border-mint pt-3">
            <span>
              <strong>{new Date(`${c.day}T12:00:00+08:00`).toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</strong>
              {c.reason ? ` · ${c.reason}` : ""}
            </span>
            <button className="text-sm font-semibold text-teal underline" onClick={() => removeClosure(c.day)}>Reopen</button>
          </div>
        ))}
      </div>
    </div>
  );
}
