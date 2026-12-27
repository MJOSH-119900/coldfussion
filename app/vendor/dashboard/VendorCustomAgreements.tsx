'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { getVendorCustomAgreementsAction, submitCustomOrderAgreementAction } from '../../(admin)/admin/actions';
import { useToast } from '../../components/ToastProvider';

type Agreement = Awaited<ReturnType<typeof getVendorCustomAgreementsAction>>[number];

export default function VendorCustomAgreements() {
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { notify } = useToast();
  const refresh = async () => { try { setAgreements(await getVendorCustomAgreementsAction()); } catch { setError('Could not load your submitted agreement copies.'); } };
  useEffect(() => { queueMicrotask(() => { void refresh(); }); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setError('');
    try {
      const result = await submitCustomOrderAgreementAction(new FormData(form));
      if (!result.success) { setError(result.error || 'Could not upload the agreement.'); return; }
      form.reset(); await refresh(); notify('success', 'The agreement copy is saved for the admin.', 'Agreement submitted');
    } catch { setError('Could not upload the agreement. Please try again.'); }
    finally { setBusy(false); }
  }
  return <section className="max-w-4xl rounded-2xl border border-violet-200 bg-white p-5 shadow-sm sm:p-7">
    <p className="text-xs font-black uppercase tracking-[.16em] text-violet-700">Custom order records</p>
    <h2 className="mt-1 text-xl font-black text-slate-950">Upload an agreed order copy</h2>
    <p className="mt-2 text-sm leading-6 text-slate-600">For every custom order you accept, first confirm that buyer and maker agree to the design, price, timing, delivery and resolution terms. Upload a copy of the completed agreement or the written chat confirmation for the admin record. This is record keeping; Centrafuse does not approve the terms or guarantee either party’s performance.</p>
    <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-bold text-slate-700">Buyer name <span className="text-red-600">*</span><input required name="buyer_name" maxLength={120} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
      <label className="text-sm font-bold text-slate-700">Buyer contact (optional)<input name="buyer_contact" maxLength={120} placeholder="WhatsApp number or email" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
      <label className="text-sm font-bold text-slate-700 sm:col-span-2">Order reference or item (optional)<input name="order_reference" maxLength={120} placeholder="For example, blue aso-oke two-piece set" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5"/></label>
      <label className="text-sm font-bold text-slate-700 sm:col-span-2">Agreement copy <span className="text-red-600">*</span><input required name="agreement_file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-xl border border-slate-200 p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-violet-700 file:px-3 file:py-2 file:font-bold file:text-white"/><span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPG, PNG or WEBP, up to 1 MB. Stored privately; only you and authorized admins can open it.</span></label>
      <label className="flex items-start gap-2 text-xs leading-5 text-slate-600 sm:col-span-2"><input required type="checkbox" name="both_agreed" value="accepted" className="mt-1 accent-violet-700"/><span>I confirm the buyer and I agreed to the terms in this file or message copy, and I am uploading it for admin record keeping.</span></label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50 sm:col-span-2">{busy ? 'Uploading…' : 'Upload agreement copy'}</button>
    </form>
    <div className="mt-7 border-t border-slate-100 pt-5"><h3 className="font-black text-slate-900">Your submitted copies</h3><div className="mt-3 space-y-2">{agreements.map(item => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"><div><p className="text-sm font-bold">{item.order_reference || `Custom order for ${item.buyer_name}`}</p><p className="mt-1 text-xs text-slate-500">{item.buyer_name} · {new Date(item.created_at).toLocaleString()}</p></div><a href={item.document_url} target="_blank" rel="noreferrer" className="rounded-lg border border-violet-200 px-3 py-2 text-xs font-bold text-violet-800">Open copy</a></article>)}{!agreements.length && <p className="text-sm text-slate-500">No agreement copies submitted yet.</p>}</div></div>
  </section>;
}
