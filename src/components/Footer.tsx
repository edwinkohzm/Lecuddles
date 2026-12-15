import Link from "next/link";

export const SALON = {
  name: "LeCuddles",
  place: "Eastwood Centre",
  address: "20 Eastwood Rd, Singapore 486442",
  phone: "6448 0466",
  phoneHref: "tel:+6564480466",
  hours: "11am to 8pm, closed Wednesdays",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=LeCuddles%2C%2020%20Eastwood%20Rd%2C%20Singapore%20486442",
};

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
          <span>{SALON.place}</span>
          <a className="text-mint underline-offset-4 hover:underline" href={SALON.mapsUrl} target="_blank" rel="noreferrer">
            {SALON.address}
          </a>
          <span>{SALON.hours}</span>
        </div>
        <div className="flex flex-col gap-2 text-[15px]">
          <span className="font-semibold text-white">Contact</span>
          <a className="text-mint underline-offset-4 hover:underline" href={SALON.phoneHref}>
            Call {SALON.phone}
          </a>
          {wa && (
            <a className="text-mint underline-offset-4 hover:underline" href={`https://wa.me/${wa}`}>
              WhatsApp us
            </a>
          )}
        </div>
        <div className="flex flex-col gap-2 text-[15px]">
          <span className="font-semibold text-white">Info</span>
          <Link className="text-mint hover:underline" href="/policies">Grooming terms</Link>
          <Link className="text-mint hover:underline" href="/rewards">Cuddle Rewards</Link>
          <Link className="text-mint hover:underline" href="/services">Price list</Link>
          <Link className="text-mint hover:underline" href="/gallery">Gallery</Link>
        </div>
      </div>
      <div className="border-t border-teal-dark py-5 text-center text-sm text-teal-light">
        © {new Date().getFullYear()} Le Cuddles Pet Grooming
      </div>
    </footer>
  );
}
