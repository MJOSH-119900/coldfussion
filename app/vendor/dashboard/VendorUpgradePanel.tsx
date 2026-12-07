'use client';

import { useCallback, useEffect, useState } from 'react';
import { createVendorUpgradeRequestAction, getVendorUpgradeRequestsAction } from '../../(admin)/admin/actions';
import type { Product } from '../../(public)/components/types/store';
import { getProductSubcategories, PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';

type UpgradeData = Awaited<ReturnType<typeof getVendorUpgradeRequestsAction>>;
type UpgradeKey = `plan:${string}` | 'extra_category' | 'extra_slots' | 'extra_image_views' | 'featured_boost' | 'both_listing_modes';
type CategoryRequestDetail = { subcategory: string };

const addonDescriptions: Record<string, string> = {
  extra_category: 'Unlock one new main category and add five permanent product slots for that category. Tell the admin which subcategory you plan to list.',
  extra_slots: 'Add five permanent product slots to one category already unlocked for your store. Unused slots stay with that category.',
  extra_image_views: 'Permanently raises the total photo limit on each product by the package quantity. The main photo counts toward the limit; for example, a 3-photo limit can become 4 total photos.',
  featured_boost: 'Promote one existing product in the rotating sponsored product banner on the storefront. The promotion starts after approval and lasts for the duration shown.',
  both_listing_modes: 'Unlock both ready-to-buy and custom made-to-order product forms. Your chosen mode stays active after admin payment approval.',
};

export default function VendorUpgradePanel({ products, renewalOnly = false }: { products: Product[]; renewalOnly?: boolean }) {
  const [data, setData] = useState<UpgradeData | null>(null);
  const [type, setType] = useState<UpgradeKey>('plan:monthly');
  const [categoriesToUnlock, setCategoriesToUnlock] = useState<string[]>([]);
  const [categoryDetails, setCategoryDetails] = useState<Record<string, CategoryRequestDetail>>({});
  const [category, setCategory] = useState('');
  const [productId, setProductId] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const refresh = useCallback(async () => {
    const nextData = await getVendorUpgradeRequestsAction();
    setData(nextData);
    return nextData;
  }, []);
  useEffect(() => {
    let active = true;
    let refreshing = false;
    let hasLoaded = false;
    const refreshData = async () => {
      if (!active || refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      try {
        await refresh();
        hasLoaded = true;
      } catch (error) {
        if (!hasLoaded) setMessage(error instanceof Error ? error.message : 'Could not load upgrade requests.');
        else console.error('Could not refresh vendor access and payment requests', error);
      } finally {
        refreshing = false;
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshData();
    };
    void refreshData();
    const interval = window.setInterval(() => { void refreshData(); }, 30000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refresh]);

  const plans = data?.pricing.plans || [];
  const addons = data?.pricing.addons || [];
  const selectedType = renewalOnly
    ? type.startsWith('plan:') && plans.some(plan => `plan:${plan.key}` === type) ? type : `plan:${plans[0]?.key || 'monthly'}` as UpgradeKey
    : type;
  const selectedPlan = selectedType.startsWith('plan:') ? plans.find(plan => `plan:${plan.key}` === selectedType) : undefined;
  const selectedAddon = addons.find(addon => addon.key === selectedType);
  const categoryAddonLimit = addons.find(item => item.key === 'extra_category')?.quantity || 1;
  const unlockedCategories = data?.entitlements?.allowed_categories || [];
  const lockedCategoryOptions = PRODUCT_MAIN_CATEGORIES.filter(value => !unlockedCategories.includes(value));
  const planOrAddonDescription = selectedPlan
    ? `${selectedPlan.duration_days} days of vendor access, ${selectedPlan.max_products} product slots and up to ${selectedPlan.max_product_images} total photos per product, including the main image.`
    : selectedAddon ? addonDescriptions[selectedAddon.key] : '';

  function chooseType(value: UpgradeKey) {
    setType(value);
    setMessage('');
    setCategoriesToUnlock([]);
    setCategoryDetails({});
    setCategory('');
    setProductId('');
  }

  async function submit() {
    const plan = selectedType.startsWith('plan:');
    const requestType = plan ? 'monthly_renewal' : selectedType;
    const details = Object.fromEntries(categoriesToUnlock.map(value => [value, categoryDetails[value] || { subcategory: '' }]));
    const value = plan
      ? selectedType.slice(5)
      : selectedType === 'extra_category'
        ? JSON.stringify({ categories: categoriesToUnlock, details })
        : selectedType === 'extra_slots' ? category
          : selectedType === 'featured_boost' ? productId : '';

    if (selectedType === 'extra_category') {
      if (categoriesToUnlock.length !== categoryAddonLimit) { setMessage(`Select ${categoryAddonLimit} ${categoryAddonLimit === 1 ? 'category' : 'categories'} for this package.`); return; }
      const missingDetails = categoriesToUnlock.find(value => !categoryDetails[value]?.subcategory);
      if (missingDetails) { setMessage(`Choose the subcategory you plan to list under ${missingDetails}.`); return; }
    }
    if (selectedType === 'extra_slots' && !category) { setMessage('Choose an unlocked category for the additional product slots.'); return; }
    if (selectedType === 'featured_boost' && !productId) { setMessage('Choose one of your products.'); return; }

    setWorking(true);
    setMessage('');
    try {
      const result = await createVendorUpgradeRequestAction(requestType, value);
      if (!result.success) { setMessage(result.error || 'Could not create this request.'); return; }
      setMessage(`Request created. Transfer â‚¦${result.amount_naira?.toLocaleString()} and include reference ${result.reference_code} in the narration. Admin transfer details are shown below.`);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create this request.'); }
    finally { setWorking(false); }
  }

  return <section className="mt-5 rounded-2xl border border-violet-200 bg-white p-5 shadow-sm sm:p-6">
    <div className="max-w-3xl">
      <p className="text-xs font-black uppercase tracking-[.16em] text-violet-700">{renewalOnly ? 'Restore your account' : 'Vendor plans and add-ons'}</p>
      <h2 className="mt-1 text-xl font-black">{renewalOnly ? 'Choose a subscription plan' : 'Choose what you need'}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Review the price and access included, then select a plan or add-on. After you submit, transfer using the details below and include the request reference in your narration. An admin will verify the payment.</p>
    </div>

    {data?.entitlements && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Your current access</p>
      <p className="mt-1 text-sm font-semibold text-slate-800">{data.entitlements.max_products ?? 'Legacy'} product slots <span className="px-1 text-slate-300">·</span> {unlockedCategories.length ? unlockedCategories.join(', ') : 'Existing product approvals'}</p>
      {(data.entitlements.subscription_started_at || data.entitlements.subscription_expires_at) && <p className="mt-2 text-sm text-slate-700">{data.entitlements.subscription_started_at && <>Starts {new Date(data.entitlements.subscription_started_at).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium' })}</>}{data.entitlements.subscription_started_at && data.entitlements.subscription_expires_at && ' | '}{data.entitlements.subscription_expires_at && <>Expires {new Date(data.entitlements.subscription_expires_at).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium' })}</>}</p>}
      {data.entitlements.subscription_expires_at && <p className="mt-1 text-xs text-amber-800">Renew before expiry to keep your adverts visible without an access gap.</p>}
      {data.entitlements.max_products !== null && <p className="mt-2 text-xs font-bold text-violet-800">Usage: {data.entitlements.published_products} of {data.entitlements.max_products} product slots used Â· {data.entitlements.remaining_product_slots} remaining Â· up to {data.entitlements.max_product_images || 3} total photos per product, including the main image.</p>}
      {!!Object.keys(data?.entitlements?.category_product_limits || {}).length && <p className="mt-2 text-xs text-slate-600">Category slot usage: {Object.entries(data?.entitlements?.category_product_limits || {}).map(([name, limit]) => `${name}: ${data?.entitlements?.category_product_usage?.[name] || 0}/${limit}`).join(' Â· ')}</p>}
    </div>}
    {data?.entitlements?.subscription_expires_at && <SubscriptionCountdown expiresAt={data.entitlements.subscription_expires_at}/>}
    {data?.entitlements?.subscription_plan && data.entitlements.subscription_expires_at && <aside className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="text-sm font-black text-amber-950">Subscription payment reminders</h3><p className="mt-1 text-xs leading-5 text-amber-900">Manual {data.entitlements.subscription_plan === 'annually' ? 'annual' : 'monthly'} plan reminders are scheduled for {data.entitlements.subscription_plan === 'annually' ? '30 days, 7 days, 2 days, and on the expiry date' : '7 days, 3 days, 1 day, and on the expiry date'}. Renew by submitting a bank transfer request above.</p>{data.reminders?.length ? <div className="mt-3 space-y-2">{data.reminders.map(reminder => <div key={reminder.id} className="rounded-lg border border-amber-100 bg-white px-3 py-2 text-xs"><p className="font-bold text-slate-800">{reminder.days_before_expiry === 0 ? 'Expiry day reminder' : `${reminder.days_before_expiry} days before expiry`}</p><p className="mt-1 text-slate-600">{reminder.email_status === 'sent' ? 'Email sent' : reminder.email_status === 'disabled' ? 'Dashboard reminder shown; email notifications are disabled' : reminder.email_status === 'not_configured' ? 'Dashboard reminder shown; email delivery is not configured' : reminder.email_status === 'failed' ? 'Dashboard reminder shown; email delivery failed' : 'Reminder scheduled'}</p></div>)}</div> : <p className="mt-2 text-xs text-amber-900">No reminder is due yet. These notices will appear here as the expiry date approaches.</p>}</aside>}

    <div className="mt-6">
      <h3 className="text-sm font-black text-slate-900">{renewalOnly ? 'Available subscription plans' : '1. Choose a subscription plan'}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map(plan => {
          const key = `plan:${plan.key}` as UpgradeKey;
          return <button key={plan.key} type="button" aria-pressed={selectedType === key} onClick={() => chooseType(key)} className={`rounded-xl border p-4 text-left transition ${selectedType === key ? 'border-violet-500 bg-violet-50 ring-2 ring-violet-100' : 'border-slate-200 hover:border-violet-300'}`}>
            <span className="flex items-start justify-between gap-2"><span className="font-black text-slate-950">{plan.label}</span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold text-violet-800">{plan.duration_days} days</span></span>
            <span className="mt-3 block text-2xl font-black text-slate-950">â‚¦{plan.price.toLocaleString()}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-600">{plan.max_products} product slots Â· {plan.max_product_images} total photos per product (main image included)</span>
          </button>;
        })}
        {!plans.length && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No subscription plans are available right now. Contact the administrator.</p>}
      </div>
    </div>

    {!renewalOnly && <div className="mt-6">
      <h3 className="text-sm font-black text-slate-900">2. Or choose a paid add-on</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {addons.map(addon => {
          const key = addon.key as UpgradeKey;
          return <button key={addon.key} type="button" aria-pressed={selectedType === key} onClick={() => chooseType(key)} className={`rounded-xl border p-4 text-left transition ${selectedType === key ? 'border-violet-500 bg-violet-50 ring-2 ring-violet-100' : 'border-slate-200 hover:border-violet-300'}`}>
            <span className="block font-black text-slate-950">{addon.key === 'extra_image_views' ? 'Extra images per product' : addon.label}</span>
            <span className="mt-2 block text-xl font-black text-slate-950">â‚¦{addon.price.toLocaleString()}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-600">{addonDescriptions[addon.key]}{addon.duration_days ? ` Active for ${addon.duration_days} days.` : ''}{addon.key === 'extra_category' ? ` Package includes ${addon.quantity} ${addon.quantity === 1 ? 'category' : 'categories'}.` : addon.key === 'extra_slots' ? ` Adds ${addon.quantity} product slots.` : addon.key === 'extra_image_views' ? ` Adds ${addon.quantity} image slot(s) per product.` : ''}</span>
          </button>;
        })}
        {!addons.length && <p className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">No add-ons are available right now.</p>}
      </div>
    </div>}

    <div className="mt-6 rounded-xl border border-slate-200 p-4 sm:p-5">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Your selection</p>
      <h3 className="mt-1 text-lg font-black text-slate-950">{selectedPlan?.label || (selectedAddon?.key === 'extra_image_views' ? 'Extra images per product' : selectedAddon?.label) || 'Select an available plan or add-on'}</h3>
      {selectedPlan && <p className="mt-1 text-sm font-bold text-violet-800">â‚¦{selectedPlan.price.toLocaleString()} Â· {selectedPlan.duration_days} days Â· {selectedPlan.max_products} product slots</p>}
      {selectedAddon && <p className="mt-1 text-sm font-bold text-violet-800">â‚¦{selectedAddon.price.toLocaleString()}{selectedAddon.duration_days ? ` Â· ${selectedAddon.duration_days} days` : ''}</p>}
      {planOrAddonDescription && <p className="mt-2 text-sm leading-6 text-slate-600">{planOrAddonDescription}</p>}
      {selectedType === 'extra_slots' && <p className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm leading-6 text-blue-900">The {selectedAddon?.quantity || 5} added slots are assigned to {category || 'the category you select'}; they do not unlock a new category.</p>}

      {selectedType === 'extra_category' && <div className="mt-4 space-y-4">
        <div><p className="text-sm font-bold text-slate-800">Choose {categoryAddonLimit} category {categoryAddonLimit === 1 ? 'to unlock' : 'categories to unlock'}</p><p className="mt-1 text-xs leading-5 text-slate-500">Already unlocked categories are omitted. Each approved new category includes five product slots for that category.</p></div>
        <div className="grid gap-2 sm:grid-cols-2">{lockedCategoryOptions.map(value => <label key={value} className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${categoriesToUnlock.includes(value) ? 'border-violet-400 bg-violet-50 font-bold text-violet-900' : 'border-slate-200 text-slate-700'}`}><input type="checkbox" checked={categoriesToUnlock.includes(value)} disabled={!categoriesToUnlock.includes(value) && categoriesToUnlock.length >= categoryAddonLimit} onChange={event => { setCategoriesToUnlock(current => event.target.checked ? [...current, value] : current.filter(item => item !== value)); }} className="accent-violet-700"/><span>{value}</span></label>)}</div>
        {!lockedCategoryOptions.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">All product categories are already unlocked for your account.</p>}
        {categoriesToUnlock.map(value => <fieldset key={value} className="grid gap-3 rounded-xl border border-violet-100 bg-violet-50/40 p-4">
          <legend className="px-1 text-sm font-black text-slate-900">{value} request details</legend>
          <label className="text-sm font-semibold text-slate-700">Subcategory you plan to list
            <select required value={categoryDetails[value]?.subcategory || ''} onChange={event => setCategoryDetails(current => ({ ...current, [value]: { subcategory: event.target.value } }))} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Choose subcategory</option>{getProductSubcategories(value).map(item => <option key={item} value={item}>{item}</option>)}</select>
          </label>
        </fieldset>)}
      </div>}
      {selectedType === 'extra_slots' && <label className="mt-4 block text-sm font-semibold text-slate-700">Category receiving the five new slots<select value={category} onChange={event => setCategory(event.target.value)} disabled={!unlockedCategories.length} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50"><option value="">{unlockedCategories.length ? 'Choose an unlocked category' : 'No categories unlocked yet'}</option>{unlockedCategories.map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
      {selectedType === 'featured_boost' && <label className="mt-4 block text-sm font-semibold text-slate-700">Product to feature<select value={productId} onChange={event => setProductId(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"><option value="">Choose one of your products</option>{products.map(product => <option key={product.id} value={product.id}>{product.title}</option>)}</select></label>}

      <button type="button" disabled={working || !selectedPlan && !selectedAddon} onClick={() => void submit()} className="mt-5 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50">{working ? 'Creating requestâ€¦' : selectedPlan ? 'Continue with this plan' : 'Continue with this add-on'}</button>
      {message && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium leading-6 text-amber-950">{message}</p>}
    </div>

    {data?.payment_instructions && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-amber-900">Bank transfer details</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">{data.payment_instructions}</p></div>}
    <section className="mt-5"><h3 className="text-sm font-black text-slate-900">Your purchases and requests</h3><div className="mt-2 space-y-2">{data?.requests.map(request => {
      const status = request.activation ? request.activation.active ? 'active' : 'expired' : request.status;
      const label = request.request_type === 'monthly_renewal' ? 'Subscription renewal' : request.request_type === 'extra_image_views' ? 'Extra images per product' : addons.find(item => item.key === request.request_type)?.label || request.request_type;
      return <article key={request.id} className="rounded-lg border border-slate-100 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{label} Â· {request.reference_code} Â· â‚¦{request.amount_naira.toLocaleString()}</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${status === 'active' ? 'bg-emerald-100 text-emerald-800' : status === 'approved' ? 'bg-emerald-100 text-emerald-800' : status === 'rejected' || status === 'expired' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>{status}</span></div>
        {request.activation && <p className={`mt-2 text-xs font-semibold ${request.activation.active ? 'text-emerald-800' : 'text-slate-500'}`}>{request.activation.message}</p>}
        {request.request_type === 'featured_boost' && request.activation && <p className="mt-1 text-xs text-slate-600">Reach: {(request.activation.impressions || 0).toLocaleString()} unique views Ã‚Â· {(request.activation.clicks || 0).toLocaleString()} clicks</p>}
        <p className="mt-1 text-[11px] text-slate-400">Requested {new Date(request.created_at).toLocaleDateString()}</p>
      </article>;
    })}{data && !data.requests.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">You donâ€™t have any payment requests yet.</p>}</div></section>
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
  if (remainingMs === null) return <p role="status" className="mt-2 text-xs text-slate-500">Calculating time until subscription expiryâ€¦</p>;
  if (remainingMs === 0) return <p role="status" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">Subscription time has expired. Submit a renewal request to restore access.</p>;
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return <p role="timer" aria-label={`${days} days, ${hours} hours, ${minutes} minutes, and ${seconds} seconds until subscription expiry`} className="mt-2 rounded-lg border border-violet-100 bg-white px-3 py-2 text-xs text-slate-700"><span className="font-bold">Time remaining:</span> {days}d {hours}h {minutes}m {seconds}s</p>;
}
