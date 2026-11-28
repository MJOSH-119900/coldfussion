'use client';
import { useEffect, useMemo, useState } from 'react';
import { useCart } from '../(public)/components/CartProvider';
import ProductCard from '../(public)/components/ProductCard';
import { Product } from '../(public)/components/types/store';
import { getPublicProductsAction } from '../(public)/components/public-actions';
import { useToast } from '../components/ToastProvider';
import { BackToStorefrontLink, ContinueShoppingLink } from '../(public)/components/StorefrontLinks';
export default function WishlistPage() {
    const { wishlist, isReady } = useCart();
    const { notify } = useToast();
    const [products, setProducts] = useState<Product[]>([]);
    const [productsLoading, setProductsLoading] = useState(true);
    useEffect(() => {
        let active = true;
        getPublicProductsAction().then(items => {
            if (active)
                setProducts(items);
        }).catch(error => {
            if (active)
                notify('error', error instanceof Error ? error.message : 'Could not load saved products.', 'Wishlist loading failed');
        }).finally(() => {
            if (active)
                setProductsLoading(false);
        });
        return () => { active = false; };
    }, [notify]);
    const savedProducts = useMemo(() => products.filter(product => wishlist.includes(product.id)), [products, wishlist]);
    if (!isReady || productsLoading)
        return <main className="mx-auto max-w-6xl px-4 py-20 text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-violet-100 border-t-violet-600"/><p className="mt-4 text-sm font-semibold text-slate-500">Restoring your wishlist…</p></main>;
    return <main className="mx-auto max-w-6xl px-4 py-8 sm:py-10"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Saved items</p><h1 className="mt-1 text-3xl font-black">Wishlist</h1></div><BackToStorefrontLink label="Back to shopping"/></div>{savedProducts.length ? <><div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">{savedProducts.map(product => <ProductCard key={product.id} product={product}/>)}</div><div className="mt-8 flex justify-center"><ContinueShoppingLink/></div></> : <div className="mx-auto mt-8 max-w-xl rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><div aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-600"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-7 w-7"><path strokeLinecap="round" strokeLinejoin="round" d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg></div><h2 className="mt-4 text-xl font-black text-slate-950">No saved items yet</h2><p className="mt-2 text-sm leading-6 text-slate-500">Tap the heart on a product to keep it here for later.</p><ContinueShoppingLink className="mt-6"/></div>}</main>;
}
