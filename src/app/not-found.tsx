import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-20 text-center">
      <p className="text-sm font-semibold text-electric">404</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight">We could not find that page</h1>
      <p className="mt-3 text-muted">The link may be old, or the product may have been removed from the catalogue.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/search" className="inline-flex min-h-11 items-center rounded-full bg-electric px-5 text-sm font-semibold text-white">Search GizMatch</Link>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-semibold">Go to home</Link>
      </div>
    </div>
  );
}
