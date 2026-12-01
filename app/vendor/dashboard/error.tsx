'use client';

export default function VendorDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-black uppercase tracking-[.16em] text-amber-700">Vendor dashboard</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">We couldn’t load this page</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          A temporary server error stopped the dashboard from loading. Try again. If it continues, contact support and include the reference below.
        </p>
        {error.digest && <p className="mt-3 break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">Reference: {error.digest}</p>}
        <button type="button" onClick={reset} className="mt-5 rounded-xl bg-violet-700 px-5 py-3 text-sm font-bold text-white hover:bg-violet-800">
          Try again
        </button>
      </section>
    </main>
  );
}
