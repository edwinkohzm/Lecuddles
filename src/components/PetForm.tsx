"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Pet, PetSize, Species } from "@/lib/types";
import { sizeLabel } from "@/lib/format";

export function PetForm({ ownerId, onSaved, onCancel }: { ownerId: string; onSaved: (p: Pet) => void; onCancel?: () => void }) {
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<Species>("dog");
  const [breed, setBreed] = useState("");
  const [size, setSize] = useState<PetSize>("small");
  const [anxious, setAnxious] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabaseBrowser()
      .from("pets")
      .insert({
        owner_id: ownerId,
        name,
        species,
        breed: breed || null,
        size: species === "dog" ? size : null,
        is_anxious_or_aggressive: anxious,
        notes: notes || null,
      })
      .select()
      .single();
    setBusy(false);
    if (error) return setError(error.message);
    onSaved(data as Pet);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {(["dog", "cat"] as const).map((s) => (
          <button type="button" key={s} className={species === s ? "pill-on" : "pill-off"} onClick={() => setSpecies(s)}>
            {s === "dog" ? "Dog" : "Cat"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label">Pet&apos;s name<input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mochi" /></label>
        <label className="label">Breed<input className="input" value={breed} onChange={(e) => setBreed(e.target.value)} placeholder="e.g. Shih Tzu" /></label>
      </div>
      {species === "dog" && (
        <div className="flex flex-wrap gap-2">
          {(["small", "medium", "large"] as const).map((s) => (
            <button type="button" key={s} className={size === s ? "pill-on" : "pill-off"} onClick={() => setSize(s)}>
              {sizeLabel[s]}
            </button>
          ))}
        </div>
      )}
      <label className="flex items-center gap-3 text-[15px]">
        <input type="checkbox" className="h-5 w-5 accent-teal" checked={anxious} onChange={(e) => setAnxious(e.target.checked)} />
        My pet can be anxious or aggressive with strangers
      </label>
      <label className="label">Anything we should know?<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. nervous with dryers" /></label>
      {error && <p className="text-sm text-[#9f1239]">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save pet"}</button>
        {onCancel && <button type="button" className="btn-outline" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
