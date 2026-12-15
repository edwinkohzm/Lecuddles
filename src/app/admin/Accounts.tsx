"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { money, sgDate } from "@/lib/format";
import { resizeImage } from "@/lib/image";
import { ViewProof } from "./PaymentProof";

type Row = {
  id: string; source: "sale" | "order" | "expense"; ref: string; occurred_at: string; day: string;
  party: string; description: string | null; category: string; method: string;
  services_cents: number; products_cents: number; other_cents: number; discount_cents: number;
  amount_cents: number; status: string; counted: boolean; proof_path: string | null;
};

const CATEGORIES = [
  "Grooming supplies", "Stock for resale", "Rent", "Utilities", "Salaries and CPF",
  "Equipment", "Marketing", "Transport", "Repairs", "Software and fees", "Other",
];
const METHODS: Record<string, string> = {
  cash: "Cash", paynow: "PayNow", bank_transfer: "Bank transfer", card: "Card", giro: "GIRO", unrecorded: "Not recorded",
};
const SOURCE: Record<Row["source"], string> = { sale: "Counter sale", order: "Online shop", expense: "Expense" };

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
function monthEnd(d: string) {
  const [y, m] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${d.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}
function shiftMonth(d: string, n: number) {
  const [y, m] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00+08:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
const monthLabel = (ym: string) =>
  new Date(`${ym}-15T12:00:00+08:00`).toLocaleDateString("en-SG", { month: "short", year: "numeric" });
const dollars = (c: number) => (c / 100).toFixed(2);

function csvCell(v: string | number) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function Accounts({ onMessage }: { onMessage: (m: string) => void }) {
  const sb = supabaseBrowser();
  const today = sgDate(0);
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(monthEnd(today));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [view, setView] = useState<"all" | "income" | "expense">("all");
  const [showVoided, setShowVoided] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("owner_transactions", { p_from: from, p_to: to });
    if (error) onMessage(error.message);
    setRows((data ?? []) as Row[]);
  }, [sb, from, to, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const t = useMemo(() => {
    const r = (rows ?? []).filter((x) => x.counted);
    const inc = r.filter((x) => x.source !== "expense");
    const exp = r.filter((x) => x.source === "expense");
    const sum = (a: Row[], f: (x: Row) => number) => a.reduce((s, x) => s + f(x), 0);
    const byMethod: Record<string, number> = {};
    inc.forEach((x) => (byMethod[x.method] = (byMethod[x.method] ?? 0) + x.amount_cents));
    const byCat: Record<string, number> = {};
    exp.forEach((x) => (byCat[x.category] = (byCat[x.category] ?? 0) - x.amount_cents));
    const months: Record<string, { income: number; expenses: number }> = {};
    r.forEach((x) => {
      const m = (months[x.day.slice(0, 7)] ??= { income: 0, expenses: 0 });
      if (x.source === "expense") m.expenses -= x.amount_cents;
      else m.income += x.amount_cents;
    });
    const income = sum(inc, (x) => x.amount_cents);
    const expenses = -sum(exp, (x) => x.amount_cents);
    return {
      income, expenses, net: income - expenses, byMethod, byCat, months,
      services: sum(inc, (x) => x.services_cents),
      products: sum(inc, (x) => x.products_cents),
      other: sum(inc, (x) => x.other_cents),
      discounts: sum(inc, (x) => x.discount_cents),
      voided: (rows ?? []).filter((x) => !x.counted).length,
      unrecorded: inc.filter((x) => x.method === "unrecorded").length,
      noProof: inc.filter((x) => x.method === "paynow" && x.source === "sale" && !x.proof_path).length,
      noReceipt: exp.filter((x) => !x.proof_path).length,
    };
  }, [rows]);

  const shown = (rows ?? [])
    .filter((x) => showVoided || x.counted)
    .filter((x) => view === "all" || (view === "expense" ? x.source === "expense" : x.source !== "expense"))
    .slice()
    .reverse();

  function exportCsv() {
    const head = ["Date", "Reference", "Type", "Customer or supplier", "Description", "Category", "Paid by",
      "Services", "Products", "Other", "Discount", "Amount", "Status", "Counted"];
    const lines = (rows ?? []).map((x) => [
      x.day, x.ref, SOURCE[x.source], x.party, x.description ?? "", x.category, METHODS[x.method] ?? x.method,
      dollars(x.services_cents), dollars(x.products_cents), dollars(x.other_cents), dollars(x.discount_cents),
      dollars(x.amount_cents), x.status, x.counted ? "yes" : "no",
    ].map(csvCell).join(","));
    const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Le-Cuddles-transactions-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function removeExpense(x: Row) {
    if (!confirm(`Delete expense ${x.ref} (${money(-x.amount_cents)})? This can't be undone.`)) return;
    const { error } = await sb.from("expenses").delete().eq("id", x.id);
    if (!error && x.proof_path) await sb.storage.from("expense-receipts").remove([x.proof_path]);
    onMessage(error ? error.message : "Expense deleted.");
    load();
  }

  const setMonth = (start: string) => { setFrom(start); setTo(monthEnd(start)); };
  const monthKeys = Object.keys(t.months).sort();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <button className="btn-outline" aria-label="Previous month" onClick={() => setMonth(shiftMonth(from, -1))}>‹</button>
        <label className="label">From<input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="label">To<input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn-outline" aria-label="Next month" onClick={() => setMonth(shiftMonth(from, 1))}>›</button>
        <button className="btn-outline" onClick={() => setMonth(monthStart(today))}>This month</button>
        <button className="btn-outline" onClick={() => { setFrom(`${today.slice(0, 4)}-01-01`); setTo(`${today.slice(0, 4)}-12-31`); }}>This year</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card flex flex-col gap-1"><span className="text-sm text-ink-soft">Money in</span><span className="text-3xl font-semibold text-teal">{money(t.income)}</span></div>
        <div className="card flex flex-col gap-1"><span className="text-sm text-ink-soft">Money out</span><span className="text-3xl font-semibold">{money(t.expenses)}</span></div>
        <div className="card flex flex-col gap-1"><span className="text-sm text-ink-soft">Net</span><span className={`text-3xl font-semibold ${t.net < 0 ? "text-[#b91c1c]" : ""}`}>{money(t.net)}</span></div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="card flex flex-col gap-2">
          <h3 className="text-xl">Money in</h3>
          <Line k="Grooming services" v={t.services} />
          <Line k="Products" v={t.products} />
          <Line k="Other (custom items, delivery)" v={t.other} />
          <Line k="Less discounts" v={-t.discounts} />
          <hr className="border-mint-line" />
          {Object.entries(t.byMethod).map(([m, v]) => <Line key={m} k={`Paid by ${METHODS[m] ?? m}`} v={v} />)}
        </div>
        <div className="card flex flex-col gap-2">
          <h3 className="text-xl">Money out</h3>
          {Object.keys(t.byCat).length === 0 && <span className="text-ink-soft">No expenses recorded.</span>}
          {Object.entries(t.byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => <Line key={c} k={c} v={v} />)}
        </div>
      </div>

      {monthKeys.length > 1 && (
        <div className="card flex flex-col gap-2 overflow-x-auto">
          <h3 className="text-xl">By month</h3>
          <table className="w-full text-[15px]">
            <thead><tr className="text-left text-ink-soft"><th className="py-1">Month</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-right">Net</th></tr></thead>
            <tbody>
              {monthKeys.map((m) => (
                <tr key={m} className="border-t border-mint-line">
                  <td className="py-1.5">{monthLabel(m)}</td>
                  <td className="text-right">{money(t.months[m].income)}</td>
                  <td className="text-right">{money(t.months[m].expenses)}</td>
                  <td className="text-right font-semibold">{money(t.months[m].income - t.months[m].expenses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(t.unrecorded > 0 || t.noProof > 0 || t.noReceipt > 0) && (
        <div className="rounded-2xl bg-[#fef3c7] p-4 text-[15px] text-[#92400e]">
          <strong>Before you send this to your accountant:</strong>
          <ul className="ml-5 list-disc">
            {t.unrecorded > 0 && <li>{t.unrecorded} paid online order{t.unrecorded > 1 ? "s" : ""} with no payment method. Set it in Shop orders.</li>}
            {t.noProof > 0 && <li>{t.noProof} PayNow sale{t.noProof > 1 ? "s" : ""} with no transfer photo.</li>}
            {t.noReceipt > 0 && <li>{t.noReceipt} expense{t.noReceipt > 1 ? "s" : ""} with no receipt attached.</li>}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "income", "expense"] as const).map((v) => (
          <button key={v} className={view === v ? "pill-on" : "pill-off"} onClick={() => setView(v)}>
            {v === "all" ? "Everything" : v === "income" ? "Money in" : "Expenses"}
          </button>
        ))}
        {t.voided > 0 && (
          <label className="ml-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
            Show {t.voided} voided or cancelled
          </label>
        )}
        <span className="flex-1" />
        <button className="btn-outline" onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add expense"}</button>
        <button className="btn-primary" disabled={!rows?.length} onClick={exportCsv}>Download for accountant (CSV)</button>
      </div>

      {adding && <ExpenseForm onSaved={(m) => { onMessage(m); setAdding(false); load(); }} onError={onMessage} />}

      {rows === null ? (
        <p className="card text-ink-soft">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="card text-ink-soft">Nothing in this period.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((x) => (
            <div key={`${x.source}-${x.id}`} className={`card flex flex-wrap items-start justify-between gap-3 py-3 ${x.counted ? "" : "opacity-55"}`}>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold">
                  {x.ref} · {SOURCE[x.source]}{x.source === "expense" ? ` · ${x.category}` : ""}
                  {!x.counted && <span className="ml-2 rounded-full bg-[#f3f4f6] px-2 py-0.5 text-xs text-[#4b5563]">{x.status}</span>}
                </span>
                <span className="text-sm text-ink-soft">{dayLabel(x.day)} · {x.party || "No supplier"} · {METHODS[x.method] ?? x.method}</span>
                {x.description && <span className="text-sm">{x.description}</span>}
                <div className="flex gap-4">
                  {x.proof_path && (
                    <ViewProof path={x.proof_path} bucket={x.source === "expense" ? "expense-receipts" : "payment-proofs"} label={x.source === "expense" ? "Receipt" : "Transfer photo"} />
                  )}
                  {x.source === "expense" && <button className="text-sm text-[#b91c1c] underline" onClick={() => removeExpense(x)}>Delete</button>}
                </div>
              </div>
              <span className={`text-lg font-semibold ${x.amount_cents < 0 ? "" : "text-teal"} ${x.counted ? "" : "line-through"}`}>
                {x.amount_cents < 0 ? `-${money(-x.amount_cents)}` : money(x.amount_cents)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Line({ k, v }: { k: string; v: number }) {
  return (
    <div className="flex justify-between text-[15px]">
      <span>{k}</span>
      <span className="font-semibold">{v < 0 ? `-${money(-v)}` : money(v)}</span>
    </div>
  );
}

function ExpenseForm({ onSaved, onError }: { onSaved: (m: string) => void; onError: (m: string) => void }) {
  const sb = supabaseBrowser();
  const [spentOn, setSpentOn] = useState(sgDate(0));
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [supplier, setSupplier] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("paynow");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = Math.round(parseFloat(amount) * 100);
    if (!(cents > 0)) return onError("Enter the amount paid.");
    setBusy(true);
    let receipt_path: string | null = null;
    if (file) {
      const isPdf = file.type === "application/pdf";
      const body = isPdf ? file : await resizeImage(file, 1600, 0.8);
      const path = `${spentOn.slice(0, 7)}/${crypto.randomUUID()}.${isPdf ? "pdf" : "jpg"}`;
      const { error } = await sb.storage.from("expense-receipts").upload(path, body, { contentType: isPdf ? "application/pdf" : "image/jpeg" });
      if (error) { setBusy(false); return onError(`Receipt upload failed: ${error.message}`); }
      receipt_path = path;
    }
    const { error } = await sb.from("expenses").insert({
      spent_on: spentOn, category, supplier: supplier.trim() || null, description: description.trim() || null,
      amount_cents: cents, paid_by: paidBy, receipt_path,
    });
    setBusy(false);
    if (error) return onError(error.message);
    onSaved(`Expense of ${money(cents)} saved.`);
  }

  return (
    <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
      <h3 className="text-xl sm:col-span-2">Add an expense</h3>
      <label className="label">Date paid<input type="date" className="input" required value={spentOn} onChange={(e) => setSpentOn(e.target.value)} /></label>
      <label className="label">Amount ($)<input className="input" inputMode="decimal" required placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="label">Category
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="label">Paid by
        <select className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {["cash", "paynow", "bank_transfer", "card", "giro"].map((m) => <option key={m} value={m}>{METHODS[m]}</option>)}
        </select>
      </label>
      <label className="label">Supplier<input className="input" placeholder="e.g. Pet Lovers Centre" value={supplier} onChange={(e) => setSupplier(e.target.value)} /></label>
      <label className="label">What for<input className="input" placeholder="e.g. 6 bottles oatmeal shampoo" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <label className="label sm:col-span-2">Receipt or invoice (photo or PDF)
        <input type="file" accept="image/*,application/pdf" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <button className="btn-primary sm:col-span-2" disabled={busy}>{busy ? "Saving…" : "Save expense"}</button>
    </form>
  );
}
