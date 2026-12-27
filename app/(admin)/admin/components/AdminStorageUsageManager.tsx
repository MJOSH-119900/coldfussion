'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAdminStorageUsageAction } from '../actions';

type Usage = Awaited<ReturnType<typeof getAdminStorageUsageAction>>;
const EGRESS_REFERENCE_BYTES = 5 * 1024 ** 3;

function formatBytes(bytes: number) {
    if (!Number.isFinite(bytes) || bytes < 0) return 'Unavailable';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${value.toFixed(1)} ${units[unit]}`;
}

export default function AdminStorageUsageManager() {
    const [usage, setUsage] = useState<Usage | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setUsage(await getAdminStorageUsageAction());
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not load Supabase usage.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { queueMicrotask(() => { void refresh(); }); }, [refresh]);

    return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-xl font-black">Database and image storage</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Current Supabase PostgreSQL database size and files stored in Supabase Storage. Product image usage is shown separately.</p></div>
            <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh usage'}</button>
        </div>
        {loading && <p role="status" className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">Loading Supabase usage…</p>}
        {!loading && error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Could not load usage: {error}</p><p className="mt-1 text-xs">The database connection needs read access to Supabase Storage metadata.</p><button type="button" onClick={() => void refresh()} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Try again</button></div>}
        {!loading && !error && usage && <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <article className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">PostgreSQL database</p><p className="mt-2 text-2xl font-black text-slate-950">{formatBytes(usage.databaseSizeBytes)}</p><p className="mt-1 text-xs text-slate-500">Database size including its tables and indexes</p></article>
                <article className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">All Storage files</p><p className="mt-2 text-2xl font-black text-slate-950">{formatBytes(usage.storageSizeBytes)}</p><p className="mt-1 text-xs text-slate-500">{usage.storageObjects.toLocaleString()} stored files across buckets</p></article>
                <article className="rounded-xl border border-violet-200 bg-violet-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-violet-700">Product images</p><p className="mt-2 text-2xl font-black text-violet-950">{formatBytes(usage.productImageSizeBytes)}</p><p className="mt-1 text-xs text-violet-800">{usage.productImageObjects.toLocaleString()} files in the product-images bucket</p></article>
            </div>
            <article className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div><h3 className="font-bold text-sky-950">Estimated Supabase egress · {usage.egressEstimate.period}</h3><p className="mt-1 text-xs text-sky-800">Browser-observed Supabase response bodies, compared with a 5 GB reference</p></div>
                    <p className="text-lg font-black text-sky-950">{formatBytes(usage.egressEstimate.bytes)} <span className="text-sm font-semibold text-sky-700">/ 5 GB</span></p>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-sky-100" role="progressbar" aria-label="Estimated egress relative to 5 GB reference" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(usage.egressEstimate.bytes / EGRESS_REFERENCE_BYTES * 100))}>
                    <div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.min(100, usage.egressEstimate.bytes / EGRESS_REFERENCE_BYTES * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs text-sky-800">{usage.egressEstimate.measuredResponses.toLocaleString()} responses measured · {usage.egressEstimate.unreadableResponses.toLocaleString()} requests with unavailable or ambiguous sizes · {usage.egressEstimate.trackedDays} days recorded this month</p>
                <p className="mt-3 text-xs leading-5 text-sky-900">This client-reported app-side estimate is not billing data and can be spoofed. Browser cache, cross-origin timing restrictions, and other Supabase traffic limit coverage; it cannot distinguish Supabase CDN cached from uncached egress. Use the Supabase organization Usage page for official totals.</p>
            </article>
            <p className="mt-4 text-xs text-slate-500">Last checked {new Date(usage.checkedAt).toLocaleString()} · Values are current usage estimates from database and Storage metadata; check Supabase billing/usage for official quota accounting.</p>
        </>}
    </section>;
}
