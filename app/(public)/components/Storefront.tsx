'use client';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ProductCard from './ProductCard';
import GiveawayPopup from './GiveawayPopup';
import { useBranding } from './BrandingProvider';
import { BannerSettings, Product } from './types/store';
import { matchesProductSearch, matchesStorefrontCategory, matchesStorefrontSubcategory, normalizeProductMainCategory, PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';
import { getFairProductsAction } from './public-actions';
import { normalizeLatestProducts } from '../../../lib/latest-products';
import { FaArrowLeft, FaArrowRight, FaChevronDown, FaMagnifyingGlass, FaSliders, FaXmark } from 'react-icons/fa6';
const SPONSORED_SET_SIZE = 5;
function ProductRail({ title, subtitle, products }: {
    title: string;
    subtitle: string;
    products: Product[];
}) {
    const railRef = useRef<HTMLDivElement>(null);
    if (!products.length)
        return null;
    const vendorQueues = new Map<string, Product[]>();
    for (const product of products) {
        const queue = vendorQueues.get(product.vendor_id) || [];
        queue.push(product);
        vendorQueues.set(product.vendor_id, queue);
    }
    const balanced: Product[] = [];
    for (let round = 0; ; round++) {
        let added = false;
        for (const queue of vendorQueues.values()) {
            if (queue[round]) { balanced.push(queue[round]); added = true; }
        }
        if (!added) break;
    }
    const scrollRail = (direction: -1 | 1) => {
        const rail = railRef.current;
        if (rail) rail.scrollBy({ left: direction * Math.max(rail.clientWidth * 0.8, 224), behavior: 'smooth' });
    };
    return (<section className="mt-14 min-w-0 max-w-full overflow-hidden">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p style={{ color: 'var(--store-accent)' }} className="text-xs font-bold uppercase tracking-[.2em]">{subtitle} <span className="tracking-normal text-slate-400">· {balanced.length} {balanced.length === 1 ? 'product' : 'products'}</span></p><h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">{title}</h2></div>
        <div className="flex items-center gap-2">
          <Link href="#all-products" className="mr-1 inline-flex shrink-0 items-center gap-1 text-xs font-bold text-slate-600 hover:text-violet-700 sm:text-sm">Browse all <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-600"/></Link>
          {balanced.length > 4 && <>
            <button type="button" onClick={() => scrollRail(-1)} aria-label={`Scroll ${title} backward`} title={`Scroll ${title} backward`} className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-violet-700 shadow-sm transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900"><FaArrowLeft aria-hidden="true" className="h-3.5 w-3.5"/></button>
            <button type="button" onClick={() => scrollRail(1)} aria-label={`Scroll ${title} forward`} title={`Scroll ${title} forward`} className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-violet-700 shadow-sm transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900"><FaArrowRight aria-hidden="true" className="h-3.5 w-3.5"/></button>
          </>}
        </div>
      </div>
      <div ref={railRef} role="region" aria-label={`${title} products`} tabIndex={0} className="flex min-w-0 max-w-full snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-4 scroll-smooth">
        {balanced.map(p => <div key={p.id} className="shrink-0 snap-start"><ProductCard product={p} compact/></div>)}
      </div>
    </section>);
}

function selectRailProducts(candidates: Product[], alreadyShown: Set<string>, limit = 8) {
    const vendorQueues = new Map<string, Product[]>();
    for (const product of candidates) {
        if (alreadyShown.has(product.id)) continue;
        const queue = vendorQueues.get(product.vendor_id) || [];
        queue.push(product);
        vendorQueues.set(product.vendor_id, queue);
    }
    const balanced: Product[] = [];
    for (let round = 0; ; round++) {
        let added = false;
        for (const queue of vendorQueues.values()) {
            if (queue[round]) { balanced.push(queue[round]); added = true; }
        }
        if (!added) break;
    }
    const selected = balanced.slice(0, limit);
    selected.forEach(product => alreadyShown.add(product.id));
    return selected;
}

export default function Storefront({ products, initialFeedProducts = products, brandOptions = [], fairRpcReady = false, topSellingProducts = [], trendingProducts = [], currentYear, bannerSettings }: {
    products: Product[];
    initialFeedProducts?: Product[];
    brandOptions?: string[];
    fairRpcReady?: boolean;
    topSellingProducts?: Product[];
    trendingProducts?: Product[];
    currentYear: number;
    bannerSettings: BannerSettings;
}) {
    const router = useRouter();
    const categoryBarRef = useRef<HTMLDivElement>(null);
    const categoryHeadingRef = useRef<HTMLHeadingElement>(null);
    const categoryListRef = useRef<HTMLDivElement>(null);
    const categoryMeasureRef = useRef<HTMLDivElement>(null);
    const [visibleCategoryCount, setVisibleCategoryCount] = useState(1);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('All');
    const [moreCategoriesOpen, setMoreCategoriesOpen] = useState(false);
    const [brandFilter, setBrandFilter] = useState('All');
    const [subcategory, setSubcategory] = useState('All');
    const [openCategory, setOpenCategory] = useState<string | null>(null);
    const [sort, setSort] = useState('featured');
    const [condition, setCondition] = useState('all');
    const [availableOnly, setAvailableOnly] = useState(false);
    const [maxPrice, setMaxPrice] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const { brand } = useBranding();
    const [activeBanner, setActiveBanner] = useState(0);
    const [showFirstVisitGuide, setShowFirstVisitGuide] = useState(false);
    const [activeFeatured, setActiveFeatured] = useState(0);
    const [featuredNow, setFeaturedNow] = useState(0);
    const [sponsoredVisitorId, setSponsoredVisitorId] = useState('');
    const [sponsoredRotationOffset, setSponsoredRotationOffset] = useState<number | null>(null);
    const [feedProducts, setFeedProducts] = useState(initialFeedProducts);
    const [feedLoading, setFeedLoading] = useState(false);
    const [feedError, setFeedError] = useState('');
    const [hasMore, setHasMore] = useState(fairRpcReady && initialFeedProducts.length === 20);
    const requestSequence = useRef(0);
    const initializedRpc = useRef(false);
    const spotlightRef = useRef<HTMLElement | null>(null);
    const spotlightTouchStartX = useRef<number | null>(null);
    const trackedSponsoredEvents = useRef(new Set<string>());
    const banners = bannerSettings.slides;
    useEffect(() => {
        try {
            if (window.localStorage.getItem('centrafuse-storefront-guide-seen') !== 'true') queueMicrotask(() => setShowFirstVisitGuide(true));
        } catch { queueMicrotask(() => setShowFirstVisitGuide(true)); }
    }, []);
    const closeFirstVisitGuide = () => {
        setShowFirstVisitGuide(false);
        try { window.localStorage.setItem('centrafuse-storefront-guide-seen', 'true'); } catch { /* The help link remains available in the footer. */ }
    };
    const allSponsoredFeaturedProducts = useMemo(
        () => {
            if (!featuredNow) return [];
            const rank = new Map(bannerSettings.featuredProductIds.map((id, index) => [id, index]));
            return products
                .filter(product => product.is_featured && product.featured_until && Date.parse(product.featured_until) > featuredNow)
                .sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
        },
        [products, featuredNow, bannerSettings.featuredProductIds],
    );
    const sponsoredFeaturedProducts = useMemo(() => {
        if (!allSponsoredFeaturedProducts.length || sponsoredRotationOffset === null) return [];
        const offset = sponsoredRotationOffset % allSponsoredFeaturedProducts.length;
        const count = Math.min(SPONSORED_SET_SIZE, allSponsoredFeaturedProducts.length);
        return Array.from({ length: count }, (_, index) => allSponsoredFeaturedProducts[(offset + index) % allSponsoredFeaturedProducts.length]);
    }, [allSponsoredFeaturedProducts, sponsoredRotationOffset]);
    const spotlightProduct = sponsoredFeaturedProducts.length
        ? sponsoredFeaturedProducts[activeFeatured % sponsoredFeaturedProducts.length]
        : undefined;
    const intervalMultiplier = bannerSettings.intervalUnit === 'days' ? 86400000 : bannerSettings.intervalUnit === 'hours' ? 3600000 : 1000;
    const rotationMs = bannerSettings.intervalValue * intervalMultiplier;
    useEffect(() => {
        queueMicrotask(() => setFeaturedNow(Date.now()));
        const timer = window.setInterval(() => setFeaturedNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);
    useEffect(() => {
        const visitorKey = 'fussion-sponsored-visitor';
        const sessionRotationKey = 'fussion-sponsored-rotation-offset';
        const rotationCursorKey = 'fussion-sponsored-rotation-cursor';
        let visitorId = '';
        let rotationOffset = 0;
        try {
            visitorId = window.sessionStorage.getItem(visitorKey) || window.crypto.randomUUID();
            window.sessionStorage.setItem(visitorKey, visitorId);
            const currentOffset = window.sessionStorage.getItem(sessionRotationKey);
            if (currentOffset !== null) {
                rotationOffset = Math.max(0, Number(currentOffset) || 0);
            } else {
                rotationOffset = Math.max(0, Number(window.localStorage.getItem(rotationCursorKey)) || 0);
                window.localStorage.setItem(rotationCursorKey, String(rotationOffset + SPONSORED_SET_SIZE));
                window.sessionStorage.setItem(sessionRotationKey, String(rotationOffset));
            }
        } catch {
            visitorId = `visit-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        }
        queueMicrotask(() => {
            setSponsoredVisitorId(visitorId);
            setSponsoredRotationOffset(rotationOffset);
        });
    }, []);
    useEffect(() => { queueMicrotask(() => setActiveFeatured(0)); }, [sponsoredFeaturedProducts.length]);
    useEffect(() => {
        if (sponsoredFeaturedProducts.length < 2) return;
        const timeout = window.setTimeout(() => setActiveFeatured(current => (current + 1) % sponsoredFeaturedProducts.length), 7000);
        return () => window.clearTimeout(timeout);
    }, [activeFeatured, sponsoredFeaturedProducts.length]);
    const recordSponsoredEvent = useCallback((type: 'sponsored_impression' | 'sponsored_click', product: Product) => {
        if (!sponsoredVisitorId || !product.featured_until) return;
        const key = `${type}:${product.id}:${product.featured_until}`;
        if (trackedSponsoredEvents.current.has(key)) return;
        trackedSponsoredEvents.current.add(key);
        void fetch('/api/sponsored-analytics', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, productId: product.id, visitorId: sponsoredVisitorId, featuredUntil: product.featured_until }),
            keepalive: true,
        }).then(response => { if (!response.ok) trackedSponsoredEvents.current.delete(key); }).catch(() => trackedSponsoredEvents.current.delete(key));
    }, [sponsoredVisitorId]);
    useEffect(() => {
        const section = spotlightRef.current;
        if (!section || !spotlightProduct || !sponsoredVisitorId) return;
        let dwellTimer: ReturnType<typeof setTimeout> | undefined;
        const observer = new IntersectionObserver(entries => {
            const visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5) && document.visibilityState === 'visible';
            if (!visible) {
                if (dwellTimer) clearTimeout(dwellTimer);
                dwellTimer = undefined;
                return;
            }
            if (!dwellTimer) dwellTimer = setTimeout(() => recordSponsoredEvent('sponsored_impression', spotlightProduct), 1000);
        }, { threshold: [0.5] });
        observer.observe(section);
        return () => {
            observer.disconnect();
            if (dwellTimer) clearTimeout(dwellTimer);
        };
    }, [spotlightProduct, sponsoredVisitorId, recordSponsoredEvent]);
    useEffect(() => {
        if (!fairRpcReady) return;
        if (!initializedRpc.current) { initializedRpc.current = true; return; }
        const requestId = ++requestSequence.current;
        const timer = window.setTimeout(() => {
            setFeedLoading(true);
            setFeedError('');
            void getFairProductsAction({
                filter_category: category === 'All' ? null : category,
                filter_brand: brandFilter === 'All' ? null : brandFilter,
                search_query: query,
                page_limit: 20,
                page_offset: 0,
            }).then(result => {
                if (requestId !== requestSequence.current) return;
                if (!result.success) { setFeedError(result.error); setHasMore(false); return; }
                setFeedProducts(result.products);
                setHasMore(result.has_more);
            }).catch(error => {
                if (requestId === requestSequence.current) setFeedError(error instanceof Error ? error.message : 'Could not load products.');
            }).finally(() => { if (requestId === requestSequence.current) setFeedLoading(false); });
        }, 250);
        return () => window.clearTimeout(timer);
    }, [category, brandFilter, query, fairRpcReady]);
    useEffect(() => {
        if (banners.length < 2) return;
        const timeout = window.setTimeout(() => setActiveBanner(current => (current + 1) % banners.length), rotationMs);
        return () => window.clearTimeout(timeout);
    }, [activeBanner, banners.length, rotationMs]);
    const categoryCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const product of products) {
            if (product.category) {
                const mainCategory = normalizeProductMainCategory(product.category);
                counts.set(mainCategory, (counts.get(mainCategory) || 0) + 1);
            }
        }
        return counts;
    }, [products]);
    const categoryOptions = useMemo(() => {
        const additionalCategories = Array.from(new Set(products
            .map(product => normalizeProductMainCategory(product.category))
            .filter(category => category && !PRODUCT_MAIN_CATEGORIES.includes(category as typeof PRODUCT_MAIN_CATEGORIES[number]))))
            .sort((a, b) => a.localeCompare(b));
        return ['All', ...PRODUCT_MAIN_CATEGORIES, ...additionalCategories];
    }, [products]);
    const visibleCategoryOptions = categoryOptions.slice(0, visibleCategoryCount);
    const moreCategoryOptions = categoryOptions.slice(visibleCategoryCount);
    useEffect(() => {
        const bar = categoryBarRef.current;
        const heading = categoryHeadingRef.current;
        const list = categoryListRef.current;
        const measure = categoryMeasureRef.current;
        const moreButton = measure?.querySelector<HTMLElement>('[data-more-measure]');
        if (!bar || !heading || !list || !measure || !moreButton) return;

        let frame = 0;
        const recalculate = () => {
            const categoryButtons = Array.from(measure.querySelectorAll<HTMLElement>('[data-category-measure]'));
            const categoryWidths = categoryButtons.map(button => button.getBoundingClientRect().width);
            const outerGap = Number.parseFloat(getComputedStyle(bar).columnGap) || 0;
            const innerGap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
            const widthWithoutMore = bar.clientWidth - heading.getBoundingClientRect().width - outerGap;
            const allCategoriesWidth = categoryWidths.reduce((total, width) => total + width, 0) +
                Math.max(0, categoryWidths.length - 1) * innerGap;
            let fitCount = categoryWidths.length;

            if (allCategoriesWidth > widthWithoutMore) {
                const widthWithMore = widthWithoutMore - moreButton.getBoundingClientRect().width - outerGap;
                let usedWidth = 0;
                fitCount = 0;
                for (const width of categoryWidths) {
                    const nextWidth = usedWidth + (fitCount ? innerGap : 0) + width;
                    if (nextWidth > widthWithMore) break;
                    usedWidth = nextWidth;
                    fitCount++;
                }
            }

            setVisibleCategoryCount(current => current === fitCount ? current : fitCount);
        };
        const scheduleRecalculation = () => {
            window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(recalculate);
        };
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleRecalculation);
        observer?.observe(bar);
        observer?.observe(measure);
        window.addEventListener('resize', scheduleRecalculation);
        scheduleRecalculation();
        return () => {
            window.cancelAnimationFrame(frame);
            observer?.disconnect();
            window.removeEventListener('resize', scheduleRecalculation);
        };
    }, [categoryCounts, categoryOptions]);
    const subcategoriesByCategory = useMemo(() => {
        const counts = new Map<string, Map<string, number>>();
        for (const product of products) {
            const parent = normalizeProductMainCategory(product.category);
            const child = product.subcategory?.trim();
            if (!parent || !child) continue;
            const subcategories = counts.get(parent) || new Map<string, number>();
            subcategories.set(child, (subcategories.get(child) || 0) + 1);
            counts.set(parent, subcategories);
        }
        const options = new Map<string, { name: string; count: number }[]>();
        for (const [parent, children] of counts) {
            options.set(parent, Array.from(children, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)));
        }
        return options;
    }, [products]);
    const filtered = useMemo(() => {
        const term = query.trim().toLowerCase();
        const max = maxPrice.trim() ? Number(maxPrice) : Infinity;
        const result = feedProducts.filter(p => {
            const matchesCategory = matchesStorefrontCategory(p.category, category);
            const matchesBrand = brandFilter === 'All' || (p.brand || 'Unbranded') === brandFilter;
            const matchesSubcategory = matchesStorefrontSubcategory(p.subcategory, subcategory);
            const matchesSearch = !term || matchesProductSearch(term, [p.title, p.description, p.category, p.subcategory || '', p.brand || '', p.vendor_business_name || '', p.location || '', p.condition || 'new', ...(p.tags || [])].join(' '));
            const matchesCondition = condition === 'all' || (p.condition || 'new') === condition;
            const matchesAvailability = !availableOnly || (p.available_quantity ?? 0) > 0;
            const matchesPrice = p.is_custom || (Number.isFinite(max) ? p.price <= max : true);
            return matchesCategory && matchesBrand && matchesSubcategory && matchesSearch && matchesCondition && matchesAvailability && matchesPrice;
        });
        return result.sort((a, b) => {
            if (a.vendor_item_rank !== undefined && b.vendor_item_rank !== undefined && a.vendor_item_rank !== b.vendor_item_rank)
                return a.vendor_item_rank - b.vendor_item_rank;
            const aFeatured = Boolean(featuredNow && a.is_featured && a.featured_until && Date.parse(a.featured_until) > featuredNow);
            const bFeatured = Boolean(featuredNow && b.is_featured && b.featured_until && Date.parse(b.featured_until) > featuredNow);
            if (aFeatured !== bFeatured) return aFeatured ? -1 : 1;
            if ((sort === 'price-low' || sort === 'price-high') && Boolean(a.is_custom) !== Boolean(b.is_custom)) return a.is_custom ? 1 : -1;
            if (sort === 'price-low')
                return a.price - b.price;
            if (sort === 'price-high')
                return b.price - a.price;
            if (sort === 'name')
                return a.title.localeCompare(b.title);
            return 0;
        });
    }, [feedProducts, query, category, brandFilter, subcategory, sort, condition, availableOnly, maxPrice, featuredNow]);
    const alreadyShown = new Set<string>();
    // This server-rendered fallback keeps expired latest-product labels hidden before hydration.
    // eslint-disable-next-line react-hooks/purity
    const latestCandidates = normalizeLatestProducts(products, featuredNow || Date.now())
        .filter(p => p.is_latest)
        .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
    const latest = selectRailProducts(latestCandidates, alreadyShown, latestCandidates.length);
    const topSellingCandidates = topSellingProducts.length ? topSellingProducts : products.filter(p => p.is_top_selling);
    const topSelling = selectRailProducts(topSellingCandidates, alreadyShown);
    const trending = selectRailProducts(trendingProducts, alreadyShown);
    const groups = Array.from(new Set(products.map(p => normalizeProductMainCategory(p.category)))).filter(Boolean);
    const curatedGroups = groups.map(group => ({
        group,
        products: selectRailProducts(products.filter(p => normalizeProductMainCategory(p.category) === group), alreadyShown),
    }));
    const activeFilterCount = [
        category !== 'All',
        brandFilter !== 'All',
        subcategory !== 'All',
        condition !== 'all',
        sort !== 'featured',
        availableOnly,
        Boolean(maxPrice.trim()),
    ].filter(Boolean).length;
    const moveToResults = () => {
        requestAnimationFrame(() => {
            document.getElementById('all-products')?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
            });
        });
    };
    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setFiltersOpen(false);
        const term = query.trim();
        if (!term) {
            moveToResults();
            return;
        }
        router.push(`/search?q=${encodeURIComponent(term)}`);
    };
    const handleCategoryChange = (value: string) => {
        setCategory(value);
        setSubcategory('All');
        setOpenCategory(null);
        setFiltersOpen(false);
        moveToResults();
    };
    const loadMoreProducts = async () => {
        if (!fairRpcReady || feedLoading || !hasMore) return;
        const requestId = ++requestSequence.current;
        setFeedLoading(true);
        setFeedError('');
        try {
            const result = await getFairProductsAction({
                filter_category: category === 'All' ? null : category,
                filter_brand: brandFilter === 'All' ? null : brandFilter,
                search_query: query,
                page_limit: 20,
                page_offset: feedProducts.length,
            });
            if (requestId !== requestSequence.current) return;
            if (!result.success) { setFeedError(result.error); setHasMore(false); return; }
            setFeedProducts(current => {
                const existing = new Set(current.map(product => product.id));
                return [...current, ...result.products.filter(product => !existing.has(product.id))];
            });
            setHasMore(result.has_more);
        } catch (error) {
            if (requestId === requestSequence.current) setFeedError(error instanceof Error ? error.message : 'Could not load more products.');
        } finally {
            if (requestId === requestSequence.current) setFeedLoading(false);
        }
    };
    const handleCategoryTabClick = (value: string) => {
        setMoreCategoriesOpen(false);
        setCategory(value);
        setSubcategory('All');
        setOpenCategory(subcategoriesByCategory.has(value) ? value : null);
        moveToResults();
    };
    const handleSubcategoryChange = (parent: string, value: string) => {
        setCategory(parent);
        setSubcategory(value);
        setOpenCategory(parent);
        moveToResults();
    };
    return (<main className="mx-auto max-w-7xl px-4 pb-20 pt-5 sm:px-6">
      <form onSubmit={handleSearch} className="sticky top-16 z-20 -mx-4 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6 sm:py-3">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-1 gap-2">
            <label className="relative min-w-0 flex-1"><span className="sr-only">Search the store</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search products, brands, sellers…" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-violet-500 focus:bg-white"/></label>
            <button type="submit" aria-label="Search products" title="Search products" style={{ backgroundColor: 'var(--store-primary)' }} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm hover:brightness-110"><FaMagnifyingGlass aria-hidden="true" className="h-4 w-4 text-white"/><span className="hidden sm:inline">Search</span></button>
            <button type="button" aria-expanded={filtersOpen} aria-controls="storefront-filter-controls" onClick={() => setFiltersOpen(open => !open)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 shadow-sm hover:border-violet-300 hover:text-violet-700 sm:hidden">
              <FaSliders aria-hidden="true" className="h-4 w-4 text-violet-700"/>
              Filters{activeFilterCount > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-100 px-1 text-[10px] text-violet-800">{activeFilterCount}</span> : null}
            </button>
          </div>
          <div id="storefront-filter-controls" className={`${filtersOpen ? 'grid' : 'hidden'} grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:justify-start xl:flex-nowrap`}>
            <select aria-label="Filter category" value={category} onChange={e => handleCategoryChange(e.target.value)} className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold sm:w-40"><option value="All">All categories</option>{categoryOptions.filter(c => c !== 'All').map(c => <option key={c} value={c}>{c}</option>)}</select>
            <select aria-label="Filter brand" value={brandFilter} onChange={event => setBrandFilter(event.target.value)} className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold sm:w-40"><option value="All">All brands</option>{brandOptions.map(value => <option key={value} value={value}>{value}</option>)}</select>
            <select aria-label="Filter condition" value={condition} onChange={e => setCondition(e.target.value)} className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold sm:w-36"><option value="all">Any condition</option><option value="new">New</option><option value="used">Used</option><option value="spare-part">Spare parts</option></select>
            <select aria-label="Sort products" value={sort} onChange={e => setSort(e.target.value)} className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold sm:w-44"><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name A–Z</option></select>
            <label className="flex h-10 min-w-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-600 sm:px-3"><input type="checkbox" checked={availableOnly} onChange={e => setAvailableOnly(e.target.checked)} className="h-4 w-4 shrink-0 rounded border-slate-300"/> In stock only</label>
            <label className="flex h-10 min-w-0 items-center justify-between gap-1 rounded-xl border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-600 sm:gap-2 sm:px-3"><span className="shrink-0">Max price</span><input value={maxPrice} onChange={e => setMaxPrice(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Any" className="h-8 w-14 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 sm:w-24 sm:px-3"/></label>
            <button type="button" onClick={() => { setQuery(''); setCategory('All'); setBrandFilter('All'); setSubcategory('All'); setOpenCategory(null); setSort('featured'); setCondition('all'); setAvailableOnly(false); setMaxPrice(''); setFiltersOpen(false); }} className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-600 hover:border-slate-400">Clear filters</button>
          </div>
        </div>
      </form>
      <section
        aria-labelledby="shop-categories-heading"
        onMouseLeave={() => setOpenCategory(null)}
        onBlurCapture={event => {
            const nextTarget = event.relatedTarget;
            if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) { setOpenCategory(null); setMoreCategoriesOpen(false); }
        }}
        onKeyDown={event => {
            if (event.key === 'Escape') { setOpenCategory(null); setMoreCategoriesOpen(false); }
        }}
        style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--store-primary) 9%, white), white 52%, color-mix(in srgb, var(--store-accent) 8%, white))' }}
        className="relative -mx-4 border-b border-slate-100 px-4 py-3 sm:-mx-6 sm:px-6 xl:sticky xl:top-[176px] xl:z-10"
      >
        <div ref={categoryBarRef} className="relative mx-auto flex max-w-7xl items-center gap-2 sm:gap-3">
          <h2 ref={categoryHeadingRef} id="shop-categories-heading" className="shrink-0 text-xs font-black text-slate-950 sm:text-sm">Shop by category</h2>
          <div ref={categoryListRef} role="group" aria-label="Filter by category" className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap pb-1">
            {visibleCategoryOptions.map(c => {
                const count = c === 'All' ? products.length : categoryCounts.get(c) || 0;
                const selected = category === c;
                const subcategories = subcategoriesByCategory.get(c) || [];
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={selected}
                    aria-expanded={subcategories.length ? openCategory === c : undefined}
                    aria-controls={openCategory === c && subcategories.length ? 'subcategory-menu' : undefined}
                    onMouseEnter={() => setOpenCategory(subcategories.length ? c : null)}
                    onFocus={() => {
                        if (subcategories.length) setOpenCategory(c);
                    }}
                    onClick={() => handleCategoryTabClick(c)}
                    style={selected ? { backgroundColor: 'var(--store-primary)', borderColor: 'var(--store-primary)' } : undefined}
                    className={`inline-flex h-9 max-w-[12rem] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition sm:h-10 sm:gap-2 sm:px-3 sm:text-xs ${selected ? 'text-white shadow-sm' : 'border-slate-200 bg-white/90 text-slate-700 hover:border-violet-300 hover:bg-white hover:text-violet-700'}`}
                  >
                    <span className="max-w-[9rem] truncate">{c}</span>
                    <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-extrabold sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-[10px] ${selected ? 'bg-white/20 text-white' : 'bg-violet-50 text-violet-700'}`}>{count}</span>
                  </button>
                );
            })}
          </div>
          {moreCategoryOptions.length > 0 && <div className="relative shrink-0">
            <button
              type="button"
              aria-label={moreCategoryOptions.includes(category) ? `More categories. Selected: ${category}` : `${moreCategoryOptions.length} more categories`}
              aria-expanded={moreCategoriesOpen}
              aria-controls="more-category-menu"
              onClick={() => {
                  setOpenCategory(null);
                  setMoreCategoriesOpen(value => !value);
              }}
              style={moreCategoryOptions.includes(category) ? { backgroundColor: 'var(--store-primary)', borderColor: 'var(--store-primary)' } : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-black shadow-sm transition sm:h-10 sm:px-3 sm:text-xs ${moreCategoryOptions.includes(category) ? 'text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-violet-400 hover:text-violet-800'}`}
            >
              <span>More</span>
              {moreCategoryOptions.includes(category) && <span className="sr-only">Selected category: {category}</span>}
              <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-extrabold ${moreCategoryOptions.includes(category) ? 'bg-white/20 text-white' : 'bg-violet-50 text-violet-700'}`}>{moreCategoryOptions.length}</span>
              <FaChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform ${moreCategoriesOpen ? 'rotate-180' : ''} ${moreCategoryOptions.includes(category) ? 'text-white' : 'text-violet-700'}`}/>
            </button>
            {moreCategoriesOpen && <div id="more-category-menu" role="group" aria-label="More categories" className="absolute right-0 top-full z-40 mt-2 w-[min(92vw,32rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl ring-1 ring-slate-950/5">
              <div className="mb-3 flex items-center justify-between gap-3 border-b border-slate-100 px-1 pb-3">
                <div><p className="text-sm font-black text-slate-950">More categories</p><p className="mt-0.5 text-xs text-slate-500">Choose a category to narrow the collection.</p></div>
                <button type="button" aria-label="Close categories" title="Close categories" onClick={() => setMoreCategoriesOpen(false)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><FaXmark aria-hidden="true" className="h-4 w-4 text-rose-600"/></button>
              </div>
              <div className="grid max-h-[60vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {moreCategoryOptions.map(value => {
                    const selected = category === value;
                    return <button key={value} type="button" aria-pressed={selected} onClick={() => handleCategoryTabClick(value)} style={selected ? { borderColor: 'var(--store-primary)', backgroundColor: 'color-mix(in srgb, var(--store-primary) 8%, white)' } : undefined} className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${selected ? 'text-slate-950 shadow-sm' : 'border-slate-200 text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800'}`}>
                      <span className="min-w-0 truncate">{value}</span>
                      <span className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${selected ? 'text-violet-800' : 'bg-slate-100 text-slate-500'}`}>{categoryCounts.get(value) || 0}</span>
                    </button>;
                })}
              </div>
            </div>}
            <div ref={categoryMeasureRef} aria-hidden="true" className="pointer-events-none absolute -left-[10000px] top-0 -z-10 flex w-max items-center gap-2 whitespace-nowrap opacity-0 sm:gap-3">
              {categoryOptions.map(value => {
                  const count = value === 'All' ? products.length : categoryCounts.get(value) || 0;
                  return <span key={value} data-category-measure className="inline-flex h-9 max-w-[12rem] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-2.5 text-[11px] font-bold sm:h-10 sm:gap-2 sm:px-3 sm:text-xs">
                    <span className="max-w-[9rem] truncate">{value}</span>
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-50 px-1 text-[9px] font-extrabold text-violet-700 sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-[10px]">{count}</span>
                  </span>;
              })}
              <span data-more-measure className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-black text-slate-800 shadow-sm sm:h-10 sm:px-3 sm:text-xs">
                More<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-50 px-1 text-[9px] font-extrabold text-violet-700">{categoryOptions.length}</span>
                <FaChevronDown aria-hidden="true" className="h-3 w-3 text-violet-700"/>
              </span>
            </div>
          </div>}
          {openCategory && subcategoriesByCategory.get(openCategory)?.length ? (
            <div id="subcategory-menu" className="absolute left-0 right-0 top-full z-30 mt-2 rounded-2xl border border-violet-100 bg-white/95 p-3 shadow-xl backdrop-blur">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Browse {openCategory}</p>
                <button type="button" aria-pressed={subcategory === 'All'} onClick={() => handleSubcategoryChange(openCategory, 'All')} className="text-xs font-bold text-violet-700 hover:text-violet-900">All {openCategory}</button>
              </div>
              <div role="group" aria-label={`${openCategory} subcategories`} className="flex flex-wrap gap-2">
                {subcategoriesByCategory.get(openCategory)?.map(option => (
                  <button key={option.name} type="button" aria-pressed={subcategory === option.name} onClick={() => handleSubcategoryChange(openCategory, option.name)} style={subcategory === option.name ? { backgroundColor: 'var(--store-primary)', borderColor: 'var(--store-primary)' } : undefined} className={`inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${subcategory === option.name ? 'text-white' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800'}`}>
                    {option.name}<span className={`text-[10px] ${subcategory === option.name ? 'text-violet-100' : 'text-slate-400'}`}>{option.count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {products.some(p => p.giveaway) && (<section className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-700">Giveaway announcement</p>
          <div className="mt-1 space-y-1">
            {products.filter(p => p.giveaway).map(p => <Link key={p.id} href={`/product/${p.id}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm font-semibold hover:bg-emerald-100 hover:underline"><span>{p.giveaway_announcement || `${p.title} is currently featured as a giveaway.`}</span><FaArrowRight aria-hidden="true" className="h-3 w-3 shrink-0 text-emerald-700"/></Link>)}
          </div>
        </section>)}

      {featuredNow > 0 && allSponsoredFeaturedProducts.length === 0 && <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-6 py-12 text-white sm:px-12 sm:py-16">
          <div className="absolute -right-16 -top-28 h-80 w-80 rounded-full bg-violet-600/30 blur-3xl"/>
          <div className="relative max-w-2xl">
            <p style={{ color: 'var(--store-accent)' }} className="text-xs font-bold uppercase tracking-[.25em]">The {brand.companyName} edit</p>
            <h1 className="mt-4 text-4xl font-black leading-tight tracking-tight sm:text-6xl">Good finds.<br /><span className="bg-clip-text text-transparent" style={{ backgroundImage: 'linear-gradient(90deg, var(--store-accent), var(--store-primary))' }}>All in one place.</span></h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-slate-300 sm:text-base">Discover standout tech, fashion and everyday essentials from trusted sellers.</p>
            <a href="#all-products" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 hover:bg-violet-100">Explore products <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-700"/></a>
          </div>
        </section>}

      {spotlightProduct && <section ref={spotlightRef} aria-label="Sponsored featured products" aria-roledescription={sponsoredFeaturedProducts.length > 1 ? 'carousel' : undefined} onTouchStart={event => { spotlightTouchStartX.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={event => { const start = spotlightTouchStartX.current; const end = event.changedTouches[0]?.clientX; spotlightTouchStartX.current = null; if (start === null || end === undefined || sponsoredFeaturedProducts.length < 2) return; const distance = end - start; if (Math.abs(distance) < 48) return; setActiveFeatured(current => (current + (distance < 0 ? 1 : -1) + sponsoredFeaturedProducts.length) % sponsoredFeaturedProducts.length); }} onTouchCancel={() => { spotlightTouchStartX.current = null; }} className="relative mt-8 grid overflow-hidden rounded-[2rem] bg-slate-950 text-white shadow-xl md:min-h-[340px] md:grid-cols-[1fr_1.1fr]">
        <div className="relative min-h-56 bg-slate-900 md:min-h-[340px]">
          {spotlightProduct.images?.[0] ? <img src={spotlightProduct.images[0]} alt={spotlightProduct.title} className="absolute inset-0 h-full w-full object-cover"/> : <div className="absolute inset-0 bg-gradient-to-br from-violet-900 to-slate-950"/>}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 to-transparent md:bg-gradient-to-r md:from-transparent md:to-slate-950/20"/>
        </div>
        <div className="relative flex flex-col items-start justify-center p-6 sm:p-9">
          <p className="rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-[10px] font-black uppercase tracking-[.18em] text-amber-200">Sponsored · Featured product</p>
          <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-violet-200">{normalizeProductMainCategory(spotlightProduct.category)}{spotlightProduct.brand ? ` · ${spotlightProduct.brand}` : ''}</p>
          <h2 className="mt-2 line-clamp-2 text-3xl font-black sm:text-4xl">{spotlightProduct.title}</h2>
          <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-6 text-slate-300">{spotlightProduct.description}</p>
          <div className="mt-6 flex w-full flex-wrap items-center justify-between gap-3">
            <p className="text-xl font-black">{spotlightProduct.is_custom ? 'Contact maker for a quote' : `₦${spotlightProduct.price.toLocaleString()}`}</p>
            <div className="flex items-center gap-2">
              <Link href={`/product/${spotlightProduct.id}`} onClick={() => recordSponsoredEvent('sponsored_click', spotlightProduct)} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 hover:bg-violet-100">View product <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-700"/></Link>
            </div>
          </div>
        </div>
        {sponsoredFeaturedProducts.length > 1 && <>
          <button type="button" onClick={() => setActiveFeatured(current => (current - 1 + sponsoredFeaturedProducts.length) % sponsoredFeaturedProducts.length)} aria-label="Previous featured product" className="absolute left-3 top-28 z-20 grid h-11 w-11 place-items-center rounded-full border border-white/50 bg-slate-950/60 text-white shadow-lg backdrop-blur transition hover:bg-slate-950/90 md:left-4 md:top-1/2 md:-translate-y-1/2"><FaArrowLeft aria-hidden="true" className="h-4 w-4"/></button>
          <button type="button" onClick={() => setActiveFeatured(current => (current + 1) % sponsoredFeaturedProducts.length)} aria-label="Next featured product" className="absolute right-3 top-28 z-20 grid h-11 w-11 place-items-center rounded-full border border-white/50 bg-slate-950/60 text-white shadow-lg backdrop-blur transition hover:bg-slate-950/90 md:right-4 md:top-1/2 md:-translate-y-1/2"><FaArrowRight aria-hidden="true" className="h-4 w-4"/></button>
          <div aria-label={`Featured product ${activeFeatured % sponsoredFeaturedProducts.length + 1} of ${sponsoredFeaturedProducts.length}`} className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-slate-950/60 px-3 py-2 shadow-md backdrop-blur">
            {sponsoredFeaturedProducts.map((product, index) => <button key={product.id} type="button" onClick={() => setActiveFeatured(index)} aria-label={`Show featured product ${index + 1}: ${product.title}`} aria-current={index === activeFeatured % sponsoredFeaturedProducts.length ? 'true' : undefined} className={`h-1.5 rounded-full transition-all ${index === activeFeatured % sponsoredFeaturedProducts.length ? 'w-8 bg-white' : 'w-4 bg-white/45 hover:bg-white/75'}`} />)}
          </div>
        </>}
      </section>}

      <div id="latest"><ProductRail title="Latest drops" subtitle={`Fresh on ${brand.companyName}`} products={latest}/></div>
      <ProductRail title="Top sellers" subtitle="Based on completed sales" products={topSelling}/>
      <ProductRail title="Trending now" subtitle="Recent shopper interest" products={trending}/>


      {curatedGroups.map(({ group, products: curatedProducts }) => <ProductRail key={group} title={group} subtitle="Browse by category" products={curatedProducts}/>)}

      <section id="all-products" className="mt-16 scroll-mt-36">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">The collection</p><h2 className="mt-1 text-3xl font-black text-slate-950">Explore products</h2></div>
          <span className="text-sm text-slate-500">{filtered.length} items{feedLoading ? ' · Loading…' : ''}</span>
        </div>
        {feedError && <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{feedError}</p>}
        {filtered.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{filtered.map(p => <ProductCard key={p.id} product={p}/>)}</div> : <div className="rounded-2xl border border-dashed border-slate-300 py-16 text-center text-slate-500">{feedLoading ? 'Loading products…' : 'No products match your search. Try another keyword or category.'}</div>}
        {fairRpcReady && hasMore && <div className="mt-7 text-center"><button type="button" onClick={() => void loadMoreProducts()} disabled={feedLoading} className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-800 shadow-sm hover:border-violet-400 hover:text-violet-800 disabled:cursor-wait disabled:opacity-60">{feedLoading ? 'Loading products…' : 'Load more products'}</button></div>}
      </section>
      {banners.length > 0 && <section aria-label="Homepage banners" aria-roledescription={banners.length > 1 ? 'carousel' : undefined} className="relative mt-16 min-h-[300px] overflow-hidden rounded-[2rem] bg-slate-950 text-white shadow-xl sm:min-h-[360px]">
        <img src={banners[activeBanner]?.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20" />
        <Link href={banners[activeBanner]?.button_url || '/#all-products'} aria-label={`${banners[activeBanner]?.title}: open banner`} className="absolute inset-0 z-0"/>
        <div className="relative z-10 flex min-h-[300px] items-center px-6 py-12 sm:min-h-[360px] sm:px-12 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[.25em] text-amber-300">Featured on {brand.companyName}</p>
            <h2 className="mt-4 text-4xl font-black leading-tight tracking-tight sm:text-6xl">{banners[activeBanner]?.title}</h2>
            {banners[activeBanner]?.description && <p className="mt-4 max-w-lg text-sm leading-6 text-slate-200 sm:text-base">{banners[activeBanner].description}</p>}
            {banners[activeBanner]?.button_label && <Link href={banners[activeBanner]?.button_url || '/#all-products'} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-100">{banners[activeBanner].button_label} <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-700"/></Link>}
          </div>
        </div>
        {banners.length > 1 && <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 rounded-full bg-slate-950/50 p-1.5 backdrop-blur sm:bottom-5 sm:right-6">
          <button type="button" onClick={() => setActiveBanner(current => (current - 1 + banners.length) % banners.length)} aria-label="Previous banner" className="grid h-9 w-9 place-items-center rounded-full border border-white/30 text-white hover:bg-white/10"><FaArrowLeft aria-hidden="true" className="h-3.5 w-3.5"/></button>
          <span className="min-w-12 text-center text-xs font-semibold text-white">{activeBanner % banners.length + 1} / {banners.length}</span>
          <button type="button" onClick={() => setActiveBanner(current => (current + 1) % banners.length)} aria-label="Next banner" className="grid h-9 w-9 place-items-center rounded-full border border-white/30 text-white hover:bg-white/10"><FaArrowRight aria-hidden="true" className="h-3.5 w-3.5"/></button>
        </div>}
      </section>}
      <section className="mt-16 rounded-3xl bg-violet-50 p-6 ring-1 ring-violet-100 sm:flex sm:items-center sm:justify-between sm:gap-6"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Sell on {brand.companyName}</p><h2 className="mt-1 text-2xl font-black text-slate-950">Have products customers will love?</h2><p className="mt-2 text-sm text-slate-600">Apply as a vendor and send your application directly to our admin on WhatsApp.</p></div><Link href="/vendor/sell" className="mt-5 inline-flex shrink-0 items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 sm:mt-0">Become a seller <FaArrowRight aria-hidden="true" className="h-3 w-3 text-violet-200"/></Link></section>

      {showFirstVisitGuide && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
        <section role="dialog" aria-modal="true" aria-labelledby="first-visit-guide-title" className="my-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="bg-slate-950 px-6 py-7 text-white sm:px-8">
            <p className="text-xs font-black uppercase tracking-[.2em] text-violet-300">A quick shopping guide</p>
            <h2 id="first-visit-guide-title" className="mt-2 text-2xl font-black sm:text-3xl">Know what you’re viewing</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4"><p className="font-bold">Available product</p><p className="mt-2 text-sm leading-6 text-slate-300">Finished stock with a listed price and quantity. Add it to your cart, then confirm details and payment directly with the seller.</p></div>
              <div className="rounded-2xl border border-violet-300/40 bg-violet-500/10 p-4"><p className="font-bold text-violet-100">Custom: Made to order</p><p className="mt-2 text-sm leading-6 text-slate-200">A maker’s example, not ready stock. There is no cart or checkout. Contact the maker and agree on the design, price, timing, and delivery before paying.</p></div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
            <Link href="/faq#custom-order-guidelines" onClick={closeFirstVisitGuide} className="text-sm font-bold text-violet-800 underline underline-offset-2">Read Help &amp; Safety</Link>
            <button type="button" onClick={closeFirstVisitGuide} className="rounded-xl bg-violet-700 px-5 py-3 text-sm font-bold text-white hover:bg-violet-800">Continue browsing</button>
          </div>
        </section>
      </div>}
      <GiveawayPopup products={products} />
      <footer className="mt-20 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-slate-200 pt-8 text-sm text-slate-500"><span>© {currentYear} {brand.companyName}. Discover something good.</span><Link href="/about" className="font-semibold text-slate-600 hover:text-violet-700">About us</Link><Link href="/faq" className="font-semibold text-slate-600 hover:text-violet-700">Help &amp; safety</Link></footer>
    </main>);
}
