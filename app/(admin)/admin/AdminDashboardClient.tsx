'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { BannerSettings, Order, OwnerAbout, Product, VendorAdminOverview } from '../../(public)/components/types/store';
import { getLatestProductIds } from '../../../lib/latest-products';
import ProductForm from './components/ProductForm';
import {
    approveVendorRequestAction,
    deleteProductAction,
    getMarketplaceStatsAction,
    getBannerSettingsAction,
    getAdminCustomerContentCountAction,
    getMusicTracksAction,
    getOwnerAboutAction,
    getProductsAction,
    getProductVendorContextAction,
    getVendorRequestsAction,
    getVendorsAction,
    deleteVendorAction,
    revokeVendorProductAction,
    rejectVendorRequestAction,
    getVendorApplicationSettingsAction,
    updateVendorStatusAction,
    getSubAdminsAction,
    inviteSubAdminAction,
    revokeSubAdminAction,
    deleteSubAdminAction,
    extendVendorAccessAction,
    resendVendorSetupEmailAction,
    generateVendorWhatsAppSetupLinkAction,
} from './actions';
import { logoutAction } from '../../actions/auth';
import { useRouter } from 'next/navigation';
import { useToast } from '../../components/ToastProvider';
import { getAdminOrdersAction, updateOrderStatus } from '../../../lib/marketplace';
import CustomerInboxManager from './components/CustomerInboxManager';
import BackupManager from './components/BackupManager';
import AdminStorageUsageManager from './components/AdminStorageUsageManager';
import AccountPasswordSecurity from '../../components/PasswordSecurity';
import { useBranding } from '../../(public)/components/BrandingProvider';
import VendorProductRequestsManager from './components/VendorProductRequestsManager';
import VendorUpgradeRequestsManager from './components/VendorUpgradeRequestsManager';
import CustomOrderAgreementsManager from './components/CustomOrderAgreementsManager';
import AccountRecoveryManager from './components/AccountRecoveryManager';
import VendorVerificationReplacementManager, { VendorVerificationReplacementRequestControl } from './components/VendorVerificationReplacementManager';
import NotificationManager from './components/NotificationManager';
import AdminSettingsSection from './components/AdminSettingsSection';
import { getProductSubcategories, isValidProductCategoryPair, normalizeSelectedProductSubcategory, OTHER_SUBCATEGORY_PREFIX, PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';
import { DEFAULT_VENDOR_ONBOARDING_SETTINGS, type VendorOnboardingSettings } from '../../../lib/vendor-onboarding';
import type { IconType } from 'react-icons';
import { FaArrowRight, FaArrowUpRightFromSquare, FaBars, FaBell, FaBoxOpen, FaChartLine, FaClipboardList, FaDatabase, FaFileCsv, FaGaugeHigh, FaGear, FaGift, FaHardDrive, FaHeart, FaInbox, FaPuzzlePiece, FaReceipt, FaShieldHalved, FaUsers, FaUserShield, FaXmark } from 'react-icons/fa6';

const VENDOR_LIST_PAGE_SIZE = 20;
const navGroups = [
    { label: 'Dashboard', items: ['Overview'] },
    { label: 'Store management', items: ['Vendors', 'Vendor Add-ons', 'Products', 'Vendor Product Requests', 'Custom agreements', 'Orders', 'Giveaways'] },
    { label: 'Insights', items: ['Analytics', 'Reports'] },
    { label: 'Customer care', items: ['Inbox', 'Notifications'] },
    { label: 'Administration', items: ['Settings', 'Backups', 'Storage usage', 'Security', 'Sub-admins'] },
];
const navIcons: Record<string, IconType> = {
    Overview: FaGaugeHigh,
    Vendors: FaUsers,
    'Vendor Add-ons': FaPuzzlePiece,
    Products: FaBoxOpen,
    'Vendor Product Requests': FaClipboardList,
    'Custom agreements': FaShieldHalved,
    Orders: FaReceipt,
    Giveaways: FaGift,
    Analytics: FaChartLine,
    Reports: FaFileCsv,
    Inbox: FaInbox,
    Notifications: FaBell,
    Settings: FaGear,
    Backups: FaDatabase,
    'Storage usage': FaHardDrive,
    Security: FaShieldHalved,
    'Sub-admins': FaUserShield,
};
const PAGE_SIZE = 8;
export default function DashboardPortal({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
    const [allProducts, setAllProducts] = useState<Product[]>([]);
    const [latestCheckNow, setLatestCheckNow] = useState(() => Date.now());
    const [marketplace, setMarketplace] = useState<Awaited<ReturnType<typeof getMarketplaceStatsAction>> | null>(null);
    const [musicTracks, setMusicTracks] = useState<Awaited<ReturnType<typeof getMusicTracksAction>>>([]);
    const [bannerSettings, setBannerSettings] = useState<BannerSettings>({ slides: [], intervalValue: 5, intervalUnit: 'seconds', featuredProductIds: [] });
    const [ownerAbout, setOwnerAbout] = useState<OwnerAbout>();
    const [inboxCount, setInboxCount] = useState(0);
    const [productsLoading, setProductsLoading] = useState(true);
    const [productLoadError, setProductLoadError] = useState('');
    const [dashboardDataError, setDashboardDataError] = useState('');
    const [editingProduct, setEditingProduct] = useState<Product | undefined>();
    const [productDetails, setProductDetails] = useState<Product | null>(null);
    const [productVendorContext, setProductVendorContext] = useState<Awaited<ReturnType<typeof getProductVendorContextAction>> | null>(null);
    const [productDetailsLoading, setProductDetailsLoading] = useState(false);
    const [section, setSection] = useState('Products');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('All');
    const [availability, setAvailability] = useState('All');
    const [page, setPage] = useState(1);
    const [isPending, startTransition] = useTransition();
    const { notify, confirm } = useToast();
    const router = useRouter();
    const { brand } = useBranding();
    const [subAdmins, setSubAdmins] = useState<Array<{id:string;email:string;created_at:string}>>([]);
    const [subAdminsLoading, setSubAdminsLoading] = useState(true);
    const [subAdminsLoadError, setSubAdminsLoadError] = useState('');
    const [subAdminEmail, setSubAdminEmail] = useState('');
    const [subAdminMessage, setSubAdminMessage] = useState('');
    const [subAdminBusy, setSubAdminBusy] = useState(false);
    const [sectionRestored, setSectionRestored] = useState(false);
    useEffect(() => {
        const timer = window.setInterval(() => setLatestCheckNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);
    const latestProductIds = useMemo(
        () => getLatestProductIds(allProducts, latestCheckNow),
        [allProducts, latestCheckNow],
    );
    useEffect(() => {
        try {
            const savedSection = window.sessionStorage.getItem('admin-dashboard-section');
            const availableSections = navGroups.flatMap(group => group.items).filter(item => item !== 'Sub-admins' || isSuperAdmin);
            if (savedSection && availableSections.includes(savedSection)) queueMicrotask(() => setSection(savedSection));
        } catch { /* Keep the default section when browser storage is unavailable. */ }
        queueMicrotask(() => setSectionRestored(true));
    }, [isSuperAdmin]);
    useEffect(() => {
        if (sectionRestored) {
            try { window.sessionStorage.setItem('admin-dashboard-section', section); }
            catch { /* Dashboard navigation still works without browser storage. */ }
        }
    }, [section, sectionRestored]);
    const reloadSubAdmins = useCallback(async () => {
        setSubAdminsLoadError('');
        try { setSubAdmins(await getSubAdminsAction()); }
        catch (error) { const message = error instanceof Error ? error.message : 'Could not load sub-admins.'; setSubAdminsLoadError(message); throw error; }
        finally { setSubAdminsLoading(false); }
    }, []);
    useEffect(() => { queueMicrotask(() => { if (isSuperAdmin) void reloadSubAdmins().catch(() => undefined); else setSubAdminsLoading(false); }); }, [isSuperAdmin, reloadSubAdmins]);
    const knownReceiptConfirmations = useRef<Set<string> | null>(null);
    const reloadDashboardData = useCallback(async () => {
        setProductsLoading(true);
        setProductLoadError('');
        setDashboardDataError('');
        try {
            const [products, stats, tracks, banners, about] = await Promise.all([
                getProductsAction(), getMarketplaceStatsAction(), getMusicTracksAction(), getBannerSettingsAction(), getOwnerAboutAction(),
            ]);
            setAllProducts(products);
            setMarketplace(stats);
            setMusicTracks(tracks);
            setBannerSettings(banners);
            setOwnerAbout(about);
        } catch (error) {
            console.error('Could not load admin dashboard data', error);
            const message = error instanceof Error ? error.message : 'Could not load admin dashboard data.';
            setDashboardDataError(message);
            setProductLoadError(message);
            notify('error', message, 'Dashboard data loading failed');
        } finally {
            setProductsLoading(false);
        }
    }, [notify]);
    useEffect(() => { queueMicrotask(() => { void reloadDashboardData(); }); }, [reloadDashboardData]);
    useEffect(() => {
        let active = true;
        const refreshInboxCount = () => {
            void getAdminCustomerContentCountAction().then(count => {
                if (active)
                    setInboxCount(count);
            }).catch(error => console.error('Could not refresh customer inbox count', error));
        };
        refreshInboxCount();
        const interval = window.setInterval(refreshInboxCount, 30000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, []);
    useEffect(() => {
        let active = true;
        let checking = false;
        const checkCustomerReceipts = async () => {
            if (checking) return;
            checking = true;
            try {
                const orders = await getAdminOrdersAction();
                if (!active) return;
                const confirmed = orders.filter(order => order.customer_received_at);
                const currentIds = new Set(confirmed.map(order => order.order_id));
                const previousIds = knownReceiptConfirmations.current;
                if (previousIds) {
                    for (const order of confirmed) {
                        if (!previousIds.has(order.order_id)) {
                            notify('success', `Customer confirmed receipt for order ${order.order_id}.`, 'Receipt confirmed');
                        }
                    }
                }
                knownReceiptConfirmations.current = currentIds;
            } catch (error) {
                console.error('Could not check customer receipt confirmations', error);
            } finally {
                checking = false;
            }
        };
        void checkCustomerReceipts();
        const interval = window.setInterval(() => { void checkCustomerReceipts(); }, 30000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [notify]);
    const filteredProducts = useMemo(() => allProducts, [allProducts]);
    const categories = useMemo(() => Array.from(new Set(filteredProducts.map(p => p.category).filter(Boolean))).sort(), [filteredProducts]);
    const searchedProducts = useMemo(() => {
        const term = query.trim().toLowerCase();
        return filteredProducts.filter(p => {
            const matchesSearch = !term || [p.title, p.category, ...(p.tags || [])].join(' ').toLowerCase().includes(term);
            const matchesCategory = category === 'All' || p.category === category;
            const matchesAvailability = availability === 'All' || (availability === 'Available' ? p.is_available && (p.available_quantity || 0) > 0 : !p.is_available || (p.available_quantity || 0) <= 0);
            return matchesSearch && matchesCategory && matchesAvailability;
        });
    }, [filteredProducts, query, category, availability]);
    const totalPages = Math.max(1, Math.ceil(searchedProducts.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const paginatedProducts = searchedProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
    const updateFilters = (setter: (value: string) => void, value: string) => {
        setter(value);
        setPage(1);
    };
    const goToProductPage = (nextPage: number) => {
        setPage(nextPage);
        document.getElementById('admin-products-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const refresh = (savedProduct: Product) => {
        setAllProducts(current => {
            const exists = current.some(p => p.id === savedProduct.id);
            return exists ? current.map(p => p.id === savedProduct.id ? savedProduct : p) : [...current, savedProduct];
        });
        setEditingProduct(undefined);
        setPage(1);
    };
    const handleDelete = async (id: string) => {
        const accepted = await confirm({ title: 'Delete this product?', message: 'This removes the product from the storefront. This action cannot be undone.', confirmText: 'Delete product', cancelText: 'Keep product', danger: true });
        if (!accepted)
            return;
        startTransition(async () => {
            try {
                const result = await deleteProductAction(id);
                if (!result.success) {
                    notify('error', 'The delete action did not complete.', 'Product not deleted');
                    return;
                }
                setAllProducts(prev => prev.filter(p => p.id !== id));
                if (editingProduct?.id === id)
                    setEditingProduct(undefined);
                setPage(current => Math.min(current, Math.max(1, Math.ceil((searchedProducts.length - 1) / PAGE_SIZE))));
                notify('success', 'The product has been removed from your catalog.', 'Product deleted');
            }
            catch (error) {
                notify('error', error instanceof Error ? error.message : 'Could not delete product.', 'Delete failed');
            }
        });
    };
    const openProductDetails = async (product: Product) => {
        setProductDetails(product);
        setProductVendorContext(null);
        setProductDetailsLoading(true);

        try {
            const context = await getProductVendorContextAction(product.id);
            setProductVendorContext(context);
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not load the vendor context.', 'Product details');
        } finally {
            setProductDetailsLoading(false);
        }
    };
    const giveawayCount = filteredProducts.filter(p => p.giveaway).length;
    const totalAvailable = filteredProducts.reduce((sum, p) => sum + (p.available_quantity || 0), 0);
    const selectSection = (item: string) => {
        setSection(item);
        setPage(1);
        setMobileMenuOpen(false);
    };
    const logout = async () => {
        await logoutAction();
        router.push('/admin/login');
        router.refresh();
    };
    return (<div className="h-screen overflow-hidden bg-slate-50 text-slate-900">
      <div className="flex h-screen min-h-0">
        <aside className="hidden h-screen w-64 shrink-0 border-r border-slate-200 bg-slate-950 p-5 text-white md:flex md:flex-col">
          <div className="mb-8 shrink-0"><div className="flex items-center gap-2">{brand.logo && <img src={brand.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain"/>}<p className="text-2xl font-black">{brand.companyName}<span className="text-violet-400">.</span></p></div><p className="mt-1 text-xs text-slate-400">Admin control panel</p></div>
          <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Admin dashboard navigation">{navGroups.map(group => <div key={group.label}><p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">{group.label}</p><div className="space-y-1">{group.items.filter(item => item !== 'Sub-admins' || isSuperAdmin).map(item => { const Icon = navIcons[item]; return <button key={item} onClick={() => selectSection(item)} aria-current={section === item ? 'page' : undefined} className={`w-full rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition ${section === item ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}><span className="flex items-center justify-between gap-2"><span className="flex items-center gap-3"><Icon aria-hidden="true" className={`h-4 w-4 ${section === item ? 'text-white' : 'text-violet-300'}`}/>{item}</span>{item === 'Inbox' && inboxCount > 0 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white">{inboxCount}</span>}</span></button>; })}</div></div>)}</nav>
          <div className="mt-auto space-y-2">
            <Link href="/" className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800">View storefront <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3 text-violet-300"/></Link>
            <button type="button" onClick={logout} className="block w-full rounded-xl border border-red-900/60 px-4 py-3 text-center text-sm font-semibold text-red-300 hover:bg-red-950">Log out</button>
          </div>
        </aside>

        <main className="min-w-0 min-h-0 flex-1 overflow-y-auto">
          <header className="sticky top-0 z-40 border-b border-slate-200 bg-slate-50/95 px-4 py-4 backdrop-blur sm:px-8 sm:py-5">
            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Open admin navigation" aria-expanded={mobileMenuOpen} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm md:hidden">
                  <FaBars aria-hidden="true" className="h-5 w-5 text-violet-700"/>
                </button>
                <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Admin</p><h1 className="mt-1 text-2xl font-black sm:text-3xl">{section}</h1><p className="mt-1 hidden text-sm text-slate-500 sm:block">Manage products and storefront announcements. No private account data is displayed here.</p></div>
              </div>
              <div className="flex items-center gap-2">
                <Link href="/" className="hidden items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold shadow-sm ring-1 ring-slate-200 sm:inline-flex">Storefront <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3 text-violet-700"/></Link>
                <button type="button" onClick={logout} className="hidden rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-bold text-red-600 shadow-sm hover:bg-red-50 sm:inline-flex">Log out</button>
              </div>
            </div>
          </header>
          {mobileMenuOpen && <div className="fixed inset-0 z-50 bg-slate-950/50 md:hidden">
            <aside role="dialog" aria-modal="true" aria-label="Admin navigation" className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-slate-950 p-5 text-white shadow-2xl">
              <div className="mb-6 flex items-start justify-between gap-3">
                <div><div className="flex items-center gap-2">{brand.logo && <img src={brand.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain"/>}<p className="text-xl font-black">{brand.companyName}<span className="text-violet-400">.</span></p></div><p className="mt-1 text-xs text-slate-400">Admin control panel</p></div>
                <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close admin navigation" title="Close admin navigation" className="rounded-lg p-2 text-slate-300 hover:bg-slate-800">
                  <FaXmark aria-hidden="true" className="h-5 w-5 text-rose-400"/>
                </button>
              </div>
              <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Admin dashboard navigation">{navGroups.map(group => <div key={group.label}><p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">{group.label}</p><div className="space-y-1">{group.items.filter(item => item !== 'Sub-admins' || isSuperAdmin).map(item => { const Icon = navIcons[item]; return <button key={item} onClick={() => selectSection(item)} aria-current={section === item ? 'page' : undefined} className={`w-full rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition ${section === item ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}><span className="flex items-center justify-between gap-2"><span className="flex items-center gap-3"><Icon aria-hidden="true" className={`h-4 w-4 ${section === item ? 'text-white' : 'text-violet-300'}`}/>{item}</span>{item === 'Inbox' && inboxCount > 0 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white">{inboxCount}</span>}</span></button>; })}</div></div>)}</nav>
              <div className="mt-auto space-y-2 border-t border-slate-800 pt-4">
                <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-center text-sm font-semibold text-slate-300 hover:bg-slate-800">View storefront <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3 text-violet-300"/></Link>
                <button type="button" onClick={logout} className="block w-full rounded-xl border border-red-900/60 px-4 py-3 text-center text-sm font-semibold text-red-300 hover:bg-red-950">Log out</button>
              </div>
            </aside>
            <button type="button" aria-label="Close admin navigation" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 z-0 cursor-default"/>
          </div>}

          <div className="p-4 sm:p-8">
            {dashboardDataError && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Some dashboard data could not be loaded: {dashboardDataError}</p><button type="button" onClick={() => void reloadDashboardData()} className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Retry dashboard data</button></div>}
            {section === 'Overview' && (productsLoading ? <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading dashboard metrics…</p> : dashboardDataError ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">Dashboard metrics could not be loaded. Use Retry dashboard data above.</p> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Stat title="Products" value={filteredProducts.length}/><Stat title="Available units" value={totalAvailable}/><Stat title="Giveaways" value={giveawayCount}/><Stat title="Completed sales" value={marketplace?.completedSales || 0}/><Stat title="Revenue" value={marketplace?.revenue || 0}/></div>)}

            {section === 'Vendors' && <VendorSection />}
            {section === 'Settings' && <AdminSettingsSection brand={brand} banners={bannerSettings} about={ownerAbout} music={musicTracks} products={allProducts} productsLoading={productsLoading}/>}
            {section === 'Vendor Add-ons' && <VendorUpgradeRequestsManager />}
            {section === 'Vendor Product Requests' && <VendorProductRequestsManager />}
            {section === 'Custom agreements' && <CustomOrderAgreementsManager />}
            {section === 'Orders' && <OrdersSection />}
            {section === 'Analytics' && (productsLoading ? <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading product analytics…</p> : dashboardDataError ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">Analytics data could not be loaded. Use Retry dashboard data above.</p> : <AnalyticsSection products={allProducts}/>)}
            {section === 'Reports' && <ReportsSection />}

            {section === 'Giveaways' && <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><h2 className="font-black text-emerald-900">Giveaway announcements</h2><p className="mt-1 text-sm text-emerald-800">Manage giveaway listings from the product editor. Shoppers see clickable announcements and a limited-time giveaway pop-up.</p><div className="mt-4 grid gap-3">{productsLoading ? <p role="status" className="text-sm text-emerald-700">Loading product data…</p> : dashboardDataError ? <p role="alert" className="text-sm text-rose-700">Giveaway data could not be loaded. Use Retry dashboard data above.</p> : <>{filteredProducts.filter(p => p.giveaway).map(p => <article key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-emerald-200"><div><p className="font-bold">{p.title}</p><p className="mt-1 text-sm text-slate-600">{p.giveaway_announcement || 'Giveaway item announced.'}</p></div><div className="flex gap-2"><Link href={`/product/${p.id}`} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:border-violet-400">View product</Link><button type="button" onClick={() => { setSection('Products'); setEditingProduct(p); }} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700">Edit</button></div></article>)}{!giveawayCount && <p className="text-sm text-emerald-700">No giveaway items announced yet.</p>}</>}</div></div>}

            {section === 'Backups' && <BackupManager isSuperAdmin={isSuperAdmin} />}
            {section === 'Storage usage' && <AdminStorageUsageManager />}

            {section === 'Inbox' && <CustomerInboxManager onInboxCountChange={setInboxCount} />}
            {section === 'Notifications' && <NotificationManager />}

            {section === 'Security' && <><AccountPasswordSecurity role="admin"/><AccountRecoveryManager/></>}
            {section === 'Sub-admins' && isSuperAdmin && <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-xl font-black">Sub-admin accounts</h2><p className="mt-1 text-sm text-slate-600">Create a sub-admin account by email. They receive a link to set a password, then sign in at the admin login to use the admin dashboard. The original setup-token account remains the super admin.</p><form className="mt-5 flex flex-wrap gap-2" onSubmit={async event => { event.preventDefault(); setSubAdminBusy(true); const result = await inviteSubAdminAction(subAdminEmail); setSubAdminBusy(false); setSubAdminMessage(result.success ? 'Sub-admin account created. An account setup link has been sent by email.' : result.error || 'Could not create sub-admin.'); if (result.success) { setSubAdminEmail(''); void reloadSubAdmins().catch(() => undefined); } }}><input type="email" required value={subAdminEmail} onChange={event => setSubAdminEmail(event.target.value)} placeholder="subadmin@example.com" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3"/><button disabled={subAdminBusy} className="rounded-xl bg-slate-950 px-5 py-3 font-bold text-white disabled:opacity-50">{subAdminBusy ? 'Sending…' : 'Invite sub-admin'}</button></form>{subAdminMessage && <p role="status" className="mt-3 text-sm text-slate-700">{subAdminMessage}</p>}<div className="mt-5 divide-y divide-slate-100">{subAdminsLoading ? <p role="status" className="py-4 text-sm text-slate-500">Loading sub-admin accounts…</p> : subAdminsLoadError ? <div role="alert" className="py-4 text-sm text-rose-700"><p>Could not load sub-admin accounts: {subAdminsLoadError}</p><button type="button" onClick={() => { setSubAdminsLoading(true); void reloadSubAdmins().catch(() => undefined); }} className="mt-2 rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold">Try again</button></div> : subAdmins.map(user => <article key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-bold">{user.email}</p><p className="text-xs text-slate-500">Sub-admin</p></div><div className="flex gap-2"><button type="button" onClick={async () => { const result = await revokeSubAdminAction(user.id); setSubAdminMessage(result.success ? 'Sub-admin access revoked.' : result.error || 'Could not revoke access.'); if (result.success) void reloadSubAdmins().catch(() => undefined); }} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800">Revoke</button><button type="button" onClick={async () => { const accepted = await confirm({ title: 'Delete sub-admin?', message: `Permanently delete ${user.email}?`, confirmText: 'Delete account', danger: true }); if (!accepted) return; const result = await deleteSubAdminAction(user.id); setSubAdminMessage(result.success ? 'Sub-admin deleted.' : result.error || 'Could not delete account.'); if (result.success) void reloadSubAdmins().catch(() => undefined); }} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold text-rose-800">Delete</button></div></article>)}{!subAdminsLoading && !subAdminsLoadError && !subAdmins.length && <p className="py-4 text-sm text-slate-500">No active sub-admins.</p>}</div></section>}

            {section === 'Products' && <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="font-black">Products ({searchedProducts.length})</h2><p className="text-xs text-slate-500">Search, filter, paginate and manage storefront products.</p>{productsLoading && <p className="mt-1 text-xs font-semibold text-violet-600">Loading current catalog…</p>}</div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                      <button type="button" onClick={async () => { setProductsLoading(true); setProductLoadError(''); try { setAllProducts(await getProductsAction()); } catch (error) { const message = error instanceof Error ? error.message : 'Could not refresh products.'; setProductLoadError(message); notify('error', message, 'Refresh failed'); } finally { setProductsLoading(false); } }} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 sm:w-auto">Refresh</button>
                      <button type="button" onClick={() => { setEditingProduct(undefined); requestAnimationFrame(() => document.getElementById('admin-product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }} className="w-full rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700 sm:w-auto">+ Add product</button>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_160px]">
                    <div className="relative"><input value={query} onChange={e => updateFilters(setQuery, e.target.value)} placeholder="Search products, category or tags..." className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100" aria-label="Search products"/></div>
                    <select value={category} onChange={e => updateFilters(setCategory, e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500" aria-label="Filter by category"><option value="All">All categories</option>{categories.map(c => <option key={c} value={c}>{c}</option>)}</select>
                    <select value={availability} onChange={e => updateFilters(setAvailability, e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500" aria-label="Filter by availability"><option value="All">All availability</option><option value="Available">Available</option><option value="Unavailable">Unavailable</option></select>
                  </div>
                </div>

                <div id="admin-products-list" className="overflow-x-auto" aria-busy={productsLoading}>
                  <table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-400"><th className="px-3 py-3">Product</th><th className="px-3 py-3">Availability</th><th className="px-3 py-3">Price</th><th className="px-3 py-3">Flags</th><th className="px-3 py-3 text-right">Actions</th></tr></thead><tbody key={safePage} className="product-page-in">{!productsLoading && productLoadError && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-rose-700">Could not load products: {productLoadError}</td></tr>}{!productsLoading && !productLoadError && !searchedProducts.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">{allProducts.length ? 'No products match these filters.' : 'No products have been added yet.'}</td></tr>}{productsLoading && paginatedProducts.length === 0 ? Array.from({length: 5}, (_, index) => <tr key={`loading-${index}`} aria-hidden="true" className="border-b border-slate-100"><td className="px-3 py-4"><div className="flex items-center gap-3"><div className="h-11 w-11 animate-pulse rounded-lg bg-slate-200"/><div className="space-y-2"><div className="h-3 w-36 animate-pulse rounded bg-slate-200"/><div className="h-2 w-24 animate-pulse rounded bg-slate-100"/></div></div></td><td className="px-3 py-4"><div className="h-3 w-24 animate-pulse rounded bg-slate-100"/></td><td className="px-3 py-4"><div className="h-3 w-20 animate-pulse rounded bg-slate-100"/></td><td className="px-3 py-4"><div className="h-5 w-16 animate-pulse rounded bg-slate-100"/></td><td className="px-3 py-4"><div className="ml-auto h-7 w-20 animate-pulse rounded bg-slate-100"/></td></tr>) : paginatedProducts.map(p => <tr key={p.id} className="border-b border-slate-100 transition-colors duration-200 hover:bg-slate-50"><td className="px-3 py-4"><div className="flex items-center gap-3"><img src={p.images?.[0]} alt="" loading="lazy" className="h-11 w-11 rounded-lg object-cover"/><div><p className="font-bold">{p.title}</p><p className="flex items-center gap-1 text-xs text-slate-400">{p.category} · <FaHeart aria-hidden="true" className="h-3 w-3 text-rose-400"/> {p.likes_count || 0} likes{p.size_prices?.length ? ` · ${p.size_prices.length} sizes` : ''}</p></div></div></td><td className="px-3 py-4"><span className={p.is_custom ? 'font-semibold text-violet-700' : p.is_available ? 'text-emerald-600' : 'text-red-600'}>{p.is_custom ? 'Custom · made to order' : p.is_available ? `${p.available_quantity || 0} available` : 'Unavailable'}</span></td><td className="px-3 py-4"><span className="font-black">{p.is_custom ? 'Quote from maker' : p.size_prices?.length ? `From ₦${Math.min(...p.size_prices.map(v => v.price)).toLocaleString()}` : `₦${p.price.toLocaleString()}`}</span>{!p.is_custom && p.compare_at_price && <span className="ml-2 text-xs text-slate-400 line-through">₦{p.compare_at_price.toLocaleString()}</span>}</td><td className="px-3 py-4"><div className="flex flex-wrap gap-1">{p.is_custom && <span className="rounded bg-violet-100 px-2 py-1 text-[10px] font-bold text-violet-700">Custom</span>}{p.giveaway && <span className="rounded bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-700">Giveaway</span>}{latestProductIds.has(p.id) && <span className="rounded bg-blue-100 px-2 py-1 text-[10px] font-bold text-blue-700">Latest</span>}{p.is_top_selling && <span className="rounded bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-700">Top seller</span>}</div></td><td className="px-3 py-4"><div className="flex items-center justify-end gap-2"><button type="button" onClick={() => void openProductDetails(p)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:border-slate-400 hover:bg-slate-50">Details</button><button type="button" onClick={() => setEditingProduct(p)} className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 transition hover:border-violet-400 hover:bg-violet-100">Edit</button><button type="button" disabled={isPending} onClick={() => void handleDelete(p.id)} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-wait disabled:opacity-40">Delete</button></div></td></tr>)}</tbody></table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 sm:px-6">
                  <p className="text-xs text-slate-500">Showing {searchedProducts.length ? (safePage - 1) * PAGE_SIZE + 1 : 0}-{Math.min(safePage * PAGE_SIZE, searchedProducts.length)} of {searchedProducts.length}</p>
                  <div className="flex items-center gap-1"><button disabled={safePage === 1} onClick={() => goToProductPage(Math.max(1, safePage - 1))} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40">Previous</button>{Array.from({ length: totalPages }, (_, i) => i + 1).slice(Math.max(0, safePage - 3), safePage + 2).map(n => <button key={n} onClick={() => goToProductPage(n)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${n === safePage ? 'bg-violet-600 text-white' : 'border hover:border-violet-400'}`}>{n}</button>)}<button disabled={safePage === totalPages} onClick={() => goToProductPage(Math.min(totalPages, safePage + 1))} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40">Next</button></div>
                </div>
              </section>

              <div id="admin-product-form" className="min-w-0 scroll-mt-28 xl:sticky xl:top-28 xl:self-start">
                <ProductForm key={editingProduct ? `${editingProduct.id}-${editingProduct.price}-${editingProduct.compare_at_price ?? "none"}` : "new-product"} currentVendorId="admin" isAdmin editProduct={editingProduct} products={filteredProducts} onSuccess={refresh} onCancel={() => setEditingProduct(undefined)}/>
              </div>
            </div>}
          </div>
        </main>
      </div>
      {productDetails && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4" role="dialog" aria-modal="true" aria-label="Product and vendor details">
        <button type="button" aria-label="Close product details" onClick={() => setProductDetails(null)} className="absolute inset-0 cursor-default"/>
        <section className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-violet-600">Product details</p><h2 className="mt-1 text-2xl font-black text-slate-950">{productDetails.title}</h2><p className="mt-1 font-mono text-xs text-slate-500">{productDetails.id}</p></div><button type="button" onClick={() => setProductDetails(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold hover:border-violet-400">Close</button></div>
          <div className="mt-5 grid gap-5 md:grid-cols-[180px_minmax(0,1fr)]"><img src={productDetails.images?.[0]} alt="" className="h-44 w-full rounded-xl bg-slate-100 object-cover"/><div className="grid gap-3 text-sm sm:grid-cols-2"><p><span className="font-semibold">Category:</span> {productDetails.category} / {productDetails.subcategory || '—'}</p><p><span className="font-semibold">Price:</span> ₦{productDetails.price.toLocaleString()}</p><p><span className="font-semibold">Availability:</span> {productDetails.is_available ? `${productDetails.available_quantity || 0} available` : 'Unavailable'}</p><p><span className="font-semibold">Condition:</span> {productDetails.condition || 'Not specified'}</p><p className="sm:col-span-2"><span className="font-semibold">Description:</span> {productDetails.description || '—'}</p></div></div>
          <div className="mt-6 border-t border-slate-100 pt-5"><h3 className="text-lg font-black text-slate-950">Vendor and catalog</h3>{productDetailsLoading && <p className="mt-3 text-sm text-slate-500">Loading vendor details…</p>}{!productDetailsLoading && productVendorContext?.success && <><div className="mt-3 rounded-xl bg-violet-50 p-4 text-sm"><p className="font-bold text-violet-950">{productVendorContext.vendor?.business_name || 'Vendor profile unavailable'}</p>{productVendorContext.vendor && <p className="mt-1 text-slate-700">{productVendorContext.vendor.vendor_id} · {productVendorContext.vendor.owner_name || 'No owner name'} · {productVendorContext.vendor.email || 'No email'} · {productVendorContext.vendor.status || 'No status'}</p>}</div><div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">{productVendorContext.products.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3"><div className="min-w-0"><p className="truncate font-semibold text-slate-900">{item.title}</p><p className="text-xs text-slate-500">{item.category} / {item.subcategory || '—'} · ₦{item.price.toLocaleString()}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${item.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{item.is_available ? `${item.available_quantity || 0} available` : 'Unavailable'}</span></div>)}{!productVendorContext.products.length && <p className="p-4 text-sm text-slate-500">This vendor has no catalog products.</p>}</div></>}{!productDetailsLoading && productVendorContext && !productVendorContext.success && <p className="mt-3 text-sm text-red-700">{productVendorContext.error}</p>}</div>
        </section>
      </div>}
    </div>);
}
type VendorApplicationSummary = {
    request_id: string;
    status: string;
    business_name?: string;
    owner_name?: string;
    bank_account_name?: string;
    social_media_url?: string;
    email?: string;
    whatsapp_number?: string;
    product_main_category?: string;
    product_subcategory?: string;
    requested_brand?: string;
    business_address?: string;
    created_at?: string;
    business_description?: string;
    logo?: string;
    username?: string;
    verification_doc_type?: string;
    verification_document_url?: string;
    payment_receipt_url?: string;
    payment_required?: boolean;
    payment_amount?: number;
    payment_instructions?: string;
    payment_status?: string;
    review_due_at?: string;
    access_days?: number;
    setup_link_requested_at?: string;
};

function lagosDateInputValue(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const part = (type: string) => parts.find(item => item.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDateInputValue(value: string, days: number) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime())) return value;
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function VendorSection() {
    const { brand } = useBranding();
    const { notify, confirm, prompt } = useToast();
    const [requests, setRequests] = useState<VendorApplicationSummary[]>([]);
    const [vendors, setVendors] = useState<VendorAdminOverview[]>([]);
    const [listLoading, setListLoading] = useState(true);
    const [listError, setListError] = useState('');
    const [applicationId, setApplicationId] = useState('');
    const [working, setWorking] = useState(false);
    const [message, setMessage] = useState('');
    const [approvalMainCategory, setApprovalMainCategory] = useState('');
    const [approvalSubcategory, setApprovalSubcategory] = useState('');
    const [approvalCustomSubcategory, setApprovalCustomSubcategory] = useState('');
    const [approvalBrand, setApprovalBrand] = useState('');
    const [onboardingSettings, setOnboardingSettings] = useState<VendorOnboardingSettings>(DEFAULT_VENDOR_ONBOARDING_SETTINGS);
    const [approvalAccessDays, setApprovalAccessDays] = useState('');
    const [approvalAccessMode, setApprovalAccessMode] = useState<'days' | 'range'>('days');
    const [approvalAccessStartDate, setApprovalAccessStartDate] = useState(lagosDateInputValue());
    const [approvalAccessEndDate, setApprovalAccessEndDate] = useState('');
    const [paymentAuthorized, setPaymentAuthorized] = useState(false);
    const [resendingRequestId, setResendingRequestId] = useState('');
    const [generatingSetupLinkRequestId, setGeneratingSetupLinkRequestId] = useState('');
    const [oneTimeSetupLink, setOneTimeSetupLink] = useState('');
    const [setupLinkApplicationId, setSetupLinkApplicationId] = useState('');
    const [setupLinkWhatsappUrl, setSetupLinkWhatsappUrl] = useState('');
    const [applicationQuery, setApplicationQuery] = useState('');
    const [applicationPage, setApplicationPage] = useState(1);
    const [expandedApplicationId, setExpandedApplicationId] = useState('');
    const [vendorQuery, setVendorQuery] = useState('');
    const [vendorStatusFilter, setVendorStatusFilter] = useState('All statuses');
    const [vendorPage, setVendorPage] = useState(1);
    const [expandedVendorId, setExpandedVendorId] = useState('');
    const [revocationTarget, setRevocationTarget] = useState<{ vendorId: string; productId: string } | null>(null);
    const [revocationReason, setRevocationReason] = useState('');
    const [revoking, setRevoking] = useState(false);
    const reload = useCallback(async () => {
        setListError('');
        try {
            const [r, v, settings] = await Promise.all([getVendorRequestsAction(), getVendorsAction(), getVendorApplicationSettingsAction()]);
            setRequests(r); setVendors(v); setOnboardingSettings(settings);
        } catch (error) {
            setListError(error instanceof Error ? error.message : 'Could not load vendor applications and vendors.');
            throw error;
        } finally {
            setListLoading(false);
        }
    }, []);
    useEffect(() => {
        queueMicrotask(() => { void reload().catch(error => console.error('Could not load vendor applications:', error)); });
        const interval = window.setInterval(() => {
            void reload().catch(error => console.error('Could not refresh vendor applications:', error));
        }, 15000);
        return () => window.clearInterval(interval);
    }, [reload]);
    const approvalSubcategories = getProductSubcategories(approvalMainCategory);
    const normalizedApprovalSubcategory = normalizeSelectedProductSubcategory(approvalSubcategory, approvalCustomSubcategory) ||
        (approvalSubcategory === 'Other' && !approvalCustomSubcategory.trim() ? 'Other' : '');
    const selectApplication = (request: VendorApplicationSummary) => {
        setOneTimeSetupLink('');
        setSetupLinkWhatsappUrl('');
        const requestedSubcategory = String(request.product_subcategory || 'Other');
        const custom = requestedSubcategory.startsWith(OTHER_SUBCATEGORY_PREFIX)
            ? requestedSubcategory.slice(OTHER_SUBCATEGORY_PREFIX.length)
            : '';
        setApplicationId(request.request_id);
        setApprovalMainCategory(String(request.product_main_category || 'Other Categories'));
        setApprovalSubcategory(custom ? 'Other' : requestedSubcategory);
        setApprovalCustomSubcategory(custom);
        setApprovalBrand(request.requested_brand && request.requested_brand !== 'Unbranded' ? request.requested_brand : '');
        setApprovalAccessDays(String(onboardingSettings.default_access_days || ''));
        const startDate = lagosDateInputValue();
        setApprovalAccessStartDate(startDate);
        setApprovalAccessEndDate(shiftDateInputValue(startDate, Math.max(0, Number(onboardingSettings.default_access_days || 1) - 1)));
        setApprovalAccessMode('days');
        setPaymentAuthorized(request.payment_status === 'not_required');
        setMessage('');
    };
    const decide = async (action: 'approve' | 'reject') => {
        setWorking(true);
        setMessage('');
        try {
            const id = applicationId.trim();
            if (action === 'approve' && (!normalizedApprovalSubcategory || !isValidProductCategoryPair(approvalMainCategory, normalizedApprovalSubcategory))) {
                setMessage('Choose a valid approved main category and subcategory.');
                return;
            }
            if (action === 'approve' && approvalAccessMode === 'range' && (!approvalAccessStartDate || !approvalAccessEndDate || approvalAccessEndDate < approvalAccessStartDate)) {
                setMessage('Choose a valid access start and end date. The end date must be the same day or later.');
                return;
            }
            if (action === 'approve' && approvalAccessMode === 'days' && (!Number.isInteger(Number(approvalAccessDays)) || Number(approvalAccessDays) < 1 || Number(approvalAccessDays) > 3650)) {
                setMessage('Enter an access period from 1 to 3,650 days.');
                return;
            }
            const result = action === 'approve'
                ? await approveVendorRequestAction(id, approvalMainCategory, normalizedApprovalSubcategory || undefined, approvalAccessMode === 'days' ? Number(approvalAccessDays) : undefined, paymentAuthorized, approvalBrand, approvalAccessMode === 'range' ? { start_date: approvalAccessStartDate, end_date: approvalAccessEndDate } : undefined)
                : await rejectVendorRequestAction(id);
            if (!result.success) {
                setMessage(result.error || 'Unable to process this application.');
                return;
            }
            const approvedVendorId = 'vendor' in result &&
                typeof result.vendor === 'object' &&
                result.vendor !== null &&
                'vendor_id' in result.vendor &&
                typeof result.vendor.vendor_id === 'string'
                ? result.vendor.vendor_id
                : 'created';
            setMessage(action === 'approve' ? `Application approved. Vendor ID: ${approvedVendorId}` : 'Application rejected.');
            setApplicationId('');
            setApprovalMainCategory('');
            setApprovalSubcategory('');
            setApprovalCustomSubcategory('');
            setApprovalBrand('');
            await reload();
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Unable to process this application.');
        } finally {
            setWorking(false);
        }
    };
    const resendSetupEmail = async (request: VendorApplicationSummary) => {
        setResendingRequestId(request.request_id);
        try {
            const result = await resendVendorSetupEmailAction(request.request_id);
            if (!result.success) {
                notify('error', result.error || 'Could not resend the setup email.', 'Setup email');
                return;
            }
            notify('success', `A new seller setup link was sent to ${request.email}.`, 'Setup email sent');
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not resend the setup email.', 'Setup email');
        } finally {
            setResendingRequestId('');
        }
    };
    const generateWhatsAppSetupLink = async (request: VendorApplicationSummary) => {
        setGeneratingSetupLinkRequestId(request.request_id);
        setOneTimeSetupLink('');
        setSetupLinkWhatsappUrl('');
        setSetupLinkApplicationId(request.request_id);
        try {
            const result = await generateVendorWhatsAppSetupLinkAction(request.request_id);
            if (!result.success) {
                notify('error', result.error || 'Could not generate a one-time setup link.', 'Setup link');
                return;
            }
            setOneTimeSetupLink(result.setupLink);
            const phone = String(request.whatsapp_number || '').replace(/\D/g, '');
            if (phone.length >= 10) {
                const message = [
                    `Hello ${request.owner_name || request.username || 'there'},`,
                    `The admin has authorized a one-time account setup link for your ${brand.companyName} vendor application (${request.request_id}).`,
                    'Open this secure link to set your account password. It can only be used once:',
                    result.setupLink,
                    'Please do not forward this link.',
                ].join('\n\n');
                setSetupLinkWhatsappUrl(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`);
            }
            notify('success', 'One-time link generated. Share it privately with the applicant.', 'Setup link ready');
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not generate a one-time setup link.', 'Setup link');
        } finally {
            setGeneratingSetupLinkRequestId('');
        }
    };
    const copyOneTimeSetupLink = async () => {
        try {
            await navigator.clipboard.writeText(oneTimeSetupLink);
            notify('success', 'The one-time setup link was copied.', 'Link copied');
        } catch {
            notify('error', 'Clipboard access is unavailable. Select and copy the link from the field.', 'Could not copy link');
        }
    };
    const revokeProduct = async (vendor: VendorAdminOverview, productId: string) => {
        if (!revocationReason.trim()) {
            notify('error', 'Add a reason before revoking this product.', 'Reason required');
            return;
        }
        setRevoking(true);
        try {
            const result = await revokeVendorProductAction(productId, revocationReason);
            if (!result.success) throw new Error(result.error || 'Could not revoke this product.');
            notify('success', `${vendor.business_name} was notified and the product was removed.`, 'Product revoked');
            setRevocationTarget(null);
            setRevocationReason('');
            await reload();
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not revoke this product.', 'Revocation failed');
        } finally {
            setRevoking(false);
        }
    };
    const pending = requests.filter(r => r.status === 'pending');
    const normalizedApplicationQuery = applicationQuery.trim().toLowerCase();
    const filteredPending = pending.filter(request => [request.request_id, request.business_name, request.owner_name, request.email, request.whatsapp_number]
        .some(value => String(value || '').toLowerCase().includes(normalizedApplicationQuery)));
    const applicationPageCount = Math.max(1, Math.ceil(filteredPending.length / VENDOR_LIST_PAGE_SIZE));
    const currentApplicationPage = Math.min(applicationPage, applicationPageCount);
    const visiblePending = filteredPending.slice((currentApplicationPage - 1) * VENDOR_LIST_PAGE_SIZE, currentApplicationPage * VENDOR_LIST_PAGE_SIZE);
    const normalizedVendorQuery = vendorQuery.trim().toLowerCase();
    const filteredVendors = vendors.filter(vendor => (vendorStatusFilter === 'All statuses' || vendor.status.toLowerCase() === vendorStatusFilter.toLowerCase()) && [vendor.vendor_id, vendor.business_name, vendor.username, vendor.email, vendor.status]
        .some(value => String(value || '').toLowerCase().includes(normalizedVendorQuery)));
    const vendorPageCount = Math.max(1, Math.ceil(filteredVendors.length / VENDOR_LIST_PAGE_SIZE));
    const currentVendorPage = Math.min(vendorPage, vendorPageCount);
    const visibleVendors = filteredVendors.slice((currentVendorPage - 1) * VENDOR_LIST_PAGE_SIZE, currentVendorPage * VENDOR_LIST_PAGE_SIZE);
    const selectedApplication = requests.find(request => request.request_id.toUpperCase() === applicationId.trim().toUpperCase());
    return <div className="space-y-4">
    {listLoading && <p role="status" className="rounded-xl border border-violet-100 bg-violet-50 p-4 text-sm font-semibold text-violet-800">Loading vendor applications and approved vendors…</p>}
    {!listLoading && listError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Could not load vendor lists: {listError}</p><button type="button" onClick={() => { setListLoading(true); void reload().catch(() => undefined); }} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Try again</button></div>}
    <VendorVerificationReplacementManager />
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">Vendor applications</h2><p className="mt-1 text-sm text-slate-500">Review the saved application details, then approve or reject each applicant.</p></div><Link href="/vendor/register" className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white">Registration page</Link></div>
      <div className="mt-5 rounded-xl border border-violet-100 bg-violet-50 p-4">
        <label className="block text-sm font-bold text-slate-800">Vendor application / registration ID<input value={applicationId} onChange={e => { setApplicationId(e.target.value.toUpperCase()); setApprovalMainCategory(''); setApprovalSubcategory(''); setApprovalCustomSubcategory(''); }} placeholder="e.g. VREQ0001" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-mono text-sm outline-none focus:border-violet-500"/></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold text-slate-800">Approved first-product main category
            <select required value={approvalMainCategory} onChange={event => { setApprovalMainCategory(event.target.value); setApprovalSubcategory(''); setApprovalCustomSubcategory(''); }} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3">
              <option value="" disabled>Select a main category</option>
              {PRODUCT_MAIN_CATEGORIES.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-bold text-slate-800">Approved first-product subcategory
            <select required value={approvalSubcategory} onChange={event => { setApprovalSubcategory(event.target.value); setApprovalCustomSubcategory(''); }} disabled={!approvalMainCategory} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 disabled:cursor-not-allowed disabled:opacity-60">
              <option value="" disabled>Select a subcategory</option>
              {approvalSubcategories.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {approvalSubcategory === 'Other' && <label className="text-sm font-bold text-slate-800 sm:col-span-2">Specify the approved subcategory
            <input required maxLength={100} value={approvalCustomSubcategory} onChange={event => setApprovalCustomSubcategory(event.target.value)} placeholder="For example, handmade baskets" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"/>
          </label>}
        </div>
        <p className="mt-2 text-xs text-slate-600">This category pair becomes the vendor’s initial product permission. You can adjust it before approval.</p>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={working || !applicationId.trim()} onClick={() => decide('approve')} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{working ? 'Processing…' : 'Approve application'}</button><button disabled={working || !applicationId.trim()} onClick={() => decide('reject')} className="rounded-lg border border-red-200 px-4 py-2 text-xs font-bold text-red-600 disabled:opacity-50">Reject application</button></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <fieldset className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
            <legend className="px-1 text-sm font-bold text-slate-800">Vendor access period</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="approval-access-mode" checked={approvalAccessMode === 'days'} onChange={() => setApprovalAccessMode('days')} className="accent-violet-700"/>Set number of days</label>
              <label className="flex items-center gap-2"><input type="radio" name="approval-access-mode" checked={approvalAccessMode === 'range'} onChange={() => setApprovalAccessMode('range')} className="accent-violet-700"/>Choose start and end dates</label>
            </div>
            {approvalAccessMode === 'days'
              ? <label className="mt-3 block max-w-sm text-sm font-semibold text-slate-700">Access days (trial or paid period)<input required type="number" min="1" max="3650" step="1" value={approvalAccessDays} onChange={event => setApprovalAccessDays(event.target.value)} placeholder="Enter number of days" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"/></label>
              : <div className="mt-3 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700">Start date<input required type="date" value={approvalAccessStartDate} onChange={event => { const next = event.target.value; setApprovalAccessStartDate(next); if (approvalAccessEndDate < next) setApprovalAccessEndDate(next); }} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"/></label><label className="text-sm font-semibold text-slate-700">End date (inclusive)<input required type="date" min={approvalAccessStartDate} value={approvalAccessEndDate} onChange={event => setApprovalAccessEndDate(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"/></label></div>}
            <p className="mt-2 text-xs leading-5 text-slate-500">The subscription starts on the selected start date and expires at the end of the selected end date. For a payment-required application, the receipt must also be verified before approval.</p>
          </fieldset>
          <label className="text-sm font-bold text-slate-800">Base plan brand
            <input maxLength={80} value={approvalBrand} onChange={event => setApprovalBrand(event.target.value)} placeholder="Brand name or Unbranded" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"/>
          </label>
          {selectedApplication?.payment_required && <label className="flex items-center gap-3 self-end rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-950">
            <input type="checkbox" checked={paymentAuthorized} onChange={event => setPaymentAuthorized(event.target.checked)}/>
            Receipt/payment verified and authorized
          </label>}
        </div>
        {selectedApplication?.payment_required && <p className="mt-3 text-sm text-slate-600">Application payment: ₦{Number(selectedApplication.payment_amount || 0).toLocaleString()} · {selectedApplication.payment_instructions}</p>}
        {selectedApplication && <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <p className="font-bold">Applicant: {selectedApplication.username || 'No username'} · Verification: {selectedApplication.verification_doc_type || 'Not provided'}</p>
          <p className="mt-2 text-slate-700">Bank account name: <strong>{selectedApplication.bank_account_name || 'Not provided'}</strong></p>
          <p className="mt-1 text-slate-700">Social profile: {selectedApplication.social_media_url ? <a href={selectedApplication.social_media_url} target="_blank" rel="noopener noreferrer" className="font-bold text-violet-700 underline">Open profile</a> : 'Not provided'}</p>
          {selectedApplication.setup_link_requested_at && <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">Vendor requested a one-time WhatsApp setup link · {new Date(selectedApplication.setup_link_requested_at).toLocaleString()}</p>}
          <div className="mt-2 flex flex-wrap gap-4">
            {selectedApplication.verification_document_url && <a href={selectedApplication.verification_document_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-violet-700">View CAC / NIN document <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3"/></a>}
            {selectedApplication.payment_receipt_url && <a href={selectedApplication.payment_receipt_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-violet-700">View payment receipt <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3"/></a>}
          </div>
          <button type="button" disabled={resendingRequestId === selectedApplication.request_id} onClick={() => void resendSetupEmail(selectedApplication)} className="mt-3 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">{resendingRequestId === selectedApplication.request_id ? 'Sending…' : 'Resend setup email'}</button>
          <button type="button" disabled={generatingSetupLinkRequestId === selectedApplication.request_id} onClick={() => void generateWhatsAppSetupLink(selectedApplication)} className="ml-2 mt-3 rounded-lg border border-green-200 px-3 py-2 text-xs font-bold text-green-800 hover:bg-green-50 disabled:opacity-50">{generatingSetupLinkRequestId === selectedApplication.request_id ? 'Generating…' : 'Generate one-time WhatsApp setup link'}</button>
          <p className="mt-2 text-xs text-slate-500">Use this admin-authorized alternative if email delivery is blocked or an approved vendor needs to set a new password. Pending applicants still cannot access the dashboard until approval.</p>
          {oneTimeSetupLink && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="font-bold text-amber-950">One-time account setup link</p>
            <p className="mt-1 text-xs leading-5 text-amber-900">Share this privately with the applicant. It stays valid until setup succeeds. Opening it or a failed setup attempt does not consume it; generating another link replaces it.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input aria-label="One-time vendor setup link" readOnly value={oneTimeSetupLink} className="min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs"/>
              <button type="button" onClick={() => void copyOneTimeSetupLink()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">Copy link</button>
              {setupLinkWhatsappUrl && <a href={setupLinkWhatsappUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white">Open vendor WhatsApp</a>}
            </div>
            {!setupLinkWhatsappUrl && <p className="mt-2 text-xs text-amber-900">No valid WhatsApp number was saved, so copy the link and send it through a verified private channel.</p>}
          </div>}
          {selectedApplication.review_due_at && <p className="mt-2 text-xs text-slate-500">Review target: {new Date(selectedApplication.review_due_at).toLocaleString()}</p>}
        </div>}
        {message && <p role="status" className="mt-3 text-sm font-semibold text-slate-700">{message}</p>}
      </div>
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <label className="w-full max-w-md text-sm font-semibold text-slate-700">Search applications
            <input value={applicationQuery} onChange={event => { setApplicationQuery(event.target.value); setApplicationPage(1); }} placeholder="Business, owner, email, phone, or application ID" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/>
          </label>
          <p className="text-sm text-slate-500">{listLoading ? 'Loading applications…' : listError ? 'Applications unavailable' : `${filteredPending.length} pending application${filteredPending.length === 1 ? '' : 's'}`}</p>
        </div>
        <div className="divide-y divide-slate-100">
          {visiblePending.map(request => {
            const expanded = expandedApplicationId === request.request_id;
            return <article key={request.request_id} className="py-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0"><p className="truncate font-bold text-slate-900">{request.business_name || 'Unnamed business'}</p><p className="truncate text-xs text-slate-500">{request.owner_name || 'No owner name'} · {request.email || 'No email'}</p>{request.setup_link_requested_at && <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-900">Requested WhatsApp setup link</span>}</div>
                <div className="text-xs text-slate-500"><p className="font-mono font-semibold text-slate-700">{request.request_id}</p><p>Submitted {request.created_at ? new Date(request.created_at).toLocaleDateString() : '—'}</p></div>
                <div className="flex flex-wrap gap-2 sm:justify-end"><button type="button" onClick={() => setExpandedApplicationId(expanded ? '' : request.request_id)} className="rounded-lg border px-3 py-2 text-xs font-bold hover:border-violet-400">{expanded ? 'Hide details' : 'View details'}</button><button type="button" onClick={() => selectApplication(request)} className="rounded-lg border border-violet-200 px-3 py-2 text-xs font-bold text-violet-800 hover:bg-violet-50">Review</button></div>
              </div>
              {expanded && <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 sm:grid-cols-2"><p><span className="font-semibold">Phone:</span> {request.whatsapp_number || '—'}</p><p><span className="font-semibold">Category:</span> {request.product_main_category || 'Other Categories'} / {request.product_subcategory || 'Other'}</p><p className="sm:col-span-2"><span className="font-semibold">Address:</span> {request.business_address || '—'}</p><p className="sm:col-span-2"><span className="font-semibold">Description:</span> {request.business_description || '—'}</p></div>}
            </article>;
          })}
          {!listLoading && !listError && !visiblePending.length && <p className="py-8 text-center text-sm text-slate-500">No pending vendor applications match this search.</p>}
        </div>
        {filteredPending.length > VENDOR_LIST_PAGE_SIZE && <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs text-slate-500">Page {currentApplicationPage} of {applicationPageCount}</p><div className="flex gap-2"><button type="button" disabled={currentApplicationPage === 1} onClick={() => setApplicationPage(currentApplicationPage - 1)} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">Previous</button><button type="button" disabled={currentApplicationPage === applicationPageCount} onClick={() => setApplicationPage(currentApplicationPage + 1)} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">Next</button></div></div>}
      </div>
    </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3"><div><h2 className="text-xl font-black">Vendor directory</h2><p className="mt-1 text-sm text-slate-500">Search and filter every vendor, manage account access, and inspect product permissions.</p></div><p className="text-sm text-slate-500">{listLoading ? 'Loading vendors…' : listError ? 'Vendors unavailable' : `${filteredVendors.length} vendor${filteredVendors.length === 1 ? '' : 's'}`}</p></div>
        <label className="mt-4 block max-w-md text-sm font-semibold text-slate-700">Search vendors
          <input value={vendorQuery} onChange={event => { setVendorQuery(event.target.value); setVendorPage(1); }} placeholder="Business, username, email, vendor ID, or status" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"/>
        </label>
        <label className="mt-3 block max-w-xs text-sm font-semibold text-slate-700">Filter by status<select value={vendorStatusFilter} onChange={event => { setVendorStatusFilter(event.target.value); setVendorPage(1); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"><option>All statuses</option>{Array.from(new Set(vendors.map(vendor => vendor.status))).sort().map(status => <option key={status} value={status}>{status}</option>)}</select></label>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[760px] border-collapse text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Products</th><th className="px-4 py-3">Access expires</th><th className="px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{visibleVendors.map(vendor => <tr key={vendor.vendor_id} className="hover:bg-slate-50"><td className="px-4 py-3"><p className="font-bold">{vendor.business_name}</p><p className="text-xs text-slate-500">{vendor.vendor_id} · {vendor.username || 'No username'}</p></td><td className="px-4 py-3"><p>{vendor.email}</p><p className="text-xs text-slate-500">{vendor.whatsapp_number}</p></td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${vendor.status === 'active' || vendor.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : vendor.status === 'expired' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>{vendor.status}</span></td><td className="px-4 py-3">{vendor.products.length}</td><td className="px-4 py-3">{vendor.access_expires_at ? new Date(vendor.access_expires_at).toLocaleDateString() : 'No expiry set'}</td><td className="px-4 py-3"><div className="flex gap-2"><button type="button" onClick={() => setExpandedVendorId(expandedVendorId === vendor.vendor_id ? '' : vendor.vendor_id)} className="rounded-lg border px-3 py-2 text-xs font-bold">{expandedVendorId === vendor.vendor_id ? 'Hide details' : 'View details'}</button><button type="button" onClick={async () => { const next = vendor.status === 'suspended' ? 'active' : 'suspended'; const accepted = await confirm({ title: next === 'suspended' ? 'Suspend vendor?' : 'Reactivate vendor?', message: next === 'suspended' ? `${vendor.business_name} will lose access to vendor actions until reactivated.` : `Restore vendor access for ${vendor.business_name}?`, confirmText: next === 'suspended' ? 'Suspend vendor' : 'Reactivate', danger: next === 'suspended' }); if (!accepted) return; const result = await updateVendorStatusAction(vendor.vendor_id, next); if (result.success) { notify('success', `${vendor.business_name} ${next === 'suspended' ? 'suspended' : 'reactivated'}.`, 'Vendor status updated'); await reload(); } else notify('error', result.error || 'Could not update vendor status.', 'Vendor update failed'); }} className="rounded-lg border px-3 py-2 text-xs font-bold">{vendor.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button></div></td></tr>)}</tbody></table></div>
        <div className="mt-3 divide-y divide-slate-100">
          {visibleVendors.map(vendor => {
            const expanded = expandedVendorId === vendor.vendor_id;
            const setupRequest = requests.find(request => request.status === 'approved' &&
              String(request.email || '').trim().toLowerCase() === String(vendor.email || '').trim().toLowerCase());
            return <article key={vendor.vendor_id} className={expanded ? 'py-3' : 'hidden'}>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0"><p className="truncate font-bold text-slate-900">{vendor.business_name}</p><p className="truncate text-xs text-slate-500">{vendor.vendor_id} · {vendor.email}</p></div>
                <div className="flex items-center gap-2 text-xs"><span className={`rounded-full px-2 py-1 font-bold ${vendor.status === 'active' || vendor.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : vendor.status === 'expired' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>{vendor.status}</span><span className="text-slate-500">{vendor.products.length} product{vendor.products.length === 1 ? '' : 's'}</span></div>
                <div className="flex flex-wrap gap-2 sm:justify-end"><button type="button" onClick={() => setExpandedVendorId(expanded ? '' : vendor.vendor_id)} className="rounded-lg border px-3 py-2 text-xs font-bold hover:border-violet-400">{expanded ? 'Hide details' : 'View details'}</button><button type="button" onClick={async () => { const next = vendor.status === 'suspended' ? 'active' : 'suspended'; const result = await updateVendorStatusAction(vendor.vendor_id, next); if (result.success) await reload(); else notify('error', result.error || 'Could not update vendor status.', 'Vendor update failed'); }} className="rounded-lg border px-3 py-2 text-xs font-bold">{vendor.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button></div>
              </div>
              {expanded && <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-violet-900">Approved category: {vendor.approved_main_category || 'Not set'} / {vendor.approved_subcategory || 'Not set'}</p><button type="button" onClick={async () => { const accepted = await confirm({ title: 'Permanently delete vendor?', message: `Permanently delete ${vendor.business_name}, its products, access requests, application documents, and login account? Historical orders will remain for records.`, confirmText: 'Delete vendor and data', danger: true }); if (!accepted) return; const result = await deleteVendorAction(vendor.vendor_id); if (!result.success) { notify('error', result.error || 'Could not delete vendor.', 'Vendor deletion failed'); return; } notify('success', `${vendor.business_name} and its related data were deleted.`, 'Vendor deleted'); if (result.warning) notify('warning', result.warning, 'Cleanup needs attention'); await reload(); }} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50">Delete vendor</button></div>
                <VendorVerificationReplacementRequestControl vendorId={vendor.vendor_id} businessName={vendor.business_name} />
                {setupRequest && <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3">
                  <p className="text-sm font-bold text-slate-900">Account setup and password recovery</p>
                  <p className="mt-1 text-xs text-slate-600">Send a fresh email setup link or create a private one-time link for {setupRequest.email}. A new one-time link invalidates the previous one.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={resendingRequestId === setupRequest.request_id} onClick={() => void resendSetupEmail(setupRequest)} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50">{resendingRequestId === setupRequest.request_id ? 'Sending…' : 'Resend setup email'}</button>
                    <button type="button" disabled={generatingSetupLinkRequestId === setupRequest.request_id} onClick={() => void generateWhatsAppSetupLink(setupRequest)} className="rounded-lg border border-green-200 px-3 py-2 text-xs font-bold text-green-800 disabled:opacity-50">{generatingSetupLinkRequestId === setupRequest.request_id ? 'Generating…' : 'Generate one-time link'}</button>
                  </div>
                  {setupLinkApplicationId === setupRequest.request_id && oneTimeSetupLink && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <p className="text-xs font-bold text-amber-950">One-time link · valid until setup succeeds</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input aria-label={`One-time setup link for ${vendor.business_name}`} readOnly value={oneTimeSetupLink} className="min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs"/>
                      <button type="button" onClick={() => void copyOneTimeSetupLink()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">Copy link</button>
                      {setupLinkWhatsappUrl && <a href={setupLinkWhatsappUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white">Open vendor WhatsApp</a>}
                    </div>
                  </div>}
                </div>}
                {!setupRequest && <p className="mt-3 rounded-lg bg-white p-3 text-xs text-slate-600">No approved application record was found for this vendor, so setup links cannot be generated from this profile.</p>}
                {vendor.access_expires_at && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span>{vendor.status === 'expired' ? 'Access expired' : 'Access expires'} · {new Date(vendor.access_expires_at).toLocaleString()}</span><button type="button" onClick={async () => { const value = await prompt({ title: 'Extend vendor access', message: `How many access days should be added for ${vendor.business_name}?`, defaultValue: '30', placeholder: 'Number of days', confirmText: 'Add days', required: true }); if (value === null) return; const result = await extendVendorAccessAction(vendor.vendor_id, Number(value)); if (!result.success) { notify('error', result.error || 'Could not extend vendor access.', 'Access update failed'); return; } notify('success', `Added ${value} access days for ${vendor.business_name}.`, 'Access extended'); await reload(); }} className="rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-bold text-violet-800">Add access days</button></div>}
                <div className="mt-3 space-y-2"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Published product category audit ({vendor.products.length})</p>{vendor.products.map(product => { const revocationOpen = revocationTarget?.vendorId === vendor.vendor_id && revocationTarget.productId === product.id; const permissionLabel = product.permission_status === 'initial' ? 'Initial category match' : product.permission_status === 'approved-request' ? `Approved request${product.permission_request_id ? ` ${product.permission_request_id}` : ''}` : 'No matching approval'; return <div key={product.id} className="rounded-lg border border-slate-100 bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-bold">{product.title}</p><p className="mt-1 text-xs text-slate-600">{product.category} / {product.subcategory || 'No subcategory'}</p></div><div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${product.permission_status === 'unmatched' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>{permissionLabel}</span><button type="button" onClick={() => { setRevocationTarget(revocationOpen ? null : { vendorId: vendor.vendor_id, productId: product.id }); setRevocationReason(''); }} className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50">Revoke / remove</button></div></div>{revocationOpen && <div className="mt-3 space-y-2 border-t border-slate-200 pt-3"><p className="text-xs text-slate-600">This removes the listing and records the reason in the vendor’s product-access history.</p><textarea required maxLength={2000} rows={2} value={revocationReason} onChange={event => setRevocationReason(event.target.value)} placeholder="Reason for revoking this product" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"/><div className="flex gap-2"><button type="button" disabled={revoking} onClick={() => void revokeProduct(vendor, product.id)} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{revoking ? 'Revoking…' : 'Confirm revocation'}</button><button type="button" disabled={revoking} onClick={() => setRevocationTarget(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Cancel</button></div></div>}</div>; })}{!vendor.products.length && <p className="text-sm text-slate-500">No products published yet.</p>}</div>
              </div>}
            </article>;
          })}
          {!listLoading && !listError && !visibleVendors.length && <p className="py-8 text-center text-sm text-slate-500">No vendors match this search.</p>}
        </div>
        {filteredVendors.length > VENDOR_LIST_PAGE_SIZE && <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs text-slate-500">Page {currentVendorPage} of {vendorPageCount}</p><div className="flex gap-2"><button type="button" disabled={currentVendorPage === 1} onClick={() => setVendorPage(currentVendorPage - 1)} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">Previous</button><button type="button" disabled={currentVendorPage === vendorPageCount} onClick={() => setVendorPage(currentVendorPage + 1)} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">Next</button></div></div>}
      </div>
  </div>;
}
function OrdersSection() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [vendorFilter, setVendorFilter] = useState('All');
    const [page, setPage] = useState(1);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [openMenu, setOpenMenu] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const { notify, confirm } = useToast();
    const refreshOrders = useCallback(async () => {
        try {
            setOrders(await getAdminOrdersAction());
            setLoadError('');
        } catch (error) {
            console.error('Could not refresh marketplace orders', error);
            const message = error instanceof Error ? error.message : 'Could not refresh marketplace orders.';
            setLoadError(message);
            notify('error', message, 'Order refresh failed');
        } finally {
            setLoading(false);
        }
    }, [notify]);
    useEffect(() => {
        let active = true;
        const pollOrders = () => {
            void getAdminOrdersAction().then(orders => {
                if (active) { setOrders(orders); setLoadError(''); }
            }).catch(error => {
                if (active) {
                    console.error('Could not refresh marketplace orders', error);
                    const message = error instanceof Error ? error.message : 'Could not refresh marketplace orders.';
                    setLoadError(message);
                    notify('error', message, 'Order refresh failed');
                }
            }).finally(() => {
                if (active) setLoading(false);
            });
        };
        pollOrders();
        const interval = window.setInterval(pollOrders, 30000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [notify]);
    const vendorNames = useMemo(() => Array.from(new Set(orders.map(order => order.vendor_name || order.vendor_id))).sort((a, b) => a.localeCompare(b)), [orders]);
    const filteredOrders = useMemo(() => {
        const term = search.trim().toLowerCase();
        return orders.slice().reverse().filter(order => {
            const matchesStatus = statusFilter === 'All' || order.status === statusFilter;
            const matchesVendor = vendorFilter === 'All' || (order.vendor_name || order.vendor_id) === vendorFilter;
            const matchesSearch = !term || [
                order.order_id,
                order.checkout_id,
                order.customer_name,
                order.customer_phone,
                order.vendor_id,
                order.vendor_name,
                ...order.items.flatMap(item => [item.product_name, item.product_id, item.selected_size]),
            ].filter(Boolean).join(' ').toLowerCase().includes(term);
            return matchesStatus && matchesVendor && matchesSearch;
        });
    }, [orders, search, statusFilter, vendorFilter]);
    const pageSize = 25;
    const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
    const currentPage = Math.min(page, totalPages);
    const paginatedOrders = filteredOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    const updateOrderFilter = (update: () => void) => {
        update();
        setPage(1);
    };
    const changeOrderStatus = async (order: Order, status: 'Rejected' | 'Cancelled') => {
        const accepted = await confirm({
            title: `${status} order ${order.order_id}?`,
            message: `This changes the order status to ${status}.`,
            confirmText: status,
            danger: status === 'Rejected',
        });
        if (!accepted) return;
        setUpdating(true);
        try {
            const result = await updateOrderStatus(order.order_id, status);
            if (!result.success) throw new Error(result.error || 'Could not update the order.');
            notify('success', `Order changed to ${status}.`, 'Order updated');
            await refreshOrders();
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not update the order.', 'Order update failed');
        } finally {
            setUpdating(false);
            setOpenMenu(null);
            setSelectedOrder(null);
        }
    };
    const statusClass = (status: Order['status']) => ({
        Pending: 'bg-amber-100 text-amber-800',
        Acknowledged: 'bg-blue-100 text-blue-800',
        Processing: 'bg-violet-100 text-violet-800',
        Completing: 'bg-indigo-100 text-indigo-800',
        Sold: 'bg-emerald-100 text-emerald-800',
        Rejected: 'bg-rose-100 text-rose-800',
        Cancelled: 'bg-slate-200 text-slate-700',
    })[status];
    return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-black">Marketplace orders</h2><p className="mt-1 text-sm text-slate-500">Review checkout items, customers and vendor progress.</p></div>
            <button type="button" onClick={() => { setLoading(true); void refreshOrders(); }} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold hover:border-violet-400">Refresh</button>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_160px_220px]">
            <input value={search} onChange={event => updateOrderFilter(() => setSearch(event.target.value))} placeholder="Search order, checkout, customer or product..." className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"/>
            <select value={statusFilter} onChange={event => updateOrderFilter(() => setStatusFilter(event.target.value))} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option>All</option>{['Pending','Acknowledged','Processing','Completing','Sold','Rejected','Cancelled'].map(status => <option key={status}>{status}</option>)}</select>
            <select value={vendorFilter} onChange={event => updateOrderFilter(() => setVendorFilter(event.target.value))} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="All">All vendors</option>{vendorNames.map(name => <option key={name} value={name}>{name}</option>)}</select>
        </div>
        {!loading && !loadError && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>Showing {filteredOrders.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredOrders.length)} of {filteredOrders.length} orders</span><span>25 orders per page</span></div>}
        {loading ? <p role="status" className="py-10 text-center text-sm text-slate-500">Loading marketplace orders…</p> :
        loadError ? <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Could not load marketplace orders: {loadError}</p><button type="button" onClick={() => { setLoading(true); void refreshOrders(); }} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Try again</button></div> :
        <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
                <thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400"><th className="px-3 py-3">Order</th><th className="px-3 py-3">Customer</th><th className="px-3 py-3">Vendor / items</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Status</th><th className="w-14 px-3 py-3"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{paginatedOrders.map(order => <tr key={order.order_id} className="border-b border-slate-100 transition hover:bg-slate-50">
                    <td className="px-3 py-4"><button type="button" onClick={() => setSelectedOrder(order)} className="font-black text-violet-700 hover:underline">{order.order_id}</button><p className="mt-1 max-w-36 truncate text-xs text-slate-400">Checkout: {order.checkout_id || '—'}</p><p className="mt-1 text-xs text-slate-500">{new Date(order.created_at).toLocaleString()}</p></td>
                    <td className="px-3 py-4"><p className="font-bold text-slate-900">{order.customer_name || 'Guest customer'}</p>{order.customer_phone && <p className="mt-1 text-xs text-slate-500">{order.customer_phone}</p>}</td>
                    <td className="px-3 py-4"><p className="font-bold text-slate-800">{order.vendor_name || order.vendor_id}</p><div className="mt-1 space-y-1">{order.items.slice(0, 2).map(item => <p key={item.product_id} className="max-w-72 truncate text-xs text-slate-500">{item.product_name}{item.selected_size ? ` · ${item.selected_size}` : ''} × {item.quantity}</p>)}{order.items.length > 2 && <p className="text-xs font-semibold text-violet-700">+{order.items.length - 2} more items</p>}</div></td>
                    <td className="px-3 py-4 font-black text-slate-950">₦{Number(order.total || 0).toLocaleString()}</td>
                    <td className="px-3 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(order.status)}`}>{order.status}</span></td>
                    <td className="relative px-3 py-4 text-right"><button type="button" disabled={updating} aria-label={`Actions for ${order.order_id}`} onClick={() => setOpenMenu(openMenu === order.order_id ? null : order.order_id)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-lg font-black text-slate-600 hover:border-violet-400 hover:text-violet-700">⋯</button>{openMenu === order.order_id && <div className="absolute right-3 top-12 z-20 w-44 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl"><button type="button" onClick={() => { setSelectedOrder(order); setOpenMenu(null); }} className="w-full rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100">View order details</button>{['Pending','Acknowledged','Processing'].includes(order.status) && <><button type="button" onClick={() => void changeOrderStatus(order, 'Rejected')} className="w-full rounded-lg px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50">Reject order</button><button type="button" onClick={() => void changeOrderStatus(order, 'Cancelled')} className="w-full rounded-lg px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100">Cancel order</button></>}</div>}</td>
                </tr>)}</tbody>
            </table>
            {!filteredOrders.length && <p className="py-10 text-center text-sm text-slate-500">No orders match the selected filters.</p>}
            {filteredOrders.length > pageSize && <nav aria-label="Order pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-3 py-4">
                <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
                <div className="flex items-center gap-1">{Array.from({ length: totalPages }, (_, index) => index + 1).slice(Math.max(0, currentPage - 3), currentPage + 2).map(pageNumber => <button key={pageNumber} type="button" aria-current={pageNumber === currentPage ? 'page' : undefined} onClick={() => setPage(pageNumber)} className={`h-8 min-w-8 rounded-lg px-2 text-xs font-bold ${pageNumber === currentPage ? 'bg-violet-600 text-white' : 'border border-slate-200 text-slate-600 hover:border-violet-400'}`}>{pageNumber}</button>)}</div>
                <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </nav>}
        </div>}
        {selectedOrder && <div role="dialog" aria-modal="true" aria-label={`Order ${selectedOrder.order_id}`} className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedOrder(null); }}>
            <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
                <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 sm:px-6"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-600">Order details</p><h3 className="mt-1 text-xl font-black text-slate-950">{selectedOrder.order_id}</h3></div><button type="button" aria-label="Close order details" onClick={() => setSelectedOrder(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:border-violet-400">Close</button></div>
                <div className="space-y-5 p-5 sm:p-6">
                    <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-400">CUSTOMER</p><p className="mt-1 font-bold">{selectedOrder.customer_name || 'Guest customer'}</p>{selectedOrder.customer_phone && <p className="mt-1 text-sm text-slate-600">{selectedOrder.customer_phone}</p>}</div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-bold text-slate-400">VENDOR</p><p className="mt-1 font-bold">{selectedOrder.vendor_name || selectedOrder.vendor_id}</p><p className="mt-1 text-xs text-slate-500">{selectedOrder.vendor_id}</p>{selectedOrder.vendor_whatsapp && <p className="mt-1 text-sm text-slate-600">WhatsApp: {selectedOrder.vendor_whatsapp}</p>}</div></div>
                    <div className="grid gap-3 sm:grid-cols-3"><div><p className="text-xs font-bold text-slate-400">CHECKOUT</p><p className="mt-1 text-sm font-semibold">{selectedOrder.checkout_id || '—'}</p></div><div><p className="text-xs font-bold text-slate-400">CREATED</p><p className="mt-1 text-sm font-semibold">{new Date(selectedOrder.created_at).toLocaleString()}</p></div><div><p className="text-xs font-bold text-slate-400">STATUS</p><p className="mt-1"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(selectedOrder.status)}`}>{selectedOrder.status}</span></p></div></div>
                    <div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">Checked-out items</p><div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">{selectedOrder.items.map(item => <div key={`${item.product_id}-${item.selected_size || 'standard'}`} className="flex items-center gap-3 p-3"><img src={item.product_image || ''} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-slate-100 object-cover"/><div className="min-w-0 flex-1"><p className="font-bold text-slate-900">{item.product_name}</p><p className="mt-1 text-xs text-slate-500">{item.selected_size ? `Size: ${item.selected_size} · ` : ''}Quantity: {item.quantity} · ₦{item.unit_price.toLocaleString()} each</p></div><p className="font-black text-slate-950">₦{item.subtotal.toLocaleString()}</p></div>)}</div></div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-4"><span className="font-bold text-slate-700">Order total</span><span className="text-2xl font-black text-slate-950">₦{selectedOrder.total.toLocaleString()}</span></div>
                    {selectedOrder.status_history?.length > 0 && <div><p className="text-xs font-bold uppercase tracking-wider text-slate-400">Status history</p><div className="mt-2 space-y-2">{selectedOrder.status_history.slice().reverse().map((entry, index) => <p key={`${entry.status}-${entry.at}-${index}`} className="text-xs text-slate-600"><span className="font-bold text-slate-800">{entry.status}</span> · {new Date(entry.at).toLocaleString()} · {entry.actor}</p>)}</div></div>}
                </div>
            </div>
        </div>}
    </div>;
}
function ReportsSection() { return <div className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-xl font-black">CSV reports</h2><p className="mt-1 text-sm text-slate-500">Exports never include passwords, authentication hashes or private credentials.</p><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[['vendors', 'Vendors'], ['products', 'Products'], ['orders', 'Orders'], ['sales', 'Completed sales'], ['analytics', 'Product analytics']].map(([type, label]) => <a key={type} href={`/api/admin/export?type=${type}`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 p-4 text-sm font-bold hover:border-violet-400 hover:text-violet-700">Download {label} CSV <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-700"/></a>)}</div></div>; }
function AnalyticsSection({ products }: {
    products: Product[];
}) { const ranked = products.filter(p => (p.likes_count || 0) > 0).sort((a, b) => (b.likes_count || 0) - (a.likes_count || 0)).slice(0, 8); return <div className="rounded-2xl border border-slate-200 bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black">Product engagement</h2><a href="/api/admin/export?type=analytics" className="rounded-lg border px-3 py-2 text-xs font-bold">Export analytics CSV</a></div><div className="mt-4 space-y-2">{ranked.map(p => <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm"><span className="font-semibold">{p.title}</span><span className="font-black">{p.likes_count} likes</span></div>)}{!ranked.length && <p className="text-sm text-slate-500">No engagement recorded yet.</p>}</div></div>; }
function Stat({ title, value }: {
    title: string;
    value: number;
}) { return <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><p className="text-sm text-slate-500">{title}</p><p className="mt-2 text-3xl font-black">{value.toLocaleString()}</p></div>; }



