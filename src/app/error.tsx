"use client";

import Link from "next/link";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
      <h1 className="text-4xl">Something went wrong</h1>
      <p className="text-lg text-ink-soft">We couldn&apos;t load this page. Please try again in a moment.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={reset}>Try again</button>
        <Link href="/" className="btn-outline">Back to home</Link>
      </div>
    </div>
  );
}
