'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import PasswordInput from '../../components/PasswordInput';
import { completeManualAccountRecoveryAction } from '../actions';

export default function ManualRecoveryForm() {
    const router = useRouter();
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [pending, setPending] = useState(false);

    useEffect(() => {
        const recoveryToken = new URLSearchParams(window.location.hash.slice(1)).get('recovery_token') || '';
        queueMicrotask(() => setToken(recoveryToken));
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setPending(true);
        setError('');
        setMessage('');
        try {
            const result = await completeManualAccountRecoveryAction(token, password, confirmation);
            if (!result.success) {
                setError(result.error || 'Could not reset the password.');
                return;
            }
            setMessage('Your password has been changed. Sign in with your new password.');
            window.setTimeout(() => router.replace(result.role === 'vendor' ? '/vendor/login' : '/admin/login'), 1500);
        } catch (submitError) {
            setError(submitError instanceof Error ? submitError.message : 'Could not reset the password.');
        } finally {
            setPending(false);
        }
    }

    return <main className="grid min-h-screen place-items-center bg-slate-950 px-4 py-10"><section className="w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl sm:p-9"><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Secure account recovery</p><h1 className="mt-3 text-3xl font-black text-slate-950">Choose a new password</h1><p className="mt-2 text-sm leading-6 text-slate-600">This administrator-authorized link is single-use and expires after 30 minutes.</p>{!token ? <p role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">This recovery link is incomplete or expired. Contact the administrator to issue a new one.</p> : <form onSubmit={submit} className="mt-6 space-y-5"><div><label htmlFor="manual-recovery-password" className="text-sm font-bold text-slate-700">New password</label><PasswordInput id="manual-recovery-password" required minLength={12} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="12+ characters with upper/lowercase, number, symbol" wrapperClassName="mt-2" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-slate-950"/></div><div><label htmlFor="manual-recovery-confirm" className="text-sm font-bold text-slate-700">Confirm password</label><PasswordInput id="manual-recovery-confirm" required minLength={12} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} placeholder="Enter the same password again" wrapperClassName="mt-2" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-slate-950"/></div>{error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">{error}</p>}{message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}<button type="submit" disabled={pending || Boolean(message)} className="w-full rounded-xl bg-violet-700 px-5 py-3.5 font-bold text-white disabled:opacity-50">{pending ? 'Updating password…' : 'Set new password'}</button></form>}</section></main>;
}
