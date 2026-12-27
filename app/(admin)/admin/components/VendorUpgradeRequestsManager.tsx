'use client';

import { useEffect, useState } from 'react';
import { getAdminVendorUpgradeRequestsAction, reviewVendorUpgradeRequestAction } from '../actions';
import { useToast } from '../../../components/ToastProvider';

type Request = Awaited<ReturnType<typeof getAdminVendorUpgradeRequestsAction>>[number];
const labels: Record<string, string> = { monthly_renewal: 'Subscription renewal', extra_brand: 'Legacy brand request', extra_category: 'New category + five slots', extra_slots: 'Five slots in a category', extra_image_views: 'Extra images per product', featured_boost: 'Featured product boost' };

export default function VendorUpgradeRequestsManager() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [working, setWorking] = useState('');
  const { notify, prompt } = useToast();
  const reload = async () => {
    setLoadError('');
    try {
      setRequests(await getAdminVendorUpgradeRequestsAction());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load upgrade requests.';
      setLoadError(message);
      throw error;
    }
  };
  useEffect(() => { queueMicrotask(() => { void reload().catch(error => notify('error', error instanceof Error ? error.message : 'Could not load upgrade requests.', 'Load failed')).finally(() => setLoading(false)); }); }, []);
  const decide = async (request: Request, approve: boolean) => {
    const note = await prompt({ title: `${approve ? 'Approve' : 'Reject'} payment request`, message: `${request.reference_code} · ${approve ? 'Add an optional admin note.' : 'Add an optional reason for rejection.'}`, placeholder: approve ? 'Optional admin note' : 'Optional rejection reason', confirmText: approve ? 'Approve request' : 'Reject request', danger: !approve });
    if (note === null) return;
    setWorking(request.id);
    try {
      const result = await reviewVendorUpgradeRequestAction(request.id, approve, note);
      if (!result.success) { notify('error', result.error || 'Could not review this request.', 'Review failed'); return; }
      notify('success', `${request.reference_code} ${approve ? 'approved' : 'rejected'}.`, 'Request reviewed');
      await reload();
    } catch (error) { notify('error', error instanceof Error ? error.message : 'Could not review this request.', 'Review failed'); }
    finally { setWorking(''); }
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-xl font-black">Vendor add-on payments</h2>
    <p className="mt-1 text-sm text-slate-500">Match the transfer narration to its reference code, then approve or reject the request.</p>
    {loading && <p role="status" className="py-8 text-center text-sm text-slate-500">Loading vendor add-on requests…</p>}
    {!loading && loadError && <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Could not load vendor add-on requests: {loadError}</p><button type="button" onClick={() => { setLoading(true); void reload().catch(() => undefined).finally(() => setLoading(false)); }} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Try again</button></div>}
    {!loading && !loadError && !requests.length && <p className="py-8 text-center text-sm text-slate-500">There are no pending vendor add-on payments.</p>}
    {!loading && !loadError && <div className="mt-4 space-y-3">{requests.map(request => {
      let detail = request.requested_value;
      try {
        const purchase = JSON.parse(request.requested_value);
        if (purchase.planKey) detail = `${purchase.planKey} plan · ${purchase.durationDays} days · ${purchase.quantity} product slots`;
        else if (request.request_type === 'extra_brand') { const value = JSON.parse(purchase.value); detail = [value.category, value.subcategory, value.brand ? `Brand: ${value.brand}` : ''].filter(Boolean).join(' · '); }
        else if (request.request_type === 'extra_category') {
          let categories: string[];
          try {
            const parsed = JSON.parse(purchase.value);
            categories = Array.isArray(parsed.categories) ? parsed.categories : [purchase.value];
            detail = categories.map((category: string) => {
              const requested = parsed.details?.[category];
              return [category, requested?.subcategory, requested?.brand ? `Brand: ${requested.brand}` : ''].filter(Boolean).join(' · ');
            }).join(' | ');
          } catch { categories = [purchase.value]; detail = categories.join(', '); }
        }
        else if (request.request_type === 'featured_boost') detail = `${purchase.value} · ${purchase.durationDays} days`;
        else if (purchase.value !== undefined) detail = `${purchase.value}${purchase.quantity ? ` · ${purchase.quantity} units` : ''}`;
      } catch { if (!detail) detail = '30 day extension'; }
      return <article key={request.id} className="rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black text-slate-900">{labels[request.request_type] || request.request_type} · ₦{request.amount_naira.toLocaleString()}</p><p className="mt-1 text-sm text-slate-600">{request.vendor_name} · {request.email}</p><p className="mt-1 text-xs text-slate-500">Value: {detail || '30 day extension'} · {new Date(request.created_at).toLocaleString()}</p></div><span className="rounded-lg bg-amber-100 px-3 py-1.5 font-mono text-sm font-black text-amber-900">{request.reference_code}</span></div>
        <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={working === request.id} onClick={() => void decide(request, true)} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Approve transfer</button><button type="button" disabled={working === request.id} onClick={() => void decide(request, false)} className="rounded-lg border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Reject</button></div>
      </article>;
    })}</div>}
  </section>;
}
