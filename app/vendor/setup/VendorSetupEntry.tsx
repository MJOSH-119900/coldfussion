'use client';

import { useEffect, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import Link from 'next/link';
import { PasswordResetCompleteForm, VendorSetupLinkRecovery } from '../../components/PasswordSecurity';
import { getVendorWhatsAppSetupInfoAction } from '../../(admin)/admin/actions';
import VendorOneTimeSetupForm from './VendorOneTimeSetupForm';

export default function VendorSetupEntry({ email }: { email: string }) {
    const [token, setToken] = useState('');
    const [setupEmail, setSetupEmail] = useState(email);
    const [tokenInfo, setTokenInfo] = useState<{ email: string; ownerName: string } | null>(null);
    const [tokenChecked, setTokenChecked] = useState(false);

    useEffect(() => {
        const setupToken = new URLSearchParams(window.location.hash.slice(1)).get('setup_token') || '';
        if (!setupToken) {
            if (email) {
                queueMicrotask(() => {
                    setSetupEmail(email);
                    setTokenChecked(true);
                });
                return;
            }
            const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
            const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
            if (!supabaseUrl || !supabaseKey) {
                queueMicrotask(() => setTokenChecked(true));
                return;
            }
            const supabase = createBrowserClient(supabaseUrl, supabaseKey, {
                auth: { detectSessionInUrl: false },
            });
            void supabase.auth.getUser().then(({ data, error }) => {
                if (!error && data.user?.email) setSetupEmail(data.user.email);
            }).catch(error => console.error('Could not load the verified vendor email:', error)).finally(() => setTokenChecked(true));
            return;
        }
        queueMicrotask(() => setToken(setupToken));
        void getVendorWhatsAppSetupInfoAction(setupToken).then(result => {
            if (result.success) setTokenInfo({ email: result.email, ownerName: result.ownerName });
        }).catch(error => console.error('Could not validate vendor setup link:', error)).finally(() => setTokenChecked(true));
    }, [email]);

    if (!tokenChecked) return <main className="grid min-h-screen place-items-center bg-slate-950 px-4 text-white"><p role="status" className="font-semibold">Checking your secure setup link…</p></main>;
    if (token) {
        if (tokenInfo) return <VendorOneTimeSetupForm token={token} email={tokenInfo.email} ownerName={tokenInfo.ownerName}/>;
        return <main className="grid min-h-screen place-items-center bg-slate-950 px-4"><div className="max-w-lg rounded-2xl bg-white p-7 text-center"><h1 className="text-2xl font-black">This setup link is no longer valid</h1><p className="mt-3 text-sm leading-6 text-slate-600">The link may have expired, been used, or been replaced by a newer link. You can <Link href="/vendor/setup?authError=invalid-link" className="font-semibold text-emerald-700 underline">request a fresh setup email</Link>, or contact the administrator to confirm your application and generate a new one-time link.</p></div></main>;
    }
    return setupEmail ? <PasswordResetCompleteForm role="vendor" email={setupEmail}/> : <VendorSetupLinkRecovery/>;
}
