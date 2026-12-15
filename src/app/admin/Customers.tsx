"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Customer = { id: string; full_name: string | null; phone: string | null; email: string; points: number; pets: string | null; created_at: string };
type LedgerRow = { id: string; delta: number; reason: string; note: string | null; created_at: string; status: string };

const reasonLabel: Record<string, string> = {
  booking: "Groom",
  order: "Online shop",
  in_store: "In store",
  redeem: "Reward",
  referral: "Referral",
  adjustment: "Adjustment",
};

export function Customers({ onMessage, isOwner }: { onMessage: (m: string) => void; isOwner: boolean }) {
  const sb = supabaseBrowser();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[] | null>(null);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [adjust, setAdjust] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [ppd, setPpd] = useState(1);
  const [busy, setBusy] = useState(false);

  const search = useCallback(
    async (q: string) => {
      const { data, error } = await sb.rpc("admin_search_customers", { p_query: q });
      if (error) return onMessage(error.message);
      setResults((data ?? []) as Customer[]);
    },
    [sb, onMessage],
  );

  const loadLedger = useCallback(
    async (id: string) => {
      const { data } = await sb.from("loyalty_ledger").select("id, delta, reason, note, created_at, status").eq("customer_id", id).order("created_at", { ascending: false }).limit(20);
      setLedger((data ?? []) as LedgerRow[]);
    },
    [sb],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    search("");
    sb.from("loyalty_settings").select("points_per_dollar").eq("id", 1).maybeSingle().then(({ data }: { data: { points_per_dollar: number } | null }) => data && setPpd(data.points_per_dollar));
  }, [search, sb]);

  async function refreshSelected(id: string) {
    const { data } = await sb.rpc("admin_search_customers", { p_query: "" });
    const fresh = ((data ?? []) as Customer[]).find((c) => c.id === id);
    if (fresh) setSelected(fresh);
    loadLedger(id);
    search(query);
  }

  function pick(c: Customer) {
    setSelected(c);
    setAmount("");
    setNote("");
    setAdjust("");
    setAdjustNote("");
    loadLedger(c.id);
  }

  const amountCents = Math.round(parseFloat(amount || "0") * 100);
  const preview = Math.floor(amountCents / 100) * ppd;

  async function addStore(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    const { data, error } = await sb.rpc("admin_add_store_points", { p_customer_id: selected.id, p_amount_cents: amountCents, p_note: note || null });
    setBusy(false);
    if (error) return onMessage(error.message);
    onMessage(isOwner ? `Added ${data} points to ${selected.full_name ?? selected.email}.` : `Recorded ${data} points for ${selected.full_name ?? selected.email}. They show as pending until the owner approves.`);
    setAmount("");
    setNote("");
    refreshSelected(selected.id);
  }

  async function addAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    const { error } = await sb.rpc("admin_adjust_points", { p_customer_id: selected.id, p_points: parseInt(adjust, 10), p_note: adjustNote });
    setBusy(false);
    if (error) return onMessage(error.message);
    onMessage(isOwner ? "Points adjusted." : "Correction recorded. It waits for the owner to approve.");
    setAdjust("");
    setAdjustNote("");
    refreshSelected(selected.id);
  }

  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
        <form className="card flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); search(query); }}>
          <label className="label">
            Search customers
            <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, phone, email or pet name" />
          </label>
          <button className="btn-primary self-start">Search</button>
        </form>
        <div className="card flex flex-col divide-y divide-mint p-3">
          {results === null && <p className="p-3 text-ink-soft">Loading…</p>}
          {results?.length === 0 && <p className="p-3 text-ink-soft">No customers found.</p>}
          {results?.map((c) => (
            <button key={c.id} onClick={() => pick(c)} className={`flex items-center justify-between gap-3 rounded-2xl p-3 text-left ${selected?.id === c.id ? "bg-mint" : "hover:bg-mint/60"}`}>
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{c.full_name || c.email}</span>
                <span className="truncate text-sm text-ink-soft">{[c.phone, c.pets].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="shrink-0 rounded-full bg-mint px-3 py-1 text-sm font-semibold text-teal">{c.points} pts</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-[2_1_420px] flex-col gap-4">
        {!selected ? (
          <p className="card text-ink-soft">Pick a customer to add points from an in-store purchase.</p>
        ) : (
          <>
            <div className="card flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col">
                <span className="font-display text-2xl">{selected.full_name || "No name"}</span>
                <span className="text-sm text-ink-soft">{[selected.phone, selected.email].filter(Boolean).join(" · ")}</span>
                {selected.pets && <span className="text-sm">Pets: {selected.pets}</span>}
              </div>
              <div className="flex flex-col items-end">
                <span className="font-display text-4xl text-teal">{selected.points}</span>
                <span className="text-sm text-ink-soft">Cuddle Points</span>
              </div>
            </div>

            <form onSubmit={addStore} className="card flex flex-col gap-3">
              <h2 className="text-2xl">Record an in-store purchase</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="label">Amount spent ($)<input className="input" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 45.90" /></label>
                <label className="label">What they bought (optional)<input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. shampoo, treats" /></label>
              </div>
              <p className="text-sm text-ink-soft">{amountCents > 0 ? `This adds ${preview} points (${ppd} per whole dollar).` : `Customers earn ${ppd} point per whole dollar spent.`}</p>
              <button className="btn-primary self-start" disabled={busy || preview <= 0}>Add points</button>
            </form>

            <form onSubmit={addAdjust} className="card flex flex-col gap-3">
              <h2 className="text-xl">Correct points</h2>
              <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                <label className="label">Points (+ or −)<input className="input" inputMode="numeric" required value={adjust} onChange={(e) => setAdjust(e.target.value)} placeholder="e.g. -20" /></label>
                <label className="label">Reason<input className="input" required value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="e.g. entered wrong amount" /></label>
              </div>
              <button className="btn-outline self-start" disabled={busy}>Save correction</button>
            </form>

            <div className="card flex flex-col gap-2">
              <h2 className="text-xl">Points history</h2>
              {ledger.length === 0 && <p className="text-sm text-ink-soft">No points yet.</p>}
              {ledger.map((l) => (
                <div key={l.id} className="flex justify-between gap-3 border-t border-mint pt-2 text-[15px]">
                  <span>
                    {new Date(l.created_at).toLocaleDateString("en-SG", { day: "numeric", month: "short" })} · {reasonLabel[l.reason] ?? l.reason}
                    {l.note && l.reason !== "referral" ? ` · ${l.note}` : ""}
                  </span>
                  <span className="flex items-center gap-2">
                    {l.status !== "approved" && <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-xs font-semibold text-[#92400e]">{l.status}</span>}
                    <strong className={l.status === "rejected" ? "text-ink-soft line-through" : l.delta < 0 ? "text-ink-soft" : "text-teal"}>{l.delta > 0 ? "+" : ""}{l.delta}</strong>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
