'use client';

import { useEffect, useState } from 'react';
import { createVendorUpgradeRequestAction, getVendorUpgradeRequestsAction } from '../../(admin)/admin/actions';
import type { Product } from '../../(public)/components/types/store';
import { PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';

type UpgradeData = Awaited<ReturnType<typeof getVendorUpgradeRequestsAction>>;
type UpgradeKey = `plan:${string}` | 'extra_brand' | 'extra_category' | 'extra_slots' | 'extra_image_views' | 'featured_boost';

export default function VendorUpgradePanel({ products, renewalOnly = false }: { products: Product[]; renewalOnly?: boolean }) {
  const [data, setData] = useState<UpgradeData | null>(null);
  const [type, setType] = useState<UpgradeKey>('plan:monthly');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [productId, setProductId] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const refresh = async () => setData(await getVendorUpgradeRequestsAction());
  useEffect(() => { void refresh().catch(error => setMessage(error instanceof Error ? error.message : 'Could not load upgrade requests.')); }, []);

  const submit = async () => {
    const plan = type.startsWith('plan:');
    const requestType = plan ? 'monthly_renewal' : type;
    const value = plan ? type.slice(5) : type === 'extra_category' ? category : type === 'extra_brand' ? JSON.stringify({ category, brand }) : type === 'featured_boost' ? productId : '';
    if (type === 'extra_category' && !category) { setMessage('Choose the category to unlock.'); return; }
    if (type === 'extra_brand' && (!category || !brand.trim())) { setMessage('Choose a category and enter the brand name.'); return; }
    if (type === 'featured_boost' && !productId) { setMessage('Choose one of your products.'); return; }
    setWorking(true); setMessage('');
    try {
      const result = await createVendorUpgradeRequestAction(requestType, value);
      if (!result.success) { setMessage(result.error || 'Could not create this request.'); return; }
      setMessage(`Request created. Transfer ₦${result.amount_naira?.toLocaleString()} and include reference ${result.reference_code} in the narration. Admin transfer details are shown below.`);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create this request.'); }
    finally { setWorking(false); }
  };
  const plans = data?.pricing.plans || [];
  const addons = data?.pricing.addons || [];
  const activeType = renewalOnly ? `plan:${plans[0]?.key || 'monthly'}` as UpgradeKey : type;

  return <section className="mt-5 rounded-2xl border border-violet-200 bg-white p-5 shadow-sm">
    <h2 className="text-lg font-black">{renewalOnly ? 'Renew vendor access' : 'Plans and paid features'}</h2>
    <p className="mt-1 text-sm text-slate-600">Choose a subscription plan or add-on, make the bank transfer, and include its reference code in the narration. An admin reviews payment manually.</p>
    {data?.entitlements && <p className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-900">Slots: {data.entitlements.max_products ?? 'legacy access'} · Categories: {data.entitlements.allowed_categories?.join(', ') || 'existing product approvals'} · Brands: {data.entitlements.allowed_brands?.join(', ') || 'existing product approvals'}{data.entitlements.subscription_expires_at ? ` · Access expires ${new Date(data.entitlements.subscription_expires_at).toLocaleDateString()}` : ''}</p>}
    {data?.entitlements?.subscription_expires_at && <SubscriptionCountdown expiresAt={data.entitlements.subscription_expires_at}/>}
    {data?.entitlements?.subscription_plan && data.entitlements.subscription_expires_at && <aside className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="text-sm font-black text-amber-950">Subscription payment reminders</h3><p className="mt-1 text-xs leading-5 text-amber-900">Manual {data.entitlements.subscription_plan === 'annually' ? 'annual' : 'monthly'} plan reminders are scheduled for {data.entitlements.subscription_plan === 'annually' ? '30 days, 7 days, 2 days, and on the expiry date' : '7 days, 3 days, 1 day, and on the expiry date'}. Renew by submitting a bank transfer request above.</p>{data.reminders?.length ? <div className="mt-3 space-y-2">{data.reminders.map(reminder => <div key={reminder.id} className="rounded-lg border border-amber-100 bg-white px-3 py-2 text-xs"><p className="font-bold text-slate-800">{reminder.days_before_expiry === 0 ? 'Expiry day reminder' : `${reminder.days_before_expiry} days before expiry`}</p><p className="mt-1 text-slate-600">{reminder.email_status === 'sent' ? 'Email sent' : reminder.email_status === 'disabled' ? 'Dashboard reminder shown; email notifications are disabled' : reminder.email_status === 'not_configured' ? 'Dashboard reminder shown; email delivery is not configured' : reminder.email_status === 'failed' ? 'Dashboard reminder shown; email delivery failed' : 'Reminder scheduled'}</p></div>)}</div> : <p className="mt-2 text-xs text-amber-900">No reminder is due yet. These notices will appear here as the expiry date approaches.</p>}</aside>}
    <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="text-sm font-semibold text-slate-700">Plan or add-on<select value={activeType} onChange={event => setType(event.target.value as UpgradeKey)} disabled={renewalOnly} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><optgroup label="Subscription plans">{plans.map(plan => <option key={plan.key} value={`plan:${plan.key}`}>{plan.label} · ₦{plan.price.toLocaleString()} / {plan.duration_days} days</option>)}</optgroup>{!renewalOnly && <optgroup label="Paid features">{addons.map(addon => <option key={addon.key} value={addon.key}>{addon.label} · ₦{addon.price.toLocaleString()}{addon.duration_days ? ` / ${addon.duration_days} days` : ''}</option>)}</optgroup>}</select></label>
      {!renewalOnly && type === 'extra_category' && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Category to unlock<select value={category} onChange={event => setCategory(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Choose category</option>{PRODUCT_MAIN_CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label>}
      {!renewalOnly && type === 'extra_brand' && <><label className="text-sm font-semibold text-slate-700">Category<select value={category} onChange={event => setCategory(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Choose category</option>{(data?.entitlements?.allowed_categories || PRODUCT_MAIN_CATEGORIES).map(value => <option key={value}>{value}</option>)}</select></label><label className="text-sm font-semibold text-slate-700">Brand<input maxLength={80} value={brand} onChange={event => setBrand(event.target.value)} placeholder="Brand name" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label></>}
      {!renewalOnly && type === 'featured_boost' && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Product to feature<select value={productId} onChange={event => setProductId(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Choose product</option>{products.map(product => <option key={product.id} value={product.id}>{product.title}</option>)}</select></label>}
      <button type="button" disabled={working || !plans.length && (renewalOnly || type.startsWith('plan:'))} onClick={() => void submit()} className="self-end rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{working ? 'Creating request…' : 'I have paid / create request'}</button>
    </div>
    {message && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900">{message}</p>}
    {data?.payment_instructions && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-amber-900">Bank transfer details</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">{data.payment_instructions}</p></div>}
    <div className="mt-4 space-y-2">{data?.requests.map(request => <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 text-sm"><span className="font-semibold">{request.request_type === 'monthly_renewal' ? 'Subscription renewal' : addons.find(item => item.key === request.request_type)?.label || request.request_type} · {request.reference_code} · ₦{request.amount_naira.toLocaleString()}</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${request.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : request.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>{request.status}</span></div>)}</div>
  </section>;
}

function SubscriptionCountdown({ expiresAt }: { expiresAt: string }) {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  useEffect(() => {
    const expiry = Date.parse(expiresAt);
    if (!Number.isFinite(expiry)) return;
    const update = () => setRemainingMs(Math.max(0, expiry - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  if (remainingMs === null) return <p role="status" className="mt-2 text-xs text-slate-500">Calculating time until subscription expiry…</p>;
  if (remainingMs === 0) return <p role="status" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">Subscription time has expired. Submit a renewal request to restore access.</p>;
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return <p role="timer" aria-label={`${days} days, ${hours} hours, ${minutes} minutes, and ${seconds} seconds until subscription expiry`} className="mt-2 rounded-lg border border-violet-100 bg-white px-3 py-2 text-xs text-slate-700"><span className="font-bold">Time remaining:</span> {days}d {hours}h {minutes}m {seconds}s</p>;
}
