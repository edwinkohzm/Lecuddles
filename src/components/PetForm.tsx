"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Pet, PetSize, Species } from "@/lib/types";
import { sgDate, sizeLabel } from "@/lib/format";
import { PetAvatar } from "./PetAvatar";

/** Shrink a photo to at most 900px on its longest side, as JPEG. Falls back to the original file. */
async function resizeImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

export function PetForm({
  ownerId,
  pet,
  onSaved,
  onCancel,
}: {
  ownerId: string;
  pet?: Pet;
  onSaved: (p: Pet) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(pet?.name ?? "");
  const [species, setSpecies] = useState<Species>(pet?.species ?? "dog");
  const [breed, setBreed] = useState(pet?.breed ?? "");
  const [size, setSize] = useState<PetSize>(pet?.size ?? "small");
  const [birthday, setBirthday] = useState(pet?.birthday ?? "");
  const [anxious, setAnxious] = useState(pet?.is_anxious_or_aggressive ?? false);
  const [notes, setNotes] = useState(pet?.notes ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(pet?.photo_url ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Please choose a photo.");
    if (f.size > 15 * 1024 * 1024) return setError("That photo is too large. Please choose one under 15 MB.");
    setError("");
    setPhoto(f);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const sb = supabaseBrowser();

    let photo_url = pet?.photo_url ?? null;
    if (photo) {
      const blob = await resizeImage(photo);
      const path = `${ownerId}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await sb.storage.from("pet-photos").upload(path, blob, { contentType: "image/jpeg" });
      if (upErr) {
        setBusy(false);
        return setError(`Photo upload failed: ${upErr.message}`);
      }
      photo_url = sb.storage.from("pet-photos").getPublicUrl(path).data.publicUrl;
    }

    const fields = {
      name,
      species,
      breed: breed || null,
      size: species === "dog" ? size : null,
      birthday: birthday || null,
      is_anxious_or_aggressive: anxious,
      notes: notes || null,
      photo_url,
    };
    const query = pet
      ? sb.from("pets").update(fields).eq("id", pet.id).select().single()
      : sb.from("pets").insert({ owner_id: ownerId, ...fields }).select().single();
    const { data, error } = await query;
    setBusy(false);
    if (error) return setError(error.message);
    onSaved(data as Pet);
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <PetAvatar pet={{ name: name || "?", photo_url: preview }} size={72} />
        <label className="btn-outline min-h-11 cursor-pointer py-2 text-sm">
          {preview ? "Change photo" : "Add a photo"}
          <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} />
        </label>
      </div>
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
        <label className="label">
          Birthday
          <input className="input" type="date" max={sgDate(0)} value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </label>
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
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : pet ? "Save changes" : "Save pet"}</button>
        {onCancel && <button type="button" className="btn-outline" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
