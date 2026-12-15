"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { resizeImage } from "@/lib/image";

/** Upload a PayNow transfer photo for a sale and attach it. Returns the stored path. */
export async function uploadProof(saleId: string, createdAt: string, file: File) {
  const sb = supabaseBrowser();
  const blob = await resizeImage(file, 1400, 0.8);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date(createdAt));
  const path = `${day}/${saleId}.jpg`;
  const { error: upErr } = await sb.storage.from("payment-proofs").upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (upErr) throw new Error(`Photo upload failed: ${upErr.message}`);
  const { error } = await sb.rpc("pos_attach_proof", { p_sale_id: saleId, p_path: path });
  if (error) throw new Error(error.message);
  return path;
}

export function ViewProof({ path, label = "View transfer photo", bucket = "payment-proofs" }: { path: string; label?: string; bucket?: string }) {
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().storage.from(bucket).createSignedUrl(path, 300);
    setBusy(false);
    if (error || !data) return alert("Couldn't open the photo.");
    window.open(data.signedUrl, "_blank", "noopener");
  }
  return (
    <button className="text-sm font-semibold text-teal underline" disabled={busy} onClick={open}>
      {busy ? "Opening…" : label}
    </button>
  );
}

export function AddProof({ saleId, createdAt, onDone }: { saleId: string; createdAt: string; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      await uploadProof(saleId, createdAt, f);
      onDone("Transfer photo saved.");
    } catch (err) {
      onDone((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <label className="cursor-pointer text-sm font-semibold text-[#92400e] underline">
      {busy ? "Uploading…" : "Add transfer photo"}
      <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pick} />
    </label>
  );
}
