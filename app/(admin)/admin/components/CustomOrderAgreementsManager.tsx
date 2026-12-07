'use client';

import { useEffect, useState } from 'react';
import { getAdminCustomOrderAgreementsAction } from '../actions';

type Agreement = Awaited<ReturnType<typeof getAdminCustomOrderAgreementsAction>>[number];

export default function CustomOrderAgreementsManager() {
  const [items, setItems] = useState<Agreement[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { void getAdminCustomOrderAgreementsAction().then(setItems).catch(() => setError('Could not load custom order agreement records.')); }, []);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <h2 className="text-xl font-black text-slate-950">Custom order agreement copies</h2>
    <p className="mt-1 text-sm leading-6 text-slate-600">Private record copies submitted by vendors. Reviewing or storing a copy does not make Centrafuse a party to the agreement or resolve a dispute.</p>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    <div className="mt-5 space-y-3">{items.map(item => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"><div><p className="font-bold text-slate-900">{item.order_reference || `Order with ${item.buyer_name}`}</p><p className="mt-1 text-sm text-slate-600">Vendor: {item.vendor_name}{item.vendor_username ? ` (@${item.vendor_username})` : ''} · Buyer: {item.buyer_name}{item.buyer_contact ? ` · ${item.buyer_contact}` : ''}</p><p className="mt-1 text-xs text-slate-500">Uploaded {new Date(item.created_at).toLocaleString()}</p></div><a href={item.document_url} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700">Open private copy</a></article>)}{!items.length && !error && <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No agreement copies have been submitted.</p>}</div>
  </section>;
}
