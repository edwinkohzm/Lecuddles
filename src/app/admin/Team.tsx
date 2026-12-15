"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Member = { id: string; full_name: string | null; email: string; role: "staff" | "owner" };

export function Team({ onMessage, myId }: { onMessage: (m: string) => void; myId: string }) {
  const sb = supabaseBrowser();
  const [team, setTeam] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"staff" | "owner">("staff");

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("owner_team");
    if (error) onMessage(error.message);
    setTeam((data ?? []) as Member[]);
  }, [sb, onMessage]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function setAccess(targetEmail: string, newRole: string, done: string) {
    const { error } = await sb.rpc("owner_set_role", { p_email: targetEmail, p_role: newRole });
    onMessage(error ? error.message : done);
    load();
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="card flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setAccess(email, role, `${email} now has ${role} access.`);
          setEmail("");
        }}
      >
        <h2 className="text-2xl">Give someone access</h2>
        <p className="text-sm text-ink-soft">They need to create an account on the website first, with the email you enter here.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="label">Email<input type="email" required className="input w-72" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <div className="flex gap-2">
            {(["staff", "owner"] as const).map((r) => (
              <button type="button" key={r} className={role === r ? "pill-on" : "pill-off"} onClick={() => setRole(r)}>
                {r === "staff" ? "Staff" : "Owner"}
              </button>
            ))}
          </div>
          <button className="btn-primary">Give access</button>
        </div>
        <ul className="list-disc pl-5 text-sm leading-relaxed text-ink-soft">
          <li><strong>Staff:</strong> bookings, customers, in-store points, shop orders and reward codes. Points they add wait for your approval.</li>
          <li><strong>Owner:</strong> everything staff can do, plus approvals, opening times and this team page.</li>
        </ul>
      </form>

      <div className="card flex flex-col gap-1">
        <h2 className="text-2xl">Team</h2>
        {team.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-mint py-3">
            <div className="flex flex-col">
              <span className="font-semibold">{m.full_name || m.email}{m.id === myId ? " (you)" : ""}</span>
              <span className="text-sm text-ink-soft">{m.email}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${m.role === "owner" ? "bg-teal text-white" : "bg-mint text-teal"}`}>{m.role}</span>
              {m.id !== myId && (
                <>
                  <button className="text-sm text-teal underline" onClick={() => setAccess(m.email, m.role === "owner" ? "staff" : "owner", "Access updated.")}>
                    Make {m.role === "owner" ? "staff" : "owner"}
                  </button>
                  <button
                    className="text-sm text-ink-soft underline"
                    onClick={() => confirm(`Remove admin access for ${m.email}?`) && setAccess(m.email, "customer", "Access removed.")}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
