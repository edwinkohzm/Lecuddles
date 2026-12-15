import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-lc flex max-w-xl flex-col gap-4 py-20">
      <h1 className="text-4xl">Page not found</h1>
      <p className="text-lg text-ink-soft">This page has wandered off. Let&apos;s get you back.</p>
      <Link href="/" className="btn-primary self-start">Back to home</Link>
    </div>
  );
}
