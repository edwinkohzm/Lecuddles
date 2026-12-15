"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money, sgDate, sgTime } from "@/lib/format";
import { ViewProof } from "./PaymentProof";

type Tx = {
  id: string; created_at: string; status: "approved" | "pending" | "rejected"; reason: string; delta: number;
  amount_cents: number | null; note: string | null; customer_name: string | null; customer_phone: string | null;
  staff_name: string | null; reviewed_by_name: string | null;
};
type PendingDay = { day: string; pending: number };
type Close = {
  day: string; sales_count: number; expected_cash_cents: number; counted_cash_cents: number; paynow_cents: number;
  notes: string | null; status: string; closed_at: string;
};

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
  const [close, setClose] = useState<Close | null>(null);
  const [pendingCloses, setPendingCloses] = useState<string[]>([]);
  const [posTotal, setPosTotal] = useState(0);
  const [paynowSales, setPaynowSales] = useState<{ id: string; receipt_no: number; created_at: string; total_cents: number; paynow_ref: string | null; paynow_proof_path: string | null }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: pd }, { data: cl }, { data: pc }, { data: tot }] = await Promise.all([
      sb.rpc("owner_day_transactions", { p_day: day }),
      sb.rpc("owner_pending_days"),
      sb.from("day_closes").select("day, sales_count, expected_cash_cents, counted_cash_cents, paynow_cents, notes, status, closed_at").eq("day", day).maybeSingle(),
      sb.from("day_closes").select("day").eq("status", "pending").order("day", { ascending: false }),
      sb.rpc("pos_day_totals", { p_day: day }),
    ]);
    const { data: pn } = await sb
      .from("sales")
      .select("id, receipt_no, created_at, total_cents, paynow_ref, paynow_proof_path")
      .eq("payment_method", "paynow").eq("status", "completed")
      .gte("created_at", new Date(`${day}T00:00:00+08:00`).toISOString())
      .lte("created_at", new Date(`${day}T23:59:59+08:00`).toISOString())
      .order("created_at");
    setPaynowSales(pn ?? []);
    setClose((cl ?? null) as Close | null);
    setPendingCloses(((pc ?? []) as { day: string }[]).map((x) => x.day));
    setPosTotal(tot?.[0]?.total_cents ?? 0);
    if (error) onMessage(error.message);
    setRows((data ?? []) as Tx[]);
    setPendingDays((pd ?? []) as PendingDay[]);
    setPicked([]);
  }, [sb, day, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function approveClose() {
    const { error } = await sb.rpc("owner_approve_close", { p_day: day });
    onMessage(error ? error.message : "Day closing approved.");
    load();
  }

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
      {pendingCloses.length > 0 && (
        <div className="card flex flex-col gap-3 border-[#fcd34d] bg-[#fffbeb]">
          <span className="font-semibold">Day closings to approve</span>
          <div className="flex flex-wrap gap-2.5">
            {pendingCloses.map((d) => (
              <button key={d} className={d === day ? "pill-on" : "pill-off"} onClick={() => setDay(d)}>{dayLabel(d)}</button>
            ))}
          </div>
        </div>
      )}

      {pendingDays.length > 0 && (
        <div className="card flex flex-col gap-3 border-[#fcd34d] bg-[#fffbeb]">
          <span className="font-semibold">Points waiting for your approval</span>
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
          { t: "Counter sales (POS)", v: money(posTotal), s: close ? `${close.sales_count} sales` : "Day not closed yet" },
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
        <h2 className="text-2xl">Day closing</h2>
        {!close ? (
          <p className="text-ink-soft">Staff haven&apos;t closed this day yet (POS, Close the day).</p>
        ) : (
          <>
            <div className="grid gap-2 text-[15px] sm:grid-cols-4">
              <span>Sales: <strong>{close.sales_count}</strong></span>
              <span>PayNow: <strong>{money(close.paynow_cents)}</strong></span>
              <span>Cash expected: <strong>{money(close.expected_cash_cents)}</strong></span>
              <span>Cash counted: <strong>{money(close.counted_cash_cents)}</strong></span>
            </div>
            {close.counted_cash_cents !== close.expected_cash_cents ? (
              <p className="font-semibold text-[#9f1239]">
                Cash is {close.counted_cash_cents > close.expected_cash_cents ? "over" : "short"} by {money(Math.abs(close.counted_cash_cents - close.expected_cash_cents))}
              </p>
            ) : (
              <p className="font-semibold text-teal">Cash matches the sales.</p>
            )}
            {close.notes && <p className="text-sm">Staff note: {close.notes}</p>}
            {posTotal !== close.expected_cash_cents + close.paynow_cents && (
              <p className="text-sm text-[#92400e]">Sales have changed since staff closed the day (for example a void). Ask staff to close it again.</p>
            )}
            {paynowSales.length > 0 && (
              <div className="flex flex-col gap-1.5 rounded-2xl bg-mint p-3">
                <span className="text-sm font-semibold">PayNow sales: check them against the bank statement</span>
                {paynowSales.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                    <span>#{s.receipt_no} · {sgTime(s.created_at)} · {money(s.total_cents)}{s.paynow_ref ? ` · ref ${s.paynow_ref}` : ""}</span>
                    {s.paynow_proof_path ? <ViewProof path={s.paynow_proof_path} /> : <span className="text-sm font-semibold text-[#92400e]">No photo</span>}
                  </div>
                ))}
              </div>
            )}
            {close.status === "approved" ? (
              <span className="self-start rounded-full bg-mint px-3 py-1 text-sm font-semibold text-teal">Approved</span>
            ) : (
              <button className="btn-primary self-start" onClick={approveClose}>Approve day closing</button>
            )}
          </>
        )}
      </div>

      <div className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">Points · {dayLabel(day)}</h2>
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
