export const metadata = { title: "Grooming terms" };

export default function Policies() {
  const terms = [
    "Weekends and public holidays carry a $5 surcharge on full grooming.",
    "Please tell us if your pet can be anxious or aggressive, so we can plan the session and keep everyone safe.",
    "Full and basic grooming do not include dematting.",
    "If your pet's coat is matted and you want to keep the length, a dematting charge applies.",
    "Prices marked \"from\" depend on coat condition and size. Your groomer confirms the final price before starting.",
    "Need to cancel or reschedule? Do it from your account, or call us on 6448 0466.",
  ];
  return (
    <div className="container-lc flex max-w-3xl flex-col gap-6 py-14">
      <h1 className="text-5xl">Grooming terms</h1>
      <ul className="flex list-disc flex-col gap-3 pl-5 text-lg leading-relaxed text-ink-soft">
        {terms.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <h2 className="mt-4 text-3xl">Shop orders</h2>
      <p className="text-lg leading-relaxed text-ink-soft">
        Orders can be collected at your next groom or delivered. Payment is taken at collection or by PayNow until online card payment is switched on.
      </p>
    </div>
  );
}
