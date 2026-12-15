"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { sgDate } from "@/lib/format";
import { PetAvatar } from "@/components/PetAvatar";

type Due = {
  pet_id: string; pet_name: string; species: string; photo_url: string | null;
  customer_name: string | null; phone: string | null; last_groom: string; interval_weeks: number;
  due_on: string; last_reminded_at: string | null;
};

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lecuddles.vercel.app";
const nice = (d: string) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short" });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

function waNumber(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 8) return `65${digits}`;
  if (digits.length >= 10) return digits;
  return null;
}

function message(d: Due) {
  const first = (d.customer_name ?? "").split(" ")[0] || "there";
  const weeks = Math.max(1, Math.round(daysBetween(d.last_groom, sgDate(0)) / 7));
  return `Hi ${first}! It's been about ${weeks} week${weeks > 1 ? "s" : ""} since ${d.pet_name}'s last groom at Le Cuddles, so ${d.pet_name} is due for a freshen up. ` +
    `You can pick a time here: ${SITE}/book?pet=${d.pet_id}\n\nOr just reply with a day that suits you and we'll book it in. See you soon!`;
}

export function DueForGroom({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [ahead, setAhead] = useState(7);
  const [rows, setRows] = useState<Due[] | null>(null);
  const today = sgDate(0);

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("admin_due_for_groom", { p_days_ahead: ahead });
    if (error) onMessage(error.message);
    setRows((data ?? []) as Due[]);
  }, [sb, ahead, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function act(d: Due, action: "reminded" | "pause" | "interval", weeks?: number) {
    const { error } = await sb.rpc("admin_pet_reminder", { p_pet_id: d.pet_id, p_action: action, p_weeks: weeks ?? null });
    if (error) return onMessage(error.message);
    if (action === "pause") onMessage(`${d.pet_name} hidden from this list for 4 weeks.`);
    if (action === "interval") onMessage(`${d.pet_name} now due every ${weeks} weeks.`);
    load();
  }

  const weekAgo = sgDate(-7);
  const recent = (d: Due) => !!d.last_reminded_at && d.last_reminded_at.slice(0, 10) > weekAgo;
  const toDo = (rows ?? []).filter((d) => !recent(d));
  const done = (rows ?? []).filter((d) => recent(d));

  const card = (d: Due) => {
    const late = daysBetween(d.due_on, today);
    const wa = waNumber(d.phone);
    return (
      <div key={d.pet_id} className="card flex flex-wrap items-center gap-4 py-4">
        <PetAvatar pet={{ name: d.pet_name, photo_url: d.photo_url }} size={52} />
        <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
          <span className="font-semibold">{d.pet_name} · {d.customer_name ?? "No name"}</span>
          <span className="text-sm text-ink-soft">
            Last groom {nice(d.last_groom)} · every {d.interval_weeks} weeks
          </span>
          <span className={`text-sm font-semibold ${late > 0 ? "text-[#b91c1c]" : "text-teal"}`}>
            {late > 0 ? `${late} day${late > 1 ? "s" : ""} overdue` : late === 0 ? "Due today" : `Due ${nice(d.due_on)}`}
            {d.last_reminded_at && <span className="font-normal text-ink-soft"> · reminded {nice(d.last_reminded_at.slice(0, 10))}</span>}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {wa ? (
            <a
              className="btn-primary min-h-11 py-2 text-sm"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/${wa}?text=${encodeURIComponent(message(d))}`}
              onClick={() => act(d, "reminded")}
            >
              WhatsApp reminder
            </a>
          ) : (
            <span className="text-sm text-ink-soft">No mobile number</span>
          )}
          <select
            className="input w-auto py-2 text-sm"
            aria-label={`How often ${d.pet_name} is groomed`}
            value={d.interval_weeks}
            onChange={(e) => act(d, "interval", Number(e.target.value))}
          >
            {[2, 3, 4, 5, 6, 8, 10, 12, 16].map((w) => <option key={w} value={w}>Every {w} weeks</option>)}
          </select>
          <button className="text-sm text-ink-soft underline" onClick={() => act(d, "pause", 4)}>Not now</button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={ahead === 7 ? "pill-on" : "pill-off"} onClick={() => setAhead(7)}>Due this week</button>
        <button className={ahead === 30 ? "pill-on" : "pill-off"} onClick={() => setAhead(30)}>Next 30 days</button>
      </div>
      <p className="text-ink-soft">
        Pets whose last groom was a while ago and who have nothing booked. Tapping WhatsApp opens a ready-made message with a booking link. Check it and press send.
      </p>
      {rows === null && <p className="card text-ink-soft">Loading…</p>}
      {rows?.length === 0 && <p className="card text-ink-soft">Nobody is due. Everyone&apos;s either booked in or groomed recently.</p>}
      {toDo.map(card)}
      {done.length > 0 && (
        <>
          <h3 className="mt-2 text-xl">Reminded this week, not booked yet</h3>
          {done.map(card)}
        </>
      )}
    </div>
  );
}
