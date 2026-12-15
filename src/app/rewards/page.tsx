import Link from "next/link";
import { getLoyaltySettings, getRewards } from "@/lib/catalogue";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cuddle Rewards" };

export default async function RewardsPage() {
  const [rewards, ls] = await Promise.all([getRewards(), getLoyaltySettings()]);
  return (
    <div className="container-lc flex flex-col gap-10 py-14">
      <div className="flex max-w-3xl flex-col gap-3">
        <span className="eyebrow">Loyalty programme</span>
        <h1 className="text-5xl">Cuddle Rewards</h1>
        <p className="text-lg leading-relaxed text-ink-soft">Free to join. Every visit and every shop order brings your pet closer to a treat on us.</p>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        <div className="card flex flex-col gap-2">
          <span className="font-display text-5xl text-teal">{ls.points_per_dollar}</span>
          <span className="text-xl font-display">point per $1</span>
          <span className="text-ink-soft">On grooms and shop orders, added once your visit is complete or your order is paid.</span>
        </div>
        <div className="card flex flex-col gap-2">
          <span className="font-display text-5xl text-teal">{ls.stamps_for_free_reward}</span>
          <span className="text-xl font-display">stamps</span>
          <span className="text-ink-soft">One stamp per groom. Your {ls.stamps_for_free_reward}th visit comes with a {ls.stamp_reward_name.toLowerCase()}.</span>
        </div>
        <div className="card flex flex-col gap-2">
          <span className="font-display text-5xl text-teal">{ls.referral_points}</span>
          <span className="text-xl font-display">bonus points</span>
          <span className="text-ink-soft">For every friend who signs up with your code and completes their first groom.</span>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <h2 className="text-3xl">Spend your points</h2>
        <div className="card flex flex-col divide-y divide-mint">
          {rewards.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="flex flex-col">
                <span className="font-semibold">{r.name}</span>
                {r.description && <span className="text-sm text-ink-soft">{r.description}</span>}
              </div>
              <span className="rounded-full bg-mint px-4 py-2 font-semibold text-teal">{r.cost_points} points</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/login" className="btn-primary">Join free</Link>
        <Link href="/account" className="btn-outline">I&apos;m a member</Link>
      </div>
    </div>
  );
}
