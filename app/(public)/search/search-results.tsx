'use client';

import { useState } from 'react';
import ProductCard from '../components/ProductCard';
import { getFairProductsAction } from '../components/public-actions';
import { Product } from '../components/types/store';

export default function SearchResults({ query, initialProducts, initialHasMore }: {
    query: string;
    initialProducts: Product[];
    initialHasMore: boolean;
}) {
    const [products, setProducts] = useState(initialProducts);
    const [hasMore, setHasMore] = useState(initialHasMore);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const loadMore = async () => {
        if (loading || !hasMore) return;
        setLoading(true);
        setError('');
        try {
            const result = await getFairProductsAction({ search_query: query, page_limit: 20, page_offset: products.length });
            if (!result.success) { setError(result.error); return; }
            setProducts(current => {
                const ids = new Set(current.map(product => product.id));
                return [...current, ...result.products.filter(product => !ids.has(product.id))];
            });
            setHasMore(result.has_more);
        } catch {
            setError('Could not load more search results. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="mt-8" aria-live="polite">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-black text-slate-950">{products.length ? `${products.length}${hasMore ? '+' : ''} products found` : 'No products found'}</h2>
                {products.length > 0 && <p className="text-sm text-slate-500">Showing {products.length}{hasMore ? ' so far' : ''} for “{query}”</p>}
            </div>
            {error && <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p>}
            {products.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{products.map(product => <ProductCard key={product.id} product={product}/>)}</div> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center"><p className="font-bold text-slate-800">No matches for “{query}”</p><p className="mt-2 text-sm text-slate-500">Try a product name, brand, category, or seller.</p></div>}
            {hasMore && <div className="mt-8 text-center"><button type="button" onClick={() => void loadMore()} disabled={loading} className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-800 shadow-sm hover:border-violet-400 hover:text-violet-800 disabled:cursor-wait disabled:opacity-60">{loading ? 'Loading more…' : 'Load more results'}</button></div>}
        </section>
    );
}
