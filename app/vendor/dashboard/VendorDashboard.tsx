'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FaArrowLeft, FaArrowRight, FaBars, FaBoxOpen, FaGift, FaGaugeHigh, FaKey, FaReceipt, FaShieldHalved, FaStore, FaXmark } from 'react-icons/fa6';
import {
  getVendorOrdersAction,
  getVendorProfileAction,
  getVendorStatsAction,
  updateOrderStatus,
  updateVendorWhatsAppAction,
} from '../../../lib/marketplace';
import { deleteProductAction, getVendorProductAccessAction, getVendorProductsAction } from '../../(admin)/admin/actions';
import { Order, Product, VendorProductAccess } from '../../(public)/components/types/store';
import ProductForm from '../../(admin)/admin/components/ProductForm';
import VendorProductAccessSection from './VendorProductAccessSection';
import VendorUpgradePanel from './VendorUpgradePanel';
import VendorReceiptConfirmation from './VendorReceiptConfirmation';
import VendorCustomAgreements from './VendorCustomAgreements';
import { useToast } from '../../components/ToastProvider';
import { logoutAction } from '../../actions/auth';
import { useBranding } from '../../(public)/components/BrandingProvider';
import AccountPasswordSecurity from '../../components/PasswordSecurity';
import UpgradeAnnouncement from '../../(public)/components/UpgradeAnnouncement';
import NotificationBell from '../../(public)/components/NotificationBell';
import VendorVerificationReplacementPanel from './VendorVerificationReplacementPanel';

const sections = [
  { id: 'Overview', label: 'Overview', icon: FaGaugeHigh },
  { id: 'Products', label: 'My products', icon: FaBoxOpen },
  { id: 'Product access', label: 'Product access', icon: FaKey },
  { id: 'Giveaways', label: 'Giveaways', icon: FaGift },
  { id: 'Orders', label: 'Orders', icon: FaReceipt },
  { id: 'Custom agreements', label: 'Custom agreements', icon: FaShieldHalved },
  { id: 'Profile', label: 'Store profile', icon: FaStore },
  { id: 'Security', label: 'Security', icon: FaShieldHalved },
] as const;
const sectionGroups = [
  { label: 'Workspace', items: [sections[0], sections[1], sections[2], sections[3], sections[4], sections[5]] },
  { label: 'Store settings', items: [sections[6]] },
  { label: 'Account', items: [sections[7]] },
];
type Section = typeof sections[number]['id'];

export default function VendorDashboard({ vendorId }: { vendorId: string }) {
  const router = useRouter();
  const { notify, confirm } = useToast();
  const { brand } = useBranding();
  const [section, setSection] = useState<Section>('Overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getVendorStatsAction>>>({ products: 0, active: 0, inventory: 0, enquiries: 0, pending: 0, confirmed: 0, sold: 0, revenue: 0 });
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productAccess, setProductAccess] = useState<VendorProductAccess | null>(null);
  const [productAccessError, setProductAccessError] = useState('');
  const [preferredRequestId, setPreferredRequestId] = useState('');
  const previousRequestStates = useRef(new Map<string, string>());
  const [editing, setEditing] = useState<Product>();
  const [whatsapp, setWhatsapp] = useState('');
  const [username, setUsername] = useState('');
  const [subscriptionDates, setSubscriptionDates] = useState<{ start: string; expiry: string; plan: string }>({ start: '', expiry: '', plan: '' });
  const [savingWhatsApp, setSavingWhatsApp] = useState(false);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sectionRestored, setSectionRestored] = useState(false);
  const [showVendorGuide, setShowVendorGuide] = useState(false);
  const [vendorGuideSlide, setVendorGuideSlide] = useState(0);

  const vendorGuide = [
    { title: `Welcome to ${brand.companyName}`, body: 'Your vendor workspace is where you manage your shop, products, customer enquiries, and orders. This short guide shows you where to start.', action: 'Let’s get started' },
    { title: 'Find your way around', body: 'Use the navigation to open Overview, My products, Product access, Giveaways, Orders, Store profile, and Security. Overview brings your activity and next steps together.', action: 'Next: add products' },
    { title: 'List products with confidence', body: 'Open My products to create or update listings. Product access shows your category permissions, remaining slots, and requests that need admin approval. Only publish products covered by an available permission.', action: 'Next: manage orders' },
    { title: 'Manage customers and orders', body: 'Customer questions go to your store WhatsApp contact. Review new orders in Orders, acknowledge them, update their progress, and confirm completed sales when finished. Keep your Store profile WhatsApp number current.', action: 'Next: plans and add-ons' },
    { title: 'Plans and add-ons', body: 'Open Product access to review subscription plans and available add-ons, such as more product slots, categories, or image views. Submit a request there and track its status in the same workspace.', action: 'Finish guide' },
  ];

  useEffect(() => {
    try {
      const key = `vendor-guide-seen:${vendorId}`;
      if (window.localStorage.getItem(key) !== 'true') queueMicrotask(() => setShowVendorGuide(true));
    } catch { queueMicrotask(() => setShowVendorGuide(true)); }
  }, [vendorId]);

  useEffect(() => {
    if (!showVendorGuide || vendorGuideSlide >= 4) return;
    const timer = window.setTimeout(() => setVendorGuideSlide(current => Math.min(4, current + 1)), 7000);
    return () => window.clearTimeout(timer);
  }, [showVendorGuide, vendorGuideSlide]);

  function closeVendorGuide() {
    setShowVendorGuide(false);
    try { window.localStorage.setItem(`vendor-guide-seen:${vendorId}`, 'true'); } catch { /* The guide can still be reopened from the header. */ }
  }

  function advanceVendorGuide() {
    if (vendorGuideSlide < vendorGuide.length - 1) setVendorGuideSlide(current => current + 1);
    else closeVendorGuide();
  }

  useEffect(() => {
    try {
      const savedSection = window.sessionStorage.getItem('vendor-dashboard-section') as Section | null;
      if (savedSection && sections.some(item => item.id === savedSection)) queueMicrotask(() => setSection(savedSection));
    } catch { /* Keep the default section when browser storage is unavailable. */ }
    queueMicrotask(() => setSectionRestored(true));
  }, []);

  useEffect(() => {
    if (sectionRestored) {
      try { window.sessionStorage.setItem('vendor-dashboard-section', section); }
      catch { /* Dashboard navigation still works without browser storage. */ }
    }
  }, [section, sectionRestored]);

  const refresh = async () => {
    try {
      const [statsResult, ordersResult, productsResult, profile, access] = await Promise.all([
        getVendorStatsAction(), getVendorOrdersAction(), getVendorProductsAction(), getVendorProfileAction(), getVendorProductAccessAction(),
      ]);
      setStats(statsResult);
      setOrders(ordersResult);
      setProducts(productsResult);
      setWhatsapp(profile?.whatsapp_number || '');
      setUsername(profile?.username || '');
      setSubscriptionDates({ start: profile?.subscription_started_at || '', expiry: profile?.subscription_expires_at || '', plan: profile?.subscription_plan || '' });
      setProductAccess(access);
      setProductAccessError(access ? '' : 'Product upload policy is missing. Contact an administrator; uploads remain disabled until it is fixed.');
      setPreferredRequestId('');
    } catch (error) {
      console.error('Could not refresh vendor workspace', error);
      notify('error', error instanceof Error ? error.message : 'Could not refresh vendor workspace.', 'Refresh failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { queueMicrotask(() => { void refresh(); }); }, []);

  useEffect(() => {
    let active = true;
    let checking = false;
    const refreshAccess = async () => {
      if (!active || checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const [access, freshOrders, freshStats] = await Promise.all([getVendorProductAccessAction(), getVendorOrdersAction(), getVendorStatsAction()]);
        if (active) {
          setProductAccess(access);
          setProductAccessError(access ? '' : 'Product upload policy is missing. Contact an administrator; uploads remain disabled until it is fixed.');
          setOrders(freshOrders);
          setStats(freshStats);
        }
      } catch (error) {
        console.error('Could not refresh vendor product permissions', error);
      } finally {
        checking = false;
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshAccess();
    };
    const interval = window.setInterval(() => { void refreshAccess(); }, 30000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    if (!productAccess) return;
    const nextStates = new Map<string, string>();
    for (const request of productAccess.requests) {
      const state = `${request.status}:${request.admin_comment || ''}`;
      const previousState = previousRequestStates.current.get(request.request_id);
      if (previousState?.startsWith('pending:') && request.status === 'approved') {
        notify('success', `Your request for ${request.product_name} was approved. Publish only the proposed product.`, 'Product request approved');
      } else if (previousState?.startsWith('pending:') && request.status === 'rejected') {
        notify('error', request.admin_comment || `Your request for ${request.product_name} was rejected.`, 'Product request rejected');
      } else if (previousState?.startsWith('approved:') && request.status === 'revoked') {
        notify('error', request.admin_comment || `The product permission for ${request.product_name} was revoked.`, 'Product permission revoked');
      }
      nextStates.set(request.request_id, state);
    }
    previousRequestStates.current = nextStates;
  }, [productAccess, notify]);

  async function logout() {
    await logoutAction();
    router.push('/vendor/login');
    router.refresh();
  }

  async function saveWhatsApp() {
    setSavingWhatsApp(true);
    const result = await updateVendorWhatsAppAction(whatsapp);
    setSavingWhatsApp(false);
    if (!result.success) {
      notify('error', result.error || 'Could not update WhatsApp number', 'Profile update');
      return;
    }
    notify('success', 'Your customer WhatsApp number has been updated.', 'Profile saved');
  }

  async function deleteProduct(product: Product) {
    const accepted = await confirm({
      title: 'Delete this product?',
      message: 'This removes the product from your store. Order history will remain intact.',
      confirmText: 'Delete product',
      cancelText: 'Keep product',
      danger: true,
    });
    if (!accepted) return;
    setDeletingProductId(product.id);
    try {
      const result = await deleteProductAction(product.id);
      if (!result.success) throw new Error(result.error || 'Could not delete this product.');
      if (editing?.id === product.id) setEditing(undefined);
      notify('success', 'The product was removed from your store.', 'Product deleted');
      await refresh();
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Could not delete this product.', 'Delete failed');
    } finally {
      setDeletingProductId(null);
    }
  }

  async function changeOrderStatus(orderId: string, status: Order['status'], successMessage: string, title: string) {
    const result = await updateOrderStatus(orderId, status);
    if (!result.success) {
      notify('error', result.error || 'Unable to update order', 'Order update');
      return;
    }
    notify('success', successMessage, title);
    await refresh();
  }

  const statCards = stats ? [
    ['Products', stats.products], ['Inventory', stats.inventory], ['Enquiries', stats.enquiries],
    ['Pending orders', stats.pending], ['Acknowledged / Processing', stats.confirmed],
    ['Completed sales', stats.sold], ['Revenue', `NGN ${Number(stats.revenue || 0).toLocaleString()}`],
  ] : [];
  const canPublishProduct = Boolean(productAccess && productAccess.remaining_permissions > 0);
  const permissionRevision = productAccess
    ? `${productAccess.initial_permission_available}-${productAccess.approved_requests.map(request => request.request_id).join(',')}`
    : 'unavailable';
  const publishApprovedProduct = (requestId?: string) => {
    setPreferredRequestId(requestId || '');
    setEditing(undefined);
    setSection('Products');
  };
  const selectSection = (nextSection: Section) => {
    setSection(nextSection);
    setMobileMenuOpen(false);
  };

  return (
    <div className="h-screen overflow-hidden bg-slate-50 text-slate-900">
      <div className="flex h-screen min-h-0">
        <aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-950 p-5 text-white md:flex">
          <div className="mb-8 shrink-0">
            <div className="flex items-center gap-2">{brand.logo && <img src={brand.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain"/>}<p className="text-2xl font-black">{brand.companyName}<span className="text-violet-400">.</span></p></div>
            <p className="mt-1 text-xs text-slate-400">Vendor workspace</p>
          </div>
          <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Vendor dashboard navigation">
            {sectionGroups.map(group => <div key={group.label}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">{group.label}</p>
              <div className="space-y-1">{group.items.map(item => (
                <button key={item.id} onClick={() => selectSection(item.id)} aria-current={section === item.id ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition ${section === item.id ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/10"><item.icon aria-hidden="true" className={`h-3.5 w-3.5 ${section === item.id ? 'text-white' : 'text-violet-300'}`}/></span>{item.label}{item.id === 'Orders' && Number(stats?.pending || 0) > 0 && <span className="ml-auto rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">{stats.pending}</span>}
                </button>
              ))}</div>
            </div>)}
          </nav>
          <div className="mt-auto space-y-2">
            <Link href="/" className="block rounded-xl border border-slate-700 px-4 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800">View storefront</Link>
            <button type="button" onClick={logout} className="block w-full rounded-xl border border-red-900/60 px-4 py-3 text-center text-sm font-semibold text-red-300 hover:bg-red-950">Log out</button>
          </div>
        </aside>

        <main className="min-w-0 min-h-0 flex-1 overflow-y-auto">
          <UpgradeAnnouncement />
          <header className="sticky top-0 z-40 border-b border-slate-200 bg-slate-50/95 px-4 py-4 backdrop-blur sm:px-8 sm:py-5">
            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Open vendor navigation" aria-expanded={mobileMenuOpen} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm md:hidden">
                  <FaBars aria-hidden="true" className="h-5 w-5 text-violet-700"/>
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Vendor workspace{username && <span className="ml-2 normal-case tracking-normal text-slate-500">@{username}</span>}</p>
                  <h1 className="mt-1 text-2xl font-black sm:text-3xl">{section}</h1>
                  <p className="mt-1 hidden text-sm text-slate-500 sm:block">Manage your listings, customer orders and store contact details.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <NotificationBell audience="vendors"/>
                <button type="button" onClick={() => { setVendorGuideSlide(0); setShowVendorGuide(true); }} className="rounded-xl border border-violet-200 bg-white px-3 py-2 text-sm font-bold text-violet-800 shadow-sm hover:bg-violet-50">Vendor guide</button>
                <Link href="/" className="hidden rounded-xl bg-white px-4 py-2 text-sm font-bold shadow-sm ring-1 ring-slate-200 sm:inline-flex">Storefront</Link>
                <button type="button" onClick={() => void refresh()} className="hidden rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold shadow-sm sm:inline-flex">Refresh</button>
                <button type="button" onClick={logout} className="hidden rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-bold text-red-600 shadow-sm hover:bg-red-50 sm:inline-flex">Log out</button>
              </div>
            </div>
          </header>
          {mobileMenuOpen && <div className="fixed inset-0 z-50 bg-slate-950/50 md:hidden">
            <aside role="dialog" aria-modal="true" aria-label="Vendor navigation" className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-slate-950 p-5 text-white shadow-2xl">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div><div className="flex items-center gap-2">{brand.logo && <img src={brand.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain"/>}<p className="text-xl font-black">{brand.companyName}<span className="text-violet-400">.</span></p></div><p className="mt-1 text-xs text-slate-400">Vendor workspace</p></div>
                <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close vendor navigation" className="rounded-lg p-2 text-slate-300 hover:bg-slate-800">
                  <FaXmark aria-hidden="true" className="h-5 w-5 text-rose-400"/>
                </button>
              </div>
              <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Vendor dashboard navigation">
                {sectionGroups.map(group => <div key={group.label}>
                  <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">{group.label}</p>
                  <div className="space-y-1">{group.items.map(item => (
                    <button key={item.id} onClick={() => selectSection(item.id)} aria-current={section === item.id ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition ${section === item.id ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-current/10"><item.icon aria-hidden="true" className={`h-3.5 w-3.5 ${section === item.id ? 'text-white' : 'text-violet-300'}`}/></span>{item.label}{item.id === 'Orders' && Number(stats?.pending || 0) > 0 && <span className="ml-auto rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">{stats.pending}</span>}
                    </button>
                  ))}</div>
                </div>)}
              </nav>
              <div className="mt-auto space-y-2 border-t border-slate-800 pt-4">
                <Link href="/" onClick={() => setMobileMenuOpen(false)} className="block rounded-xl border border-slate-700 px-4 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800">View storefront</Link>
                <button type="button" onClick={() => { setMobileMenuOpen(false); void refresh(); }} className="block w-full rounded-xl border border-slate-700 px-4 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800">Refresh dashboard</button>
                <button type="button" onClick={logout} className="block w-full rounded-xl border border-red-900/60 px-4 py-3 text-center text-sm font-semibold text-red-300 hover:bg-red-950">Log out</button>
              </div>
            </aside>
            <button type="button" aria-label="Close vendor navigation" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 z-0 cursor-default"/>
          </div>}

          <div className="p-4 sm:p-8">
            <VendorVerificationReplacementPanel />
            {section === 'Overview' && <>
              {subscriptionDates.start && subscriptionDates.expiry && <section className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-amber-800">{subscriptionDates.plan ? `${subscriptionDates.plan} subscription` : 'Vendor access'}</p><h2 className="mt-1 text-lg font-black text-slate-950">Your access dates</h2><div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-700"><span><strong>Starts:</strong> {new Date(subscriptionDates.start).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium' })}</span><span><strong>Expires:</strong> {new Date(subscriptionDates.expiry).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium' })}</span></div><p className="mt-2 max-w-2xl text-sm leading-5 text-amber-900">Renew before expiry so your adverts stay visible and your store access continues without a gap.</p></div><button type="button" onClick={() => setSection('Product access')} className="rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-bold text-amber-950">Renew or view plans</button></div>
              </section>}
              <section className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-200 bg-violet-50 p-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Photo tip</p>
                  <h2 className="mt-1 text-lg font-black text-slate-950">Great photos help products get noticed</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Post clear, well-lit pictures of the actual item. A clean background and a few useful angles help customers feel confident and can attract more buyers.</p>
                </div>
                <button type="button" onClick={() => { setEditing(undefined); setPreferredRequestId(''); setSection(canPublishProduct ? 'Products' : 'Product access'); if (canPublishProduct) requestAnimationFrame(() => document.getElementById('vendor-product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-700">{canPublishProduct ? 'Add product' : 'View product access'}</button>
              </section>
              {productAccessError && <p role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">{productAccessError}</p>}
              {productAccess && <section className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div><p className="text-xs font-bold uppercase tracking-[.16em] text-violet-700">Product permission</p><p className="mt-1 font-black">{productAccess.main_category} / {productAccess.subcategory}</p><p className="mt-1 text-sm text-slate-500">{productAccess.published_products} published | {productAccess.remaining_permissions} permission(s) remaining</p></div>
                <button type="button" onClick={() => setSection('Product access')} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-bold text-violet-800">View requests and access</button>
              </section>}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {statCards.map(([label, value]) => <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-black">{value}</p></div>)}
              </div>
              <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-black">Recent products</h2><p className="mt-1 text-sm text-slate-500">Your current storefront listings</p></div><button onClick={() => setSection('Products')} className="text-sm font-bold text-violet-700">Manage products &rarr;</button></div>
                  <div className="mt-4 space-y-3">{products.slice(0, 5).map(product => <div key={product.id} className="flex items-center gap-3"><img src={product.images?.[0]} alt="" className="h-12 w-12 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{product.title}</p><p className="text-xs text-slate-500">{product.likes_count || 0} likes | {product.is_custom ? 'Custom · made to order' : `${product.available_quantity ?? 0} in stock`}</p></div><span className="text-xs font-bold">{product.is_custom ? 'Quote on enquiry' : `NGN ${product.price.toLocaleString()}`}</span></div>)}{!products.length && <p className="py-6 text-center text-sm text-slate-500">No products published yet.</p>}</div>
                </section>
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-black">Recent orders</h2><p className="mt-1 text-sm text-slate-500">Track buyer requests and sales</p></div><button onClick={() => setSection('Orders')} className="text-sm font-bold text-violet-700">View orders &rarr;</button></div>
                  <div className="mt-4 space-y-3">{orders.slice(0, 5).map(order => <div key={order.order_id} className="flex items-center justify-between gap-3 rounded-xl border p-3"><div className="min-w-0"><p className="truncate text-sm font-bold">{order.order_id}</p><p className="text-xs text-slate-500">{order.customer_name || 'Customer'} | {new Date(order.created_at).toLocaleDateString()}</p></div><span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">{order.status}</span></div>)}{!orders.length && <p className="py-6 text-center text-sm text-slate-500">No marketplace orders yet.</p>}</div>
                </section>
              </div>
            </>}

            {section === 'Giveaways' && <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
              <div><h2 className="text-xl font-black text-emerald-900">My giveaway announcements</h2><p className="mt-1 text-sm text-slate-500">Shoppers see these as clickable storefront announcements and in a limited-time giveaway pop-up.</p></div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">{products.filter(product => product.giveaway).map(product => <article key={product.id} className="overflow-hidden rounded-xl border border-emerald-100">
                {product.images?.[0] && <img src={product.images[0]} alt="" className="h-40 w-full object-cover"/>}
                <div className="p-4"><p className="font-black">{product.title}</p><p className="mt-1 text-sm text-slate-600">{product.giveaway_announcement || `${product.title} is currently featured as a giveaway.`}</p><div className="mt-3 flex gap-2"><Link href={`/product/${product.id}`} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:border-violet-400">View product</Link><button type="button" onClick={() => { setSection('Products'); setEditing(product); }} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700">Edit</button></div></div>
              </article>)}{!products.some(product => product.giveaway) && <p className="py-8 text-center text-sm text-slate-500 md:col-span-2">No giveaways yet. Mark one of your products as a giveaway from My products.</p>}</div>
            </section>}

            {section === 'Product access' && (productAccess
              ? <><VendorProductAccessSection access={productAccess} onRefresh={refresh} onPublishApproved={publishApprovedProduct}/><VendorUpgradePanel products={products}/></>
              : <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">{productAccessError || 'Product upload policy is unavailable. Contact an administrator.'}</p>)}

            {section === 'Products' && <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">My products ({products.length})</h2><p className="mt-1 text-sm text-slate-500">Published products appear in the admin product catalogue.</p></div><div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"><button type="button" onClick={() => void refresh()} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 sm:w-auto">Refresh</button><button type="button" onClick={() => { setEditing(undefined); setPreferredRequestId(''); if (canPublishProduct) requestAnimationFrame(() => document.getElementById('vendor-product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); else setSection('Product access'); }} className="w-full rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700 sm:w-auto">{canPublishProduct ? '+ Add product' : 'View product access'}</button></div></div>
                <div className="mt-5 space-y-3">
                  {products.map(product => <article key={product.id} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-violet-200 hover:shadow-md sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="flex min-w-0 items-center gap-4">
                      {product.images?.[0]
                        ? <img src={product.images[0]} className="h-16 w-16 shrink-0 rounded-xl bg-slate-100 object-cover" alt=""/>
                        : <div aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-violet-50 text-xs font-black text-violet-500">IMG</div>}
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-950">{product.title}</p>
                        <p className="mt-1 truncate text-xs font-semibold text-violet-700">{product.category} / {product.subcategory || 'No subcategory'}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">{product.likes_count || 0} likes <span className="px-1 text-slate-300">|</span> {product.condition === 'spare-part' ? 'Spare part' : product.condition || 'New'} <span className="px-1 text-slate-300">|</span> {product.location || 'Location not set'}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">{product.is_custom ? 'Custom · quote on enquiry' : `NGN ${product.size_prices?.length ? `From ${Math.min(...product.size_prices.map(v => v.price)).toLocaleString()}` : product.price.toLocaleString()}`}</span>
                          {!product.is_custom && <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">Stock: {product.available_quantity ?? 0}</span>}
                          <span className={`rounded-full px-2 py-1 font-semibold ${product.is_custom ? 'bg-violet-50 text-violet-700' : (product.available_quantity ?? 0) > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{product.is_custom ? 'Made to order' : (product.available_quantity ?? 0) > 0 ? 'Available' : 'Out of stock'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <button type="button" onClick={() => setEditing(product)} className="min-w-20 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-bold text-violet-800 transition hover:border-violet-400 hover:bg-violet-100">Edit</button>
                      <button type="button" disabled={deletingProductId === product.id} onClick={() => void deleteProduct(product)} className="min-w-20 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-wait disabled:opacity-50">{deletingProductId === product.id ? 'Deleting...' : 'Delete'}</button>
                    </div>
                  </article>)}
                  {!products.length && <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">No products yet. Use Add product to publish your first listing.</p>}
                </div>
              </section>
              <div id="vendor-product-form" className="min-w-0 scroll-mt-28 xl:sticky xl:top-28 xl:self-start">
                {productAccess && (editing || canPublishProduct)
                  ? <ProductForm key={editing?.id || `new-product-${permissionRevision}-${preferredRequestId}`} currentVendorId={vendorId} editProduct={editing} products={products} vendorProductAccess={productAccess} preferredRequestId={preferredRequestId} onSuccess={async () => { setEditing(undefined); await refresh(); }} onCancel={() => { setEditing(undefined); setPreferredRequestId(''); }}/>
                  : <div role={productAccessError ? 'alert' : 'status'} className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{productAccessError || 'No upload permission remains. Submit a product request and wait for admin approval before publishing another listing.'}<button type="button" onClick={() => setSection('Product access')} className="mt-3 block font-bold text-violet-700">Manage product access &rarr;</button></div>}
              </div>
            </div>}

            {section === 'Custom agreements' && <VendorCustomAgreements/>}
            {section === 'Orders' && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-black">Orders</h2><p className="mt-1 text-sm text-slate-500">WhatsApp handoffs and order progress</p></div><span className="text-sm text-slate-500">{orders.length} order(s)</span></div>
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">New requests appear as pending. Acknowledge orders you can fulfill; reject or cancel if the buyer does not proceed. Stock is deducted only when you confirm a completed sale.</p>
              <div className="mt-4 space-y-3">{orders.map(order => <div key={order.order_id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-black">{order.order_id}</p><p className="text-xs text-slate-500">Checkout: {order.checkout_id || 'N/A'} | {new Date(order.created_at).toLocaleString()} | {order.customer_name || 'Customer'}{order.customer_phone ? ` | ${order.customer_phone}` : ''}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{order.status}</span></div>
                <div className="mt-3 space-y-1 text-sm">{order.items.map((item, index) => <p key={`${item.product_id}-${index}`}>{item.product_name}{item.selected_size ? ` (${item.selected_size})` : ''} x {item.quantity} - NGN {item.subtotal.toLocaleString()}</p>)}</div>
                <p className="mt-2 font-black">NGN {order.total.toLocaleString()}</p>
                {order.customer_received_at && <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Customer confirmed receipt | {new Date(order.customer_received_at).toLocaleString()}</p>}
                {!order.customer_received_at && order.receipt_confirmation_sent_at && <p className="mt-3 text-xs font-semibold text-amber-700">Receipt confirmation link sent | awaiting customer</p>}
                <div className="mt-3 flex flex-wrap gap-2">{order.status === 'Pending' && <button onClick={() => changeOrderStatus(order.order_id, 'Acknowledged', 'You acknowledged this order.', 'Order acknowledged')} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white">Acknowledge order</button>}{order.status === 'Acknowledged' && <button onClick={() => changeOrderStatus(order.order_id, 'Processing', 'Order moved to processing.', 'Order updated')} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">Start processing</button>}{order.status === 'Processing' && <button onClick={() => changeOrderStatus(order.order_id, 'Completing', 'Completed sale recorded and inventory deducted.', 'Sale completed')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Confirm completed sale</button>}{['Pending', 'Acknowledged', 'Processing'].includes(order.status) && <><button onClick={() => changeOrderStatus(order.order_id, 'Rejected', 'Order rejected.', 'Order updated')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600">Reject</button><button onClick={() => changeOrderStatus(order.order_id, 'Cancelled', 'Order cancelled.', 'Order updated')} className="rounded-lg border px-3 py-2 text-xs font-bold">Cancel</button></>}</div>
                {order.status === 'Sold' && !order.customer_received_at && <VendorReceiptConfirmation order={order}/>}
              </div>)}{!orders.length && <p className="py-10 text-center text-sm text-slate-500">No marketplace orders yet.</p>}</div>
            </section>}

            {section === 'Profile' && <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Store contact details</h2><p className="mt-1 text-sm text-slate-500">Customers use this WhatsApp number to contact you about products, availability and payment. A valid country-code number is required for buyer checkout.</p><label className="mt-5 block text-sm font-bold text-slate-700">Customer WhatsApp number<input required value={whatsapp} onChange={event => setWhatsapp(event.target.value)} inputMode="tel" placeholder="2348012345678" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm"/></label><p className="mt-2 text-xs text-slate-500">Use your active WhatsApp number with country code, e.g. 2348012345678.</p><button disabled={savingWhatsApp} onClick={saveWhatsApp} className="mt-4 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{savingWhatsApp ? 'Saving...' : 'Save WhatsApp number'}</button></section>}
            {section === 'Security' && <AccountPasswordSecurity role="vendor" />}
            {loading && <p className="mt-6 text-center text-sm text-slate-500">Loading your vendor workspace...</p>}
          </div>
        </main>
      </div>
      {showVendorGuide && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm" role="presentation">
        <section role="dialog" aria-modal="true" aria-labelledby="vendor-guide-title" className="my-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="bg-gradient-to-br from-violet-800 via-violet-700 to-indigo-900 p-6 text-white sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <p className="text-xs font-black uppercase tracking-[.2em] text-violet-200">Vendor welcome · {vendorGuideSlide + 1} of {vendorGuide.length}</p>
              <button type="button" onClick={closeVendorGuide} aria-label="Close vendor guide" className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><FaXmark aria-hidden="true" className="h-4 w-4"/></button>
            </div>
            <h2 id="vendor-guide-title" className="mt-5 text-3xl font-black tracking-tight sm:text-4xl">{vendorGuide[vendorGuideSlide].title}</h2>
            <p aria-live="polite" className="mt-4 min-h-24 text-sm leading-7 text-violet-50 sm:text-base">{vendorGuide[vendorGuideSlide].body}</p>
            <div className="mt-7 flex justify-center gap-2" aria-label={`Guide progress: ${vendorGuideSlide + 1} of ${vendorGuide.length}`}>
              {vendorGuide.map((slide, index) => <span key={slide.title} className={`h-1 w-8 rounded-full transition-colors ${index <= vendorGuideSlide ? 'bg-white' : 'bg-white/30'}`}/>) }
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
            <button type="button" onClick={() => setVendorGuideSlide(current => Math.max(0, current - 1))} disabled={vendorGuideSlide === 0} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:invisible"><FaArrowLeft aria-hidden="true" className="h-3 w-3"/>Previous</button>
            {vendorGuideSlide === vendorGuide.length - 1 && <button type="button" onClick={() => { closeVendorGuide(); setSection('Product access'); }} className="rounded-xl border border-violet-200 px-4 py-2.5 text-sm font-bold text-violet-800 hover:bg-violet-50">Explore plans and add-ons</button>}
            <button type="button" onClick={advanceVendorGuide} className="inline-flex items-center gap-2 rounded-xl bg-violet-700 px-5 py-3 text-sm font-bold text-white hover:bg-violet-800">{vendorGuideSlide === vendorGuide.length - 1 ? 'Close guide' : vendorGuide[vendorGuideSlide].action}<FaArrowRight aria-hidden="true" className="h-3 w-3"/></button>
          </div>
        </section>
      </div>}
    </div>
  );
}
