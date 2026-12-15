"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Logo } from "./Logo";
import { useCart } from "./CartProvider";
import { useUser } from "@/lib/useUser";

const nav = [
  { href: "/services", label: "Prices" },
  { href: "/gallery", label: "Gallery" },
  { href: "/shop", label: "Shop" },
  { href: "/rewards", label: "Cuddle Rewards" },
];

export function Header() {
  const { count } = useCart();
  const user = useUser();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!user) return;
    supabaseBrowser().rpc("is_admin").then(({ data }: { data: boolean | null }) => setAdmin(!!data));
  }, [user]);

  return (
    <header className="sticky top-0 z-30 border-b border-mint-line bg-white/95 backdrop-blur">
      <div className="container-lc flex min-h-[72px] flex-wrap items-center justify-between gap-4 py-3">
        <Link href="/" aria-label="Le Cuddles home">
          <Logo />
        </Link>
        <button
          className="btn-outline min-h-11 px-4 md:hidden"
          aria-expanded={open}
          aria-label="Menu"
          onClick={() => setOpen((o) => !o)}
        >
          Menu
        </button>
        <nav
          className={`${open ? "flex" : "hidden"} w-full flex-col gap-1 md:flex md:w-auto md:flex-row md:items-center md:gap-6`}
          onClick={() => setOpen(false)}
        >
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`py-2 font-medium ${path.startsWith(n.href) ? "text-teal" : "text-ink hover:text-teal"}`}
            >
              {n.label}
            </Link>
          ))}
          {user && admin && (
            <Link href="/admin" className={`py-2 font-semibold ${path.startsWith("/admin") ? "text-teal" : "text-ink hover:text-teal"}`}>Admin</Link>
          )}
          <Link href={user ? "/account" : "/login"} className="py-2 font-medium text-ink hover:text-teal">
            {user ? "My account" : "Log in"}
          </Link>
          <Link href="/cart" className="py-2 font-medium text-ink hover:text-teal">
            Cart{count > 0 ? ` (${count})` : ""}
          </Link>
          <Link href="/book" className="btn-primary min-h-11 py-2.5">
            Book a groom
          </Link>
        </nav>
      </div>
    </header>
  );
}
