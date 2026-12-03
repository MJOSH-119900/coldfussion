'use client';

import { useMemo, useState } from 'react';
import type { Product } from '../../../(public)/components/types/store';

export default function SearchableProductPicker({ products, value, onChange, label = 'Search products' }: {
    products: Product[];
    value: string;
    onChange: (productId: string) => void;
    label?: string;
}) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const selected = products.find(product => product.id === value);
    const filtered = useMemo(() => {
        const term = query.trim().toLowerCase();
        return products.filter(product => !term || `${product.title} ${product.brand || ''} ${product.category || ''} ${product.id}`.toLowerCase().includes(term)).slice(0, 40);
    }, [products, query]);

    return <div className="relative">
        <input
            type="search"
            role="combobox"
            aria-label={label}
            aria-expanded={open}
            aria-controls="searchable-product-options"
            aria-autocomplete="list"
            value={open ? query : selected ? `${selected.title}${selected.brand ? ` · ${selected.brand}` : ''}` : query}
            onFocus={() => { setQuery(''); setOpen(true); }}
            onChange={event => { setQuery(event.target.value); setOpen(true); }}
            onKeyDown={event => { if (event.key === 'Escape') setOpen(false); if (event.key === 'Enter' && open && filtered[0]) { event.preventDefault(); onChange(filtered[0].id); setQuery(''); setOpen(false); } }}
            placeholder={label}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 outline-none focus:border-violet-500"
        />
        {open && <>
            <button type="button" aria-label="Close product search" onClick={() => setOpen(false)} className="fixed inset-0 z-20 cursor-default" />
            <div id="searchable-product-options" role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                {filtered.map(product => <button key={product.id} type="button" role="option" aria-selected={product.id === value} onClick={() => { onChange(product.id); setQuery(''); setOpen(false); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-violet-50">
                    <img src={product.images?.[0] || '/placeholder.png'} alt="" className="h-10 w-10 shrink-0 rounded-md bg-slate-100 object-cover" />
                    <span className="min-w-0"><span className="block truncate text-sm font-bold text-slate-800">{product.title}</span><span className="block truncate text-xs text-slate-500">{product.brand || 'Unbranded'} · {product.category || 'Uncategorized'}</span></span>
                </button>)}
                {!filtered.length && <p className="px-3 py-4 text-sm text-slate-500">No matching products found.</p>}
            </div>
        </>}
    </div>;
}
