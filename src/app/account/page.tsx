"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";
import { money, sgDate, sgDateTime, sizeLabel } from "@/lib/format";
import type { Pet, Reward } from "@/lib/types";
import { PetForm } from "@/components/PetForm";
import { PetAvatar, ageLabel, birthdayLabel } from "@/components/PetAvatar";

type PetDue = { pet_id: string; last_groom: string; due_on: string; next_booking: string | null };

type Booking = {
  id: string; starts_at: string; status: string; estimated_total_cents: number; final_total_cents: number | null;
  pets: { name: string } | null; service: { name: string } | null;
};
type Order = { id: string; created_at: string; status: string; total_cents: number; fulfilment: string };
type Redemption = { id: string; code: string; used_at: string | null; created_at: string; rewards: { name: string } | null };
type Profile = { full_name: string | null; phone: string | null; referral_code: string; role: string };

const statusStyle: Record<string, string> = {
  pending: "bg-[#fef3c7] text-[#92400e]",
  confirmed: "bg-mint text-teal",
  completed: "bg-teal text-white",
  cancelled: "bg-[#f3f4f6] text-[#4b5563]",
  no_show: "bg-[#f3f4f6] text-[#4b5563]",
  paid: "bg-mint text-teal",
  fulfilled: "bg-teal text-white",
};

export default function AccountPage() {
  const user = useUser();
  const router = useRouter();
  const sb = supabaseBrowser();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [points, setPoints] = useState(0);
  const [pendingPts, setPendingPts] = useState(0);
  const [stamps, setStamps] = useState(0);
  const [settings, setSettings] = useState({ stamps_for_free_reward: 6, stamp_reward_name: "Free milk spa", referral_points: 100 });
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [pets, setPets] = useState<Pet[]>([]);
  const [due, setDue] = useState<Record<string, PetDue>>({});
  const [addingPet, setAddingPet] = useState(false);
  const [editingPet, setEditingPet] = useState("");
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async (uid: string) => {
    const [p, pts, st, ls, b, o, r, rd, pe, due] = await Promise.all([
      sb.from("profiles").select("full_name, phone, referral_code, role").eq("id", uid).maybeSingle(),
      sb.from("my_points").select("points, pending_points").eq("customer_id", uid).maybeSingle(),
      sb.from("my_stamps").select("completed_grooms").eq("customer_id", uid).maybeSingle(),
      sb.from("loyalty_settings").select("stamps_for_free_reward, stamp_reward_name, referral_points").eq("id", 1).maybeSingle(),
      sb.from("bookings").select("id, starts_at, status, estimated_total_cents, final_total_cents, pets(name), service:services!bookings_service_id_fkey(name)").eq("customer_id", uid).order("starts_at", { ascending: false }),
      sb.from("orders").select("id, created_at, status, total_cents, fulfilment").eq("customer_id", uid).order("created_at", { ascending: false }),
      sb.from("rewards").select("id, name, description, cost_points").order("sort_order"),
      sb.from("reward_redemptions").select("id, code, used_at, created_at, rewards(name)").eq("customer_id", uid).order("created_at", { ascending: false }),
      sb.from("pets").select("*").eq("owner_id", uid).order("created_at"),
      sb.rpc("my_pets_due"),
    ]);
    setProfile(p.data as Profile);
    setPoints(pts.data?.points ?? 0);
    setPendingPts(pts.data?.pending_points ?? 0);
    setStamps(st.data?.completed_grooms ?? 0);
    if (ls.data) setSettings(ls.data);
    setBookings((b.data ?? []) as unknown as Booking[]);
    setOrders((o.data ?? []) as Order[]);
    setRewards((r.data ?? []) as Reward[]);
    setRedemptions((rd.data ?? []) as unknown as Redemption[]);
    setPets((pe.data ?? []) as Pet[]);
    setDue(Object.fromEntries(((due.data ?? []) as PetDue[]).map((d) => [d.pet_id, d])));
    setNow(Date.now());
  }, [sb]);

  useEffect(() => {
    if (user === null) router.replace("/login?next=/account");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) load(user.id);
  }, [user, router, load]);

  async function cancel(id: string) {
    if (!confirm("Cancel this booking?")) return;
    const { error } = await sb.rpc("cancel_booking", { p_booking_id: id });
    setMsg(error ? error.message : "Booking cancelled.");
    if (user) load(user.id);
  }

  async function redeem(r: Reward) {
    if (!confirm(`Use ${r.cost_points} points for ${r.name}?`)) return;
    const { data, error } = await sb.rpc("redeem_reward", { p_reward_id: r.id });
    setMsg(error ? error.message : `Redeemed! Show code ${data.code} at the salon.`);
    if (user) load(user.id);
  }

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await sb.rpc("update_my_profile", { p_full_name: f.get("name"), p_phone: f.get("phone") });
    setMsg(error ? error.message : "Details saved.");
    if (user) load(user.id);
  }

  async function removePet(id: string) {
    if (!confirm("Remove this pet?")) return;
    const { error } = await sb.from("pets").delete().eq("id", id);
    setMsg(error ? "This pet has bookings, so it can't be removed." : "Pet removed.");
    if (user) load(user.id);
  }

  if (!user || !profile) return <div className="container-lc py-20 text-ink-soft">Loading…</div>;

  const upcoming = bookings.filter((b) => ["pending", "confirmed"].includes(b.status) && new Date(b.starts_at).getTime() > now);
  const past = bookings.filter((b) => !upcoming.includes(b));
  const next = rewards.find((r) => r.cost_points > points);
  const pct = next ? Math.round((points / next.cost_points) * 100) : 100;
  const stampOn = stamps % settings.stamps_for_free_reward;
  const share = typeof window !== "undefined" ? `${window.location.origin}/login?ref=${profile.referral_code}` : "";

  return (
    <div className="bg-mint">
      <div className="container-lc flex flex-col gap-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-5xl">Hi{profile.full_name ? ` ${profile.full_name.split(" ")[0]}` : ""}!</h1>
          <div className="flex flex-wrap gap-3">
            {["staff", "owner", "admin"].includes(profile.role) && <Link href="/admin" className="btn-outline">Salon admin</Link>}
            <button className="btn-outline" onClick={async () => { await sb.auth.signOut(); router.push("/"); router.refresh(); }}>Log out</button>
          </div>
        </div>
        {msg && <p className="rounded-2xl bg-white p-4 font-medium">{msg}</p>}

        <div className="grid gap-6 md:grid-cols-3">
          <div className="flex flex-col gap-3 rounded-3xl bg-teal p-6 text-white">
            <span className="text-sm font-semibold tracking-widest text-mint-line uppercase">Cuddle Points</span>
            <span className="font-display text-6xl leading-none">{points}</span>
            {pendingPts > 0 && <span className="text-sm text-mint">+{pendingPts} pending, added once the salon confirms</span>}
            <div className="h-2.5 rounded-full bg-teal-dark"><div className="h-2.5 rounded-full bg-teal-light" style={{ width: `${pct}%` }} /></div>
            <span className="text-[15px] text-mint">{next ? `${next.cost_points - points} points to ${next.name.toLowerCase()}` : "You can redeem any reward"}</span>
          </div>
          <div className="card flex flex-col gap-3">
            <span className="text-sm font-semibold tracking-widest text-teal uppercase">Groom card</span>
            <div className="grid grid-cols-6 gap-2">
              {Array.from({ length: settings.stamps_for_free_reward }, (_, i) => (
                <div key={i} className={`aspect-square rounded-full ${i < stampOn ? "bg-teal" : "border-2 border-dashed border-teal-light"}`} />
              ))}
            </div>
            <span className="text-[15px]">{stampOn} of {settings.stamps_for_free_reward} grooms. {settings.stamp_reward_name} on your {settings.stamps_for_free_reward}th visit.</span>
          </div>
          <div className="flex flex-col gap-3 rounded-3xl bg-ink p-6 text-mint">
            <span className="text-xl font-display text-white">Bring a friend</span>
            <span className="text-[15px]">They sign up with your code, you get {settings.referral_points} points after their first groom.</span>
            <span className="font-display text-3xl tracking-widest text-teal-light">{profile.referral_code}</span>
            <button className="btn bg-teal-light text-ink" onClick={() => { navigator.clipboard?.writeText(share); setMsg("Invite link copied."); }}>Copy invite link</button>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-6">
            <div className="card flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl">Upcoming visits</h2>
                <Link href="/book" className="btn-primary min-h-11 py-2.5 text-sm">Book a groom</Link>
              </div>
              {upcoming.length === 0 && <p className="text-ink-soft">No upcoming visits.</p>}
              {upcoming.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-mint pt-3">
                  <div className="flex flex-col">
                    <span className="font-semibold">{sgDateTime(b.starts_at)}</span>
                    <span className="text-sm text-ink-soft">{b.pets?.name} · {b.service?.name} · est. {money(b.estimated_total_cents)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle[b.status]}`}>{b.status}</span>
                    <button className="pill-off" onClick={() => cancel(b.id)}>Cancel</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card flex flex-col gap-3">
              <h2 className="text-2xl">Redeem points</h2>
              {rewards.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-mint pt-3">
                  <div className="flex flex-col"><span className="font-semibold">{r.name}</span><span className="text-sm text-ink-soft">{r.cost_points} points</span></div>
                  <button className={points >= r.cost_points ? "btn-primary min-h-11 py-2 text-sm" : "pill-off"} disabled={points < r.cost_points} onClick={() => redeem(r)}>
                    {points >= r.cost_points ? "Redeem" : "Not yet"}
                  </button>
                </div>
              ))}
              {redemptions.length > 0 && (
                <>
                  <h3 className="mt-3 text-lg">My reward codes</h3>
                  {redemptions.map((r) => (
                    <div key={r.id} className="flex justify-between gap-3 text-[15px]">
                      <span>{r.rewards?.name}</span>
                      <span className={`font-mono font-semibold ${r.used_at ? "text-ink-soft line-through" : "text-teal"}`}>{r.code}</span>
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="card flex flex-col gap-3">
              <h2 className="text-2xl">History</h2>
              {past.length === 0 && orders.length === 0 && <p className="text-ink-soft">Nothing here yet.</p>}
              {past.map((b) => (
                <div key={b.id} className="flex flex-wrap justify-between gap-3 border-t border-mint pt-3 text-[15px]">
                  <span>{sgDateTime(b.starts_at)} · {b.pets?.name} · {b.service?.name}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle[b.status]}`}>{b.status}</span>
                </div>
              ))}
              {orders.map((o) => (
                <div key={o.id} className="flex flex-wrap justify-between gap-3 border-t border-mint pt-3 text-[15px]">
                  <span>Shop order {o.id.slice(0, 8).toUpperCase()} · {money(o.total_cents)} · {o.fulfilment === "collect" ? "collect" : "delivery"}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle[o.status] ?? statusStyle.pending}`}>{o.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-[1_1_300px] flex-col gap-6">
            <div className="card flex flex-col gap-3">
              <h2 className="text-2xl">My pets</h2>
              {pets.map((p) =>
                editingPet === p.id ? (
                  <div key={p.id} className="border-t border-mint pt-3">
                    <PetForm ownerId={user.id} pet={p} onSaved={() => { setEditingPet(""); load(user.id); }} onCancel={() => setEditingPet("")} />
                  </div>
                ) : (
                  <div key={p.id} className="flex items-center gap-3 border-t border-mint pt-3">
                    <PetAvatar pet={p} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{p.name}</span>
                      <span className="text-sm text-ink-soft">
                        {[p.breed, p.species === "dog" && p.size ? sizeLabel[p.size].toLowerCase() : p.species, ageLabel(p.birthday)].filter(Boolean).join(" · ")}
                      </span>
                      {p.birthday && <span className="text-sm text-teal">Birthday {birthdayLabel(p.birthday)}</span>}
                      {due[p.id] && !due[p.id].next_booking && due[p.id].due_on <= sgDate(7) && (
                        <Link href={`/book?pet=${p.id}`} className="mt-1 self-start rounded-full bg-[#fef3c7] px-3 py-1 text-sm font-semibold text-[#92400e]">
                          {due[p.id].due_on <= sgDate(0) ? "Due for a groom" : "Groom due soon"} · Book now
                        </Link>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <button className="text-sm font-semibold text-teal underline" onClick={() => setEditingPet(p.id)}>Edit</button>
                      <button className="text-sm text-ink-soft underline" onClick={() => removePet(p.id)}>Remove</button>
                    </div>
                  </div>
                ),
              )}
              {addingPet ? (
                <PetForm ownerId={user.id} onSaved={() => { setAddingPet(false); load(user.id); }} onCancel={() => setAddingPet(false)} />
              ) : (
                <button className="btn-outline" onClick={() => setAddingPet(true)}>Add a pet</button>
              )}
            </div>
            <form onSubmit={saveProfile} className="card flex flex-col gap-3">
              <h2 className="text-2xl">My details</h2>
              <label className="label">Name<input name="name" className="input" defaultValue={profile.full_name ?? ""} /></label>
              <label className="label">Mobile<input name="phone" className="input" defaultValue={profile.phone ?? ""} /></label>
              <span className="text-sm text-ink-soft">{user.email}</span>
              <button className="btn-outline">Save</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
