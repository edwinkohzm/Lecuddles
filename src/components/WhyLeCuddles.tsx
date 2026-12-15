import Link from "next/link";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const REASONS = [
  {
    t: "Dogs and cats, both welcome",
    d: "Baths, basic and full grooms for dogs of every size, plus cat grooms done gently and calmly.",
    i: "M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z",
  },
  {
    t: "Nervous pets, planned for",
    d: "Tell us if your pet gets anxious or snappy. We plan the session around them so the groom stays safe and calm for everyone.",
    i: "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z",
  },
  {
    t: "No surprise bills",
    d: "Every price is on the menu, and your groomer confirms the final price before starting if the coat needs extra work.",
    i: "M9 12l2 2 4-4M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2V4z",
  },
  {
    t: "More than a haircut",
    d: "Milk spa, Dead Sea mud and jacuzzi treatments, plus add-ons like dematting, undercoat removal and teeth scaling.",
    i: "M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 3-6 6-10z",
  },
  {
    t: "We can fetch your pet",
    d: "One way or two way pet transport, so a busy day doesn't mean skipping the groom.",
    i: "M3 16V8h11v8M14 11h4l3 3v2h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  },
  {
    t: "Open till 8pm",
    d: "Easy to fit around work. Book online any time and earn Cuddle Points towards free treats and grooms.",
    i: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  },
];

export function WhyLeCuddles() {
  return (
    <section className="container-lc flex flex-col gap-10 py-16">
      <div className="flex max-w-2xl flex-col gap-3">
        <span className="eyebrow">Why Le Cuddles</span>
        <h2 className="text-4xl text-balance sm:text-5xl">A neighbourhood groomer that treats them like family.</h2>
        <p className="text-lg leading-relaxed text-ink-soft">
          Right here in Eastwood Centre, Bedok. Here&apos;s what pet parents can count on every visit.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {REASONS.map((r) => (
          <div key={r.t} className="flex flex-col gap-3 rounded-3xl border border-mint-line bg-white p-6">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-mint text-teal">{icon(r.i)}</span>
            <span className="font-display text-2xl">{r.t}</span>
            <span className="leading-relaxed text-ink-soft">{r.d}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/book" className="btn-primary">Book a groom</Link>
        <Link href="/policies" className="btn-outline">Read our grooming terms</Link>
      </div>
    </section>
  );
}
