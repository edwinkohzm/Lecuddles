"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money, sgDate } from "@/lib/format";

type Tx = {
  id: string; created_at: string; status: "approved" | "pending" | "rejected"; reason: string; delta: number;
  amount_cents: number | null; note: string | null; customer_name: string | null; customer_phone: string | null;
  staff_name: string | null; reviewed_by_name: string | null;
};
type PendingDay = { day: string; pending: number };

const kind: Record<string, string> = {
  booking: "Groom",
  order: "Online shop",
  in_store: "In-store sale",
  referral: "Referral bonus",
  adjustment: "Points correction",
};
const badge: Record<Tx["status"], string> = {
  pending: "bg-[#fef3c7] text-[#92400e]",
  approved: "bg-mint text-teal",
  rejected: "bg-[#f3f4f6] text-[#4b5563] line-through",
};

const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00+08:00`).toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short" });

export function Approvals({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [day, setDay] = useState(sgDate(0));
  const [rows, setRows] = useState<Tx[] | null>(null);
  const [pendingDays, setPendingDays] = useState<PendingDay[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: pd }] = await Promise.all([
      sb.rpc("owner_day_transactions", { p_day: day }),
      sb.rpc("owner_pending_days"),
    ]);
    if (error) onMessage(error.message);
    setRows((data ?? []) as Tx[]);
    setPendingDays((pd ?? []) as PendingDay[]);
    setPicked([]);
  }, [sb, day, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function review(ids: string[], approve: boolean) {
    if (!ids.length) return;
    setBusy(true);
    const { data, error } = await sb.rpc("owner_review", { p_ids: ids, p_approve: approve });
    setBusy(false);
    onMessage(error ? error.message : `${data} ${data === 1 ? "entry" : "entries"} ${approve ? "approved. Points are now in the customers' accounts." : "rejected. No points given."}`);
    load();
  }

  const live = (rows ?? []).filter((r) => r.status !== "rejected");
  const sum = (reason: string) => live.filter((r) => r.reason === reason).reduce((n, r) => n + (r.amount_cents ?? 0), 0);
  const count = (reason: string) => live.filter((r) => r.reason === reason).length;
  const pending = (rows ?? []).filter((r) => r.status === "pending");
  const pendingPoints = pending.reduce((n, r) => n + r.delta, 0);

  return (
    <div className="flex flex-col gap-6">
      {pendingDays.length > 0 && (
        <div className="card flex flex-col gap-3 border-[#fcd34d] bg-[#fffbeb]">
          <span className="font-semibold">Waiting for your approval</span>
          <div className="flex flex-wrap gap-2.5">
            {pendingDays.map((d) => (
              <button key={d.day} className={d.day === day ? "pill-on" : "pill-off"} onClick={() => setDay(d.day)}>
                {dayLabel(d.day)} · {d.pending}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="label">Day<input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <button className="btn-outline" onClick={() => setDay(sgDate(0))}>Today</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { t: "Grooms completed", v: money(sum("booking")), s: `${count("booking")} grooms` },
          { t: "In-store sales", v: money(sum("in_store")), s: `${count("in_store")} sales` },
          { t: "Online shop", v: money(sum("order")), s: `${count("order")} orders paid` },
          { t: "Points to approve", v: String(pendingPoints), s: `${pending.length} entries` },
        ].map((c) => (
          <div key={c.t} className="card flex flex-col gap-1">
            <span className="text-sm font-semibold text-ink-soft">{c.t}</span>
            <span className="font-display text-3xl">{c.v}</span>
            <span className="text-sm text-ink-soft">{c.s}</span>
          </div>
        ))}
      </div>

      <div className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">{dayLabel(day)}</h2>
          <div className="flex flex-wrap gap-2.5">
            <button className="btn-primary min-h-11 py-2 text-sm" disabled={busy || !pending.length} onClick={() => review(pending.map((p) => p.id), true)}>
              Approve all ({pending.length})
            </button>
            <button className="btn-outline min-h-11 py-2 text-sm" disabled={busy || !picked.length} onClick={() => review(picked, true)}>
              Approve selected
            </button>
            <button className="btn-outline min-h-11 py-2 text-sm" disabled={busy || !picked.length} onClick={() => review(picked, false)}>
              Reject selected
            </button>
          </div>
        </div>
        {rows === null && <p className="text-ink-soft">Loading…</p>}
        {rows?.length === 0 && <p className="text-ink-soft">Nothing recorded on this day.</p>}
        {rows && rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-0 text-[15px]">
              <thead>
                <tr>
                  {["", "Time", "Type", "Customer", "Details", "Amount", "Points", "By", "Status"].map((h, i) => (
                    <th key={i} scope="col" className="border-b-2 border-mint-line px-2 py-2.5 text-left text-sm text-ink-soft">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="border-b border-mint px-2 py-3">
                      {r.status === "pending" && (
                        <input
                          type="checkbox"
                          aria-label="Select entry"
                          className="h-5 w-5 accent-teal"
                          checked={picked.includes(r.id)}
                          onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))}
                        />
                      )}
                    </td>
                    <td className="border-b border-mint px-2 py-3 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleTimeString("en-SG", { timeZone: "Asia/Singapore", hour: "numeric", minute: "2-digit" })}
                    </td>
                    <td className="border-b border-mint px-2 py-3">{kind[r.reason] ?? r.reason}</td>
                    <td className="border-b border-mint px-2 py-3">
                      <span className="font-semibold">{r.customer_name ?? "Customer"}</span>
                      {r.customer_phone && <span className="block text-sm text-ink-soft">{r.customer_phone}</span>}
                    </td>
                    <td className="border-b border-mint px-2 py-3 text-sm text-ink-soft">{r.note}</td>
                    <td className="border-b border-mint px-2 py-3 whitespace-nowrap">{r.amount_cents != null ? money(r.amount_cents) : ""}</td>
                    <td className={`border-b border-mint px-2 py-3 font-semibold ${r.delta < 0 ? "text-ink-soft" : "text-teal"}`}>{r.delta > 0 ? "+" : ""}{r.delta}</td>
                    <td className="border-b border-mint px-2 py-3 text-sm">{r.staff_name ?? "Website"}</td>
                    <td className="border-b border-mint px-2 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge[r.status]}`}>{r.status}</span>
                      {r.status === "pending" && (
                        <span className="mt-1 flex gap-2 text-sm">
                          <button className="font-semibold text-teal underline" onClick={() => review([r.id], true)}>Approve</button>
                          <button className="text-ink-soft underline" onClick={() => review([r.id], false)}>Reject</button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-ink-soft">
          Points from staff wait here until you approve them. Customers see them as &quot;pending&quot; and can&apos;t spend them yet. Entries you make yourself are approved automatically.
        </p>
      </div>
    </div>
  );
}
