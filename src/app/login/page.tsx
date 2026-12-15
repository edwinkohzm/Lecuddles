"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/account";
  const [mode, setMode] = useState<"signin" | "signup">(params.get("ref") ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [referral, setReferral] = useState(params.get("ref") ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const sb = supabaseBrowser();
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMessage(error.message);
      router.push(next);
      router.refresh();
    } else {
      const site = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}`,
          data: { full_name: fullName, phone, ...(referral ? { referral_code: referral } : {}) },
        },
      });
      setBusy(false);
      if (error) return setMessage(error.message);
      if (data.session) {
        router.push(next);
        router.refresh();
      } else {
        setMessage("Check your email to confirm your account, then come back to log in.");
      }
    }
  }

  return (
    <div className="container-lc flex max-w-md flex-col gap-6 py-16">
      <h1 className="text-4xl">{mode === "signin" ? "Welcome back" : "Join Cuddle Rewards"}</h1>
      <div className="flex gap-2">
        <button className={mode === "signin" ? "pill-on" : "pill-off"} onClick={() => setMode("signin")}>Log in</button>
        <button className={mode === "signup" ? "pill-on" : "pill-off"} onClick={() => setMode("signup")}>Create account</button>
      </div>
      <form onSubmit={submit} className="card flex flex-col gap-4">
        {mode === "signup" && (
          <>
            <label className="label">Your name<input className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
            <label className="label">Mobile number<input className="input" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          </>
        )}
        <label className="label">Email<input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="label">
          Password
          <input className="input" type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === "signup" && (
          <label className="label">Friend&apos;s referral code (optional)<input className="input uppercase" value={referral} onChange={(e) => setReferral(e.target.value)} /></label>
        )}
        {message && <p className="rounded-xl bg-mint p-3 text-sm">{message}</p>}
        <button className="btn-primary" disabled={busy}>{busy ? "Please wait…" : mode === "signin" ? "Log in" : "Create account"}</button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
