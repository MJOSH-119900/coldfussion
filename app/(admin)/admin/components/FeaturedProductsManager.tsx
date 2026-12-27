'use client';

import { useMemo, useState, useTransition } from 'react';
import type { BannerSettings, Product } from '../../../(public)/components/types/store';
import { saveFeaturedProductOrderAction } from '../actions';
import { useToast } from '../../../components/ToastProvider';

export default function FeaturedProductsManager({ products, initialOrder }: { products: Product[]; initialOrder: BannerSettings['featuredProductIds'] }) {
    const [order, setOrder] = useState(initialOrder);
    const [pending, startTransition] = useTransition();
    const { notify } = useToast();
    const eligible = useMemo(() => {
        const winners = new Map<string, Product>();
        for (const product of products) {
            const expiresAt = Date.parse(product.featured_until || '');
            // Expiry is evaluated at render time so an expired paid boost stops winning immediately.
            // eslint-disable-next-line react-hooks/purity
            if (!product.is_featured || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) continue;
            const current = winners.get(product.vendor_id);
            if (!current || expiresAt > Date.parse(current.featured_until || '')) winners.set(product.vendor_id, product);
        }
        return [...winners.values()];
    }, [products]);
    const ordered = useMemo(() => {
        const rank = new Map(order.map((id, index) => [id, index]));
        return [...eligible].sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }, [eligible, order]);
    function move(index: number, offset: -1 | 1) {
        const next = ordered.map(product => product.id);
        const target = index + offset;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        setOrder(next);
    }

    function save() {
        const productIds = ordered.map(product => product.id);
        startTransition(async () => {
            const result = await saveFeaturedProductOrderAction(productIds);
            if (!result.success) { notify('error', result.error || 'Could not save featured order.', 'Save failed'); return; }
            setOrder(result.productIds || productIds);
            notify('success', 'The storefront featured rotation order has been saved.', 'Featured order saved');
        });
    }

    return <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Sponsored placements</p>
        <h3 className="mt-1 text-lg font-black">Featured product order</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">Set the order for active, approved vendor boosts. Paid placements stay eligible until their approved expiry; this controls which products lead the rotation and which appear in later groups of five.</p>
        {!eligible.length ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">There are no active approved featured boosts to order.</p> : <>
            <ol className="mt-4 space-y-2">{ordered.map((product, index) => <li key={product.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <span className="w-7 shrink-0 text-center text-xs font-black text-slate-400">{index + 1}</span>
                <img src={product.images?.[0] || '/placeholder.png'} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-slate-100 object-cover" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{product.title}</span><span className="block truncate text-xs text-slate-500">{product.brand || 'Unbranded'} · Featured until {new Date(product.featured_until || '').toLocaleDateString()}</span></span>
                <div className="flex gap-1"><button type="button" disabled={index === 0 || pending} aria-label={`Move ${product.title} up`} onClick={() => move(index, -1)} className="grid h-9 w-9 place-items-center rounded-lg border text-sm font-black disabled:opacity-30">↑</button><button type="button" disabled={index === ordered.length - 1 || pending} aria-label={`Move ${product.title} down`} onClick={() => move(index, 1)} className="grid h-9 w-9 place-items-center rounded-lg border text-sm font-black disabled:opacity-30">↓</button></div>
            </li>)}</ol>
            <button type="button" disabled={pending} onClick={save} className="mt-4 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{pending ? 'Saving…' : 'Save featured order'}</button>
        </>}
    </section>;
}
