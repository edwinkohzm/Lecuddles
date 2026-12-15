import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { SALON } from "@/components/Footer";
import { ProductCard } from "@/components/ProductCard";
import { WhyLeCuddles } from "@/components/WhyLeCuddles";
import { getProducts, getServices, getLoyaltySettings } from "@/lib/catalogue";
import { priceLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [services, products, loyalty] = await Promise.all([getServices(), getProducts(), getLoyaltySettings()]);
  const featured = services.filter((s) => ["dog-bath", "dog-basic-groom", "dog-full-groom", "cat-full-groom"].includes(s.slug));
  const wa = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;

  return (
    <>
      <section className="bg-mint">
        <div className="container-lc flex flex-wrap items-center gap-12 py-16 sm:py-20">
          <div className="flex flex-[1_1_420px] flex-col gap-6">
            <span className="eyebrow">Dog and cat grooming</span>
            <h1 className="text-5xl leading-[1.05] text-balance sm:text-6xl">Fresh, fluffy and happy to come back.</h1>
            <p className="max-w-xl text-lg leading-relaxed text-ink-soft">
              Book a groom in under a minute, earn Cuddle Points every visit, and pick up the treats and care products we use in the salon.
              Pet transport available.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/book" className="btn-primary">Book a groom</Link>
              {wa ? (
                <a href={`https://wa.me/${wa}`} className="btn-outline">WhatsApp us</a>
              ) : (
                <Link href="/services" className="btn-outline">See prices</Link>
              )}
            </div>
          </div>
          <div className="flex flex-[1_1_360px] justify-center">
            <div className="flex aspect-square w-full max-w-sm items-center justify-center rounded-[48px] bg-white shadow-[0_30px_60px_-30px_rgba(15,118,110,0.35)]">
              <LogoMark size={220} />
            </div>
          </div>
        </div>
      </section>

      <section className="container-lc grid gap-6 py-16 sm:grid-cols-3">
        {[
          { t: "Book online", d: "Pick your pet, service and time. Reschedule or cancel from your account.", href: "/book" },
          { t: "Cuddle Rewards", d: `Earn ${loyalty.points_per_dollar} point for every $1 and collect a stamp each groom.`, href: "/rewards" },
          { t: "Shop", d: "Shampoos, treats and brushes from the salon. Collect at your next groom.", href: "/shop" },
        ].map((c) => (
          <Link key={c.t} href={c.href} className="card flex flex-col gap-3 transition hover:border-teal-light">
            <span className="text-2xl font-display">{c.t}</span>
            <span className="leading-relaxed text-ink-soft">{c.d}</span>
          </Link>
        ))}
      </section>

      <WhyLeCuddles />

      <section className="bg-mint">
        <div className="container-lc flex flex-col gap-8 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-4xl">Popular grooms</h2>
            <Link href="/services" className="font-semibold text-teal">Full price list</Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((s) => (
              <div key={s.id} className="flex flex-col gap-2 rounded-3xl bg-white p-6">
                <span className="text-xs font-semibold tracking-widest text-teal uppercase">{s.species === "cat" ? "Cats" : "Dogs"}</span>
                <span className="text-xl font-display">{s.name}</span>
                <span className="text-ink-soft">{s.description}</span>
                <span className="mt-auto pt-2 font-semibold">{priceLabel(s, s.species === "cat" ? null : "small")}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-lc py-16">
        <div className="flex flex-wrap items-center gap-8 rounded-[40px] bg-ink p-8 text-mint sm:p-12">
          <div className="flex flex-[1_1_380px] flex-col gap-4">
            <span className="text-sm font-semibold tracking-[0.2em] text-teal-light uppercase">Cuddle Rewards</span>
            <h2 className="text-4xl text-white">Every groom gets you closer to a free one.</h2>
            <p className="text-lg text-mint/90">
              Points on every groom and shop order, a stamp each visit with a {loyalty.stamp_reward_name.toLowerCase()} on your{" "}
              {loyalty.stamps_for_free_reward}th, and {loyalty.referral_points} bonus points for every friend you bring.
            </p>
          </div>
          <Link href="/login" className="btn bg-teal-light text-ink hover:bg-white">Join free</Link>
        </div>
      </section>

      <section className="container-lc flex flex-col gap-8 pb-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-4xl">From the shop</h2>
          <Link href="/shop" className="font-semibold text-teal">See everything</Link>
        </div>
        <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
          {products.slice(0, 4).map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>
      <section className="container-lc pt-16">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-[40px] bg-mint p-8 sm:p-12">
          <div className="flex flex-col gap-2">
            <span className="eyebrow">Visit us</span>
            <h2 className="text-4xl">{SALON.place}</h2>
            <p className="text-lg text-ink-soft">{SALON.address} · {SALON.hours}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={SALON.mapsUrl} target="_blank" rel="noreferrer" className="btn-primary">Get directions</a>
            <a href={SALON.phoneHref} className="btn-outline">Call {SALON.phone}</a>
          </div>
        </div>
      </section>
    </>
  );
}
