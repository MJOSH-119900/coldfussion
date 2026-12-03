import Link from 'next/link';
import { getFairProductsAction } from '../components/public-actions';
import SearchResults from './search-results';
import { FaArrowLeft } from 'react-icons/fa6';

export default async function SearchPage({ searchParams }: {
    searchParams: Promise<{ q?: string | string[] }>;
}) {
    const params = await searchParams;
    const query = String(Array.isArray(params.q) ? params.q[0] || '' : params.q || '').trim().slice(0, 120);
    const result = query ? await getFairProductsAction({ search_query: query, page_limit: 20, page_offset: 0 }) : null;

    return (
        <main className="mx-auto min-h-[70vh] max-w-7xl px-4 pb-20 pt-8 sm:px-6">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-violet-700"><FaArrowLeft aria-hidden="true" className="h-3 w-3 text-violet-700"/> Back to store</Link>
            <section className="mt-6 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-violet-950 px-6 py-8 text-white sm:px-10 sm:py-10">
                <p className="text-xs font-bold uppercase tracking-[.2em] text-violet-300">Store search</p>
                <h1 className="mt-2 break-words text-3xl font-black sm:text-4xl">{query ? <>Results for <span className="text-violet-300">“{query}”</span></> : 'Find products'}</h1>
                <form action="/search" className="mt-6 flex max-w-2xl gap-2">
                    <label className="min-w-0 flex-1"><span className="sr-only">Search products</span><input name="q" defaultValue={query} maxLength={120} placeholder="Products, brands, sellers…" className="h-12 w-full rounded-xl border border-white/20 bg-white px-4 text-sm text-slate-950 outline-none focus:ring-2 focus:ring-violet-300"/></label>
                    <button className="h-12 rounded-xl bg-violet-500 px-5 text-sm font-bold text-white hover:bg-violet-400">Search</button>
                </form>
            </section>
            {result?.success ? <SearchResults query={query} initialProducts={result.products} initialHasMore={result.has_more}/> : result ? <p role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{result.error}</p> : null}
        </main>
    );
}
