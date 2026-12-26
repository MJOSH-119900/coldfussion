'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
    getVendorVerificationReplacementAction,
    submitVendorVerificationReplacementAction,
} from './actions';

type ReplacementRequest = Awaited<ReturnType<typeof getVendorVerificationReplacementAction>>;

export default function VendorVerificationReplacementPanel() {
    const [request, setRequest] = useState<ReplacementRequest>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const formRef = useRef<HTMLFormElement | null>(null);

    const refresh = useCallback(async () => {
        try {
            setRequest(await getVendorVerificationReplacementAction());
            setError('');
        } catch (loadError) {
            console.error('Could not load vendor verification replacement status:', loadError);
            setError(loadError instanceof Error ? loadError.message : 'Could not load document review status.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        getVendorVerificationReplacementAction().then(result => {
            if (active) {
                setRequest(result);
                setError('');
            }
        }).catch(loadError => {
            console.error('Could not load vendor verification replacement status:', loadError);
            if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load document review status.');
        }).finally(() => {
            if (active) setLoading(false);
        });
        const interval = window.setInterval(() => { void refresh(); }, 30000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [refresh]);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!formRef.current) return;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const result = await submitVendorVerificationReplacementAction(new FormData(formRef.current));
            if (!result.success) {
                setError(result.error || 'Could not submit the replacement document.');
                return;
            }
            formRef.current.reset();
            setMessage('Your replacement document was submitted and is awaiting admin review. Your vendor account remains active.');
            await refresh();
        } catch (submitError) {
            console.error('Could not submit vendor verification replacement:', submitError);
            setError(submitError instanceof Error ? submitError.message : 'Could not submit the replacement document.');
        } finally {
            setBusy(false);
        }
    }

    if (loading) return null;
    if (error && !request) {
        return <p role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>;
    }
    if (!request || !['required', 'submitted', 'approved'].includes(request.status)) return null;
    const completed = request.status === 'approved';

    return <section aria-labelledby="verification-replacement-heading" className={`mb-5 rounded-2xl border p-5 ${completed ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
        <p className={`text-xs font-bold uppercase tracking-[.16em] ${completed ? 'text-emerald-800' : 'text-amber-800'}`}>Verification document</p>
        <h2 id="verification-replacement-heading" className="mt-1 text-lg font-black text-slate-950">
            {completed ? 'Corrected document approved' : request.status === 'submitted' ? 'Replacement awaiting review' : 'A corrected document is required'}
        </h2>
        <p className={`mt-2 max-w-3xl text-sm leading-6 ${completed ? 'text-emerald-950' : 'text-amber-950'}`}>
            {completed
                ? 'Your corrected verification document was approved and is now on file.'
                : request.status === 'submitted'
                ? 'Your replacement has been received. Your current verification document remains active until an administrator approves the new one. Your vendor account remains active during review.'
                : `${request.reason || 'Please upload the correct verification document.'} Your vendor account remains active while the replacement is reviewed.`}
        </p>
        {request.adminNote && request.status === 'required' && <p className="mt-2 rounded-lg border border-amber-200 bg-white/70 p-3 text-sm text-slate-700"><strong>Admin note:</strong> {request.adminNote}</p>}
        {request.status === 'required' && <form ref={formRef} onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
            <label className="text-sm font-bold text-slate-800">Document type
                <select name="documentType" defaultValue="" required className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
                    <option value="" disabled>Select CAC or NIN</option>
                    <option value="CAC">CAC</option>
                    <option value="NIN">NIN</option>
                </select>
            </label>
            <label className="text-sm font-bold text-slate-800">Correct verification document
                <input name="document" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"/>
                <span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPG, PNG or WEBP; maximum 1 MB.</span>
            </label>
            <button type="submit" disabled={busy} className="rounded-lg bg-amber-800 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-50">{busy ? 'Uploading…' : 'Submit replacement'}</button>
        </form>}
        {message && <p role="status" className="mt-3 text-sm font-semibold text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{error}</p>}
    </section>;
}
