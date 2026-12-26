'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../../components/ToastProvider';
import {
    approveVendorVerificationReplacementAction,
    cleanupVendorVerificationReplacementAction,
    getAdminVendorVerificationReplacementStatusAction,
    getVendorVerificationReplacementQueueAction,
    requestAnotherVendorVerificationUploadAction,
    requestApprovedVendorDocumentReplacementAction,
} from '../actions';

type ReplacementQueue = Awaited<ReturnType<typeof getVendorVerificationReplacementQueueAction>>;
type ReplacementStatus = Awaited<ReturnType<typeof getAdminVendorVerificationReplacementStatusAction>>;

export default function VendorVerificationReplacementManager() {
    const [requests, setRequests] = useState<ReplacementQueue>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [busyId, setBusyId] = useState('');
    const { notify, confirm, prompt } = useToast();

    const refresh = useCallback(async () => {
        try {
            setRequests(await getVendorVerificationReplacementQueueAction());
            setLoadError('');
        } catch (error) {
            console.error('Could not load vendor verification replacement requests:', error);
            setLoadError(error instanceof Error ? error.message : 'Could not load document replacement requests.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        getVendorVerificationReplacementQueueAction().then(result => {
            if (active) {
                setRequests(result);
                setLoadError('');
            }
        }).catch(error => {
            console.error('Could not load vendor verification replacement requests:', error);
            if (active) setLoadError(error instanceof Error ? error.message : 'Could not load document replacement requests.');
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, []);

    async function approve(requestId: string, businessName: string) {
        const accepted = await confirm({
            title: 'Approve replacement document?',
            message: `This replaces ${businessName}'s current verification document. Their vendor account stays active.`,
            confirmText: 'Approve replacement',
        });
        if (!accepted) return;
        setBusyId(requestId);
        try {
            const result = await approveVendorVerificationReplacementAction(requestId);
            if (!result.success) {
                notify('error', result.error || 'Could not approve the replacement document.', 'Review failed');
                return;
            }
            notify('success', 'The replacement document is now active.', 'Document approved');
            if (result.warning) notify('warning', result.warning, 'File cleanup needs attention');
            await refresh();
        } catch (error) {
            console.error('Could not approve vendor verification replacement:', error);
            notify('error', error instanceof Error ? error.message : 'Could not approve the replacement document.', 'Review failed');
        } finally {
            setBusyId('');
        }
    }

    async function requestAnotherUpload(requestId: string, businessName: string) {
        const reason = await prompt({
            title: 'Request another upload',
            message: `Explain what ${businessName} needs to correct. Their current document and vendor access will remain active.`,
            defaultValue: 'Please upload a clear, correct CAC or NIN document.',
            placeholder: 'Reason for another upload',
            required: true,
        });
        if (reason === null) return;
        setBusyId(requestId);
        try {
            const result = await requestAnotherVendorVerificationUploadAction(requestId, reason);
            if (!result.success) {
                notify('error', result.error || 'Could not return the document for correction.', 'Review failed');
                return;
            }
            notify('success', 'The vendor can upload a corrected document. Their current document remains active.', 'New upload requested');
            if (result.warning) notify('warning', result.warning, 'File cleanup needs attention');
            await refresh();
        } catch (error) {
            console.error('Could not request another vendor document upload:', error);
            notify('error', error instanceof Error ? error.message : 'Could not return the document for correction.', 'Review failed');
        } finally {
            setBusyId('');
        }
    }

    async function cleanup(requestId: string) {
        const accepted = await confirm({
            title: 'Retry private-file cleanup?',
            message: 'This removes an old or rejected private verification upload that is no longer active.',
            confirmText: 'Retry cleanup',
        });
        if (!accepted) return;
        setBusyId(requestId);
        try {
            const result = await cleanupVendorVerificationReplacementAction(requestId);
            if (!result.success) {
                notify('error', result.error || 'Could not clean up the private file.', 'Cleanup failed');
                return;
            }
            notify('success', 'The inactive private file was removed.', 'Cleanup complete');
            await refresh();
        } catch (error) {
            console.error('Could not retry vendor verification file cleanup:', error);
            notify('error', error instanceof Error ? error.message : 'Could not clean up the private file.', 'Cleanup failed');
        } finally {
            setBusyId('');
        }
    }

    return <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h2 className="text-xl font-black">Verification document replacements</h2>
                <p className="mt-1 text-sm text-slate-500">Review replacement uploads without suspending the vendor account.</p>
            </div>
            <button type="button" onClick={() => { setLoading(true); void refresh(); }} disabled={loading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50">Refresh</button>
        </div>
        {loading && <p role="status" className="mt-4 text-sm text-slate-500">Loading document requests…</p>}
        {!loading && loadError && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">Could not load replacement requests: {loadError}</p>}
        {!loading && !loadError && !requests.length && <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No replacement documents are awaiting review or cleanup.</p>}
        {!loading && !loadError && requests.map(request => <article key={request.requestId} className="mt-4 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="font-bold text-slate-900">{request.businessName || 'Vendor'} <span className="font-normal text-slate-500">· {request.email}</span></h3>
                    <p className="mt-1 text-xs text-slate-500">{request.vendorId} · Current document: {request.currentDocumentType || 'Unknown'}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${request.status === 'submitted' ? 'bg-violet-100 text-violet-800' : 'bg-amber-100 text-amber-900'}`}>
                    {request.status === 'submitted' ? 'Awaiting review' : 'Private-file cleanup'}
                </span>
            </div>
            {request.status === 'submitted' ? <>
                <p className="mt-3 text-sm text-slate-700">Requested: {request.reason || 'Correct verification document'} · Submitted as: {request.documentType || 'Unknown'}</p>
                <p className="mt-1 text-xs text-slate-500">Submitted {request.submittedAt ? new Date(request.submittedAt).toLocaleString() : '—'}</p>
                {request.documentUrl && <a href={request.documentUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800">View replacement document</a>}
                <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busyId === request.requestId || !request.documentUrl} onClick={() => void approve(request.requestId, request.businessName)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busyId === request.requestId ? 'Working…' : 'Approve replacement'}</button>
                    <button type="button" disabled={busyId === request.requestId} onClick={() => void requestAnotherUpload(request.requestId, request.businessName)} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-900 disabled:opacity-50">Request another upload</button>
                </div>
            </> : <>
                <p className="mt-3 text-sm text-slate-700">An inactive private file could not be removed automatically. The active verification document is unchanged.</p>
                <button type="button" disabled={busyId === request.requestId} onClick={() => void cleanup(request.requestId)} className="mt-3 rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-900 disabled:opacity-50">{busyId === request.requestId ? 'Cleaning…' : 'Retry private-file cleanup'}</button>
            </>}
        </article>)}
    </section>;
}

export function VendorVerificationReplacementRequestControl({
    vendorId,
    businessName,
}: {
    vendorId: string;
    businessName: string;
}) {
    const [status, setStatus] = useState<ReplacementStatus>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const { notify, confirm } = useToast();

    const refresh = useCallback(async () => {
        try {
            setStatus(await getAdminVendorVerificationReplacementStatusAction(vendorId));
        } catch (error) {
            console.error('Could not load vendor verification replacement status:', error);
            notify('error', error instanceof Error ? error.message : 'Could not load the document status.', 'Status unavailable');
        } finally {
            setLoading(false);
        }
    }, [notify, vendorId]);

    useEffect(() => {
        let active = true;
        getAdminVendorVerificationReplacementStatusAction(vendorId).then(result => {
            if (active) setStatus(result);
        }).catch(error => {
            console.error('Could not load vendor verification replacement status:', error);
            if (active) notify('error', error instanceof Error ? error.message : 'Could not load the document status.', 'Status unavailable');
        }).finally(() => {
            if (active) setLoading(false);
        });
        const interval = window.setInterval(() => { void refresh(); }, 30000);
        return () => {
            active = false;
            window.clearInterval(interval);
        };
    }, [notify, refresh, vendorId]);

    async function requestReplacement() {
        const accepted = await confirm({
            title: 'Request a corrected document?',
            message: `${businessName} will be asked to upload the correct CAC or NIN document. Vendor access and the current document remain active while you review the replacement.`,
            confirmText: 'Request document',
        });
        if (!accepted) return;
        setBusy(true);
        try {
            const result = await requestApprovedVendorDocumentReplacementAction(vendorId);
            if (!result.success) {
                notify('error', result.error || 'Could not request a document replacement.', 'Request failed');
                return;
            }
            notify('success', 'The vendor can now upload the corrected verification document.', 'Replacement requested');
            await refresh();
        } catch (error) {
            console.error('Could not request vendor verification replacement:', error);
            notify('error', error instanceof Error ? error.message : 'Could not request a document replacement.', 'Request failed');
        } finally {
            setBusy(false);
        }
    }

    const inProgress = status?.status === 'required' || status?.status === 'submitted';
    const cleanupPending = Boolean(status?.cleanupPending);

    return <div className="mt-3 rounded-lg border border-violet-100 bg-white p-3">
        <p className="text-sm font-bold text-slate-900">Verification document correction</p>
        {loading ? <p className="mt-1 text-xs text-slate-500">Checking application…</p> : !status
            ? <p className="mt-1 text-xs text-slate-500">No approved application record is available for document replacement.</p>
            : inProgress
                ? <p className="mt-1 text-xs font-semibold text-amber-800">A corrected document is {status.status === 'submitted' ? 'awaiting review' : 'required'}. Vendor access remains active.</p>
                : cleanupPending
                    ? <p className="mt-1 text-xs font-semibold text-amber-800">An inactive private file must be cleaned up from the replacement queue first.</p>
                    : <button type="button" disabled={busy} onClick={() => void requestReplacement()} className="mt-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 disabled:opacity-50">{busy ? 'Requesting…' : 'Request corrected document'}</button>}
        {status?.adminNote && status.status === 'required' && <p className="mt-2 text-xs text-slate-600">Latest note: {status.adminNote}</p>}
    </div>;
}
