import Link from "next/link";
import { getServices } from "@/lib/catalogue";
import { money, priceLabel } from "@/lib/format";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prices" };

function DogTable({ title, rows }: { title: string; rows: Service[] }) {
  return (
    <div className="card flex flex-col gap-3 overflow-x-auto">
      <h2 className="text-2xl">{title}</h2>
      <table className="w-full min-w-[480px] border-separate border-spacing-0 text-[15px]">
        <thead>
          <tr>
            {["Service", "Small", "Medium", "Large"].map((h, i) => (
              <th key={h} scope="col" className={`border-b-2 border-mint-line px-2 py-3 text-sm text-ink-soft ${i ? "text-right" : "text-left"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <th scope="row" className="border-b border-mint px-2 py-3.5 text-left font-semibold">{s.name}</th>
              {(["small", "medium", "large"] as const).map((size) => (
                <td key={size} className="border-b border-mint px-2 py-3.5 text-right">{priceLabel(s, size).replace("Not available", "n/a")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlatList({ title, rows }: { title: string; rows: Service[] }) {
  return (
    <div className="card flex flex-col gap-3">
      <h2 className="text-2xl">{title}</h2>
      {rows.map((s) => (
        <div key={s.id} className="flex justify-between gap-4 text-[15px]">
          <span>{s.name}</span>
          <strong>{priceLabel(s, null)}</strong>
        </div>
      ))}
    </div>
  );
}

export default async function ServicesPage() {
  const services = await getServices();
  const by = (cat: string) => services.filter((s) => s.category === cat);

  return (
    <div className="container-lc flex flex-col gap-8 py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="eyebrow">Price list</span>
          <h1 className="text-5xl">Prices</h1>
        </div>
        <Link href="/book" className="btn-primary">Book a groom</Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <DogTable title="Dog grooming" rows={by("Grooming")} />
          <DogTable title="Spa" rows={by("Spa")} />
        </div>
        <div className="flex flex-col gap-6">
          <FlatList title="Cat grooming" rows={by("Cat grooming")} />
          <FlatList title="Pet transport" rows={by("Transport")} />
        </div>
      </div>
      <div className="card flex flex-col gap-4">
        <h2 className="text-2xl">Add-ons</h2>
        <div className="grid gap-x-8 gap-y-2.5 text-[15px] sm:grid-cols-2 lg:grid-cols-3">
          {by("Add-on").map((s) => (
            <div key={s.id} className="flex justify-between gap-4">
              <span>{s.name}</span>
              <strong>{priceLabel(s, null)}</strong>
            </div>
          ))}
        </div>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-ink-soft">
        Weekends and public holidays: {money(500)} surcharge on full grooming. Grooming does not include dematting. See our{" "}
        <Link href="/policies" className="text-teal underline">grooming terms</Link>.
      </p>
    </div>
  );
}
