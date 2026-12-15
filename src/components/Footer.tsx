import Link from "next/link";

export function Footer() {
  const wa = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;
  return (
    <footer className="mt-20 bg-ink text-mint">
      <div className="container-lc grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-2">
          <span className="font-display text-3xl">le cuddles</span>
          <span className="text-teal-light">Dog and cat grooming</span>
        </div>
        <div className="flex flex-col gap-2 text-[15px]">
          <span className="font-semibold text-white">Visit</span>
          <span>[SALON ADDRESS]</span>
          <span>[OPENING HOURS]</span>
        </div>
        <div className="flex flex-col gap-2 text-[15px]">
          <span className="font-semibold text-white">Contact</span>
          {wa ? (
            <a className="text-mint underline-offset-4 hover:underline" href={`https://wa.me/${wa}`}>
              WhatsApp us
            </a>
          ) : (
            <span>[WHATSAPP NUMBER]</span>
          )}
          <span>[EMAIL]</span>
        </div>
        <div className="flex flex-col gap-2 text-[15px]">
          <span className="font-semibold text-white">Info</span>
          <Link className="text-mint hover:underline" href="/policies">Grooming terms</Link>
          <Link className="text-mint hover:underline" href="/rewards">Cuddle Rewards</Link>
          <Link className="text-mint hover:underline" href="/services">Price list</Link>
        </div>
      </div>
      <div className="border-t border-teal-dark py-5 text-center text-sm text-teal-light">
        © {new Date().getFullYear()} Le Cuddles Pet Grooming
      </div>
    </footer>
  );
}
