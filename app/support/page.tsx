import Link from 'next/link';
import { getSupportSettings } from '../../lib/support';
import { getBrandSettings } from '../../lib/branding';
import { FaArrowLeft } from 'react-icons/fa6';

export default async function SupportPage() {
    const [support, brand] = await Promise.all([getSupportSettings(), getBrandSettings()]);
    const hasContact = support.email || support.phone || support.whatsapp;
    const whatsappUrl = support.whatsapp ? `https://wa.me/${support.whatsapp.replace(/\D/g, '')}` : '';

    return <main className="mx-auto min-h-[70vh] max-w-4xl px-4 pb-20 pt-8 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-violet-700"><FaArrowLeft aria-hidden="true" className="h-3 w-3 text-violet-700"/> Back to store</Link>
        <section className="mt-6 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-violet-950 px-6 py-10 text-white sm:px-10">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-violet-300">Customer care</p>
            <h1 className="mt-2 text-4xl font-black">Contact {brand.companyName} support</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">{support.instructions}</p>
        </section>
        <section className="mt-6 grid gap-4 sm:grid-cols-2">
            {support.email && <a href={`mailto:${support.email}`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-violet-300 hover:shadow-md"><span className="text-xs font-bold uppercase tracking-wider text-violet-700">Email us</span><span className="mt-2 block break-all text-lg font-bold text-slate-950">{support.email}</span><span className="mt-2 block text-sm text-slate-500">Open your email app to contact support.</span></a>}
            {support.phone && <a href={`tel:${support.phone.replace(/[^\d+]/g, '')}`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-violet-300 hover:shadow-md"><span className="text-xs font-bold uppercase tracking-wider text-violet-700">Call support</span><span className="mt-2 block text-lg font-bold text-slate-950">{support.phone}</span><span className="mt-2 block text-sm text-slate-500">Tap to call from your device.</span></a>}
            {support.whatsapp && <a href={whatsappUrl} target="_blank" rel="noreferrer" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md"><span className="text-xs font-bold uppercase tracking-wider text-emerald-700">WhatsApp</span><span className="mt-2 block text-lg font-bold text-slate-950">Message support</span><span className="mt-2 block text-sm text-slate-500">Chat with the support team.</span></a>}
            {support.hours && <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><span className="text-xs font-bold uppercase tracking-wider text-violet-700">Support hours</span><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{support.hours}</p></article>}
        </section>
        {!hasContact && <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Support contact details are not available yet. Please check back soon.</p>}
    </main>;
}
