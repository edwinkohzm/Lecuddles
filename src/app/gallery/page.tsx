import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Gallery",
  description: "Fresh from the grooming table: dogs groomed at Le Cuddles, Eastwood Centre.",
};

function label(name: string) {
  return name
    .replace(/\.[a-z]+$/i, "")
    .replace(/^\d+-/, "")
    .replace(/-\d+$/, "")
    .replace(/-/g, " ");
}

export default async function GalleryPage() {
  const supabase = await supabaseServer();
  const { data } = await supabase.storage
    .from("gallery")
    .list("", { limit: 200, sortBy: { column: "name", order: "asc" } });
  const photos = (data ?? []).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));

  return (
    <div className="container-lc flex flex-col gap-8 py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="eyebrow">Fresh from the table</span>
          <h1 className="text-5xl">Gallery</h1>
          <p className="max-w-xl text-ink-soft">A few of our regulars, all fluffed up after their groom.</p>
        </div>
        <Link href="/book" className="btn-primary min-h-11 py-2.5">Book a groom</Link>
      </div>

      {photos.length === 0 ? (
        <p className="text-ink-soft">Photos coming soon.</p>
      ) : (
        <ul className="columns-2 gap-4 md:columns-3 lg:columns-4">
          {photos.map((p) => {
            const src = supabase.storage.from("gallery").getPublicUrl(p.name).data.publicUrl;
            const alt = `${label(p.name)} after a groom at Le Cuddles`;
            return (
              <li key={p.name} className="mb-4 break-inside-avoid overflow-hidden rounded-2xl border border-mint-line bg-white">
                <a href={src} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={alt} loading="lazy" className="block h-auto w-full transition-transform duration-300 hover:scale-[1.03]" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
