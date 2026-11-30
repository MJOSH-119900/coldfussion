'use client';

import { useState } from 'react';
import { createManualAccountRecoveryLinkAction } from '../../../password-reset/actions';

export default function AccountRecoveryManager() {
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [recoveryLink, setRecoveryLink] = useState('');
    const [whatsappUrl, setWhatsappUrl] = useState('');
    const [identityVerified, setIdentityVerified] = useState(false);

    async function generate() {
        setBusy(true);
        setMessage('');
        setRecoveryLink('');
        setWhatsappUrl('');
        if (!identityVerified) {
            setMessage('Verify the account holder’s identity through your established process before creating a recovery link.');
            setBusy(false);
            return;
        }
        try {
            const result = await createManualAccountRecoveryLinkAction(email, identityVerified);
            if (!result.success) {
                setMessage(result.error || 'Could not create a recovery link.');
                return;
            }
            setRecoveryLink(result.recoveryLink);
            setWhatsappUrl(result.whatsappUrl || '');
            setMessage('One-time recovery link created. Share it only through a private channel after verifying the account holder. It expires in 30 minutes.');
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Could not create a recovery link.');
        } finally {
            setBusy(false);
        }
    }

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(recoveryLink);
            setMessage('Recovery link copied. Share it only through the verified private channel.');
        } catch {
            setMessage('Copy failed. Select and copy the recovery link manually.');
        }
    }

    return <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="text-lg font-black text-amber-950">Manual password recovery</h2>
      <p className="mt-1 text-sm leading-6 text-amber-900">Use this when email is unavailable. Verify the person’s identity using your established process before creating a link. Vendor links can be sent to the WhatsApp number saved on their vendor account. Admin account recovery requires a super admin.</p>
      <label className="mt-4 flex items-start gap-3 text-sm font-semibold text-amber-950"><input type="checkbox" checked={identityVerified} onChange={event => setIdentityVerified(event.target.checked)} className="mt-1"/>I have verified that this person controls the account using our established identity check.</label>
      <div className="mt-3 flex flex-wrap gap-2"><input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="Account email address" className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-4 py-3"/><button type="button" disabled={busy || !email.trim() || !identityVerified} onClick={() => void generate()} className="rounded-xl bg-amber-800 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Creating…' : 'Create recovery link'}</button></div>
      {message && <p role="status" className="mt-3 text-sm font-semibold text-amber-950">{message}</p>}
      {recoveryLink && <div className="mt-4 rounded-xl border border-amber-300 bg-white p-4"><p className="break-all text-sm font-semibold text-slate-900">{recoveryLink}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void copyLink()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold">Copy link</button>{whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white">Open vendor WhatsApp</a>}</div></div>}
    </section>;
}
