'use client';

import { FormEvent, useState, useTransition } from 'react';
import type { BrandSettings } from '../../../(public)/components/types/store';
import { useBranding } from '../../../(public)/components/BrandingProvider';
import { useToast } from '../../../components/ToastProvider';
import { saveBrandSettingsAction } from '../actions';
import { optimizeImageInput } from '../../../../lib/image-optimizer';
import { DEFAULT_UPLOAD_LIMITS, formatUploadLimit, type UploadLimits } from '../../../../lib/upload-limits';

export default function BrandManager({ initialBrand, uploadLimits = DEFAULT_UPLOAD_LIMITS }: { initialBrand: BrandSettings; uploadLimits?: UploadLimits }) {
    const [companyName, setCompanyName] = useState(initialBrand.companyName);
    const [logo, setLogo] = useState(initialBrand.logo);
    const [logoRotation, setLogoRotation] = useState(initialBrand.logoRotation ?? 0);
    const [logoGap, setLogoGap] = useState(initialBrand.logoGap ?? 10);
    const [removeLogo, setRemoveLogo] = useState(false);
    const [isPending, startTransition] = useTransition();
    const { setBrand } = useBranding();
    const { notify } = useToast();

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        formData.set('remove_logo', String(removeLogo));
        startTransition(async () => {
            try {
                const result = await saveBrandSettingsAction(formData);
                if (!result.success || !result.brand) throw new Error(result.error || 'Branding could not be saved.');
                setCompanyName(result.brand.companyName);
                setLogo(result.brand.logo);
                setLogoRotation(result.brand.logoRotation ?? 0);
                setLogoGap(result.brand.logoGap ?? 10);
                setRemoveLogo(false);
                setBrand(result.brand);
                form.reset();
                notify('success', 'Your company name and logo are now updated across the site.', 'Branding saved');
            } catch (error) {
                notify('error', error instanceof Error ? error.message : 'Could not save company branding.', 'Save failed');
            }
        });
    }

    return (
        <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Store identity</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">Company name and logo</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">Adjust the logo angle and the space between your logo and company name. The preview updates as you change the controls.</p>

            <form onSubmit={handleSubmit} encType="multipart/form-data" className="mt-5 space-y-4">
                <label className="block text-sm font-semibold text-slate-700">
                    Company name
                    <input
                        required
                        name="company_name"
                        value={companyName}
                        onChange={event => setCompanyName(event.target.value)}
                        maxLength={60}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-violet-500"
                    />
                </label>

                <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-slate-700">
                        Logo angle <span className="font-normal text-slate-500">{logoRotation}°</span>
                        <input type="range" name="logo_rotation" min="-180" max="180" step="5" value={logoRotation} onChange={event => setLogoRotation(Number(event.target.value))} className="mt-3 block w-full accent-violet-700" />
                        <span className="mt-1 flex justify-between text-xs font-normal text-slate-500"><span>-180°</span><span>0°</span><span>180°</span></span>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                        Logo and name spacing <span className="font-normal text-slate-500">{logoGap}px</span>
                        <input type="range" name="logo_gap" min="0" max="32" step="1" value={logoGap} onChange={event => setLogoGap(Number(event.target.value))} className="mt-3 block w-full accent-violet-700" />
                        <span className="mt-1 flex justify-between text-xs font-normal text-slate-500"><span>Touching</span><span>32px apart</span></span>
                    </label>
                    <div className="sm:col-span-2">
                        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Live preview</p>
                        <div className="flex min-h-20 items-center rounded-xl border border-slate-200 bg-white px-4">
                            {!removeLogo && logo && <img src={logo} alt="" className="h-12 w-12 shrink-0 rounded-lg object-contain" style={{ transform: `rotate(${logoRotation}deg)`, marginRight: `${logoGap}px` }} />}
                            <span className="truncate text-xl font-black text-slate-950">{companyName || 'Company name'}<span className="text-violet-600">.</span></span>
                        </div>
                    </div>
                </div>

                <label className="block text-sm font-semibold text-slate-700">
                    Logo image <span className="font-normal text-slate-500">(optional)</span>
                    <input
                        name="logo_file"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={async event => { const input = event.currentTarget; input.disabled = true; try { await optimizeImageInput(input); } catch (error) { input.value = ''; notify('error', error instanceof Error ? error.message : 'Could not prepare the logo.', 'Image preparation failed'); } finally { input.disabled = false; } }}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-violet-100 file:px-3 file:py-2 file:font-bold file:text-violet-800"
                    />
                    <span className="mt-1 block text-xs font-normal text-slate-500">JPG, PNG or WEBP · allowed after compression: {formatUploadLimit(uploadLimits.minimum_kb)}–{formatUploadLimit(uploadLimits.maximum_kb)}.</span>
                </label>

                {logo && <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    {!removeLogo && <img src={logo} alt={`${companyName} logo preview`} className="h-16 w-16 rounded-lg bg-white object-contain p-1" />}
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                        <input type="checkbox" checked={removeLogo} onChange={event => setRemoveLogo(event.target.checked)} />
                        Remove current logo and use the company name as text
                    </label>
                </div>}

                <button type="submit" disabled={isPending} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">
                    {isPending ? 'Saving…' : 'Save branding'}
                </button>
            </form>
        </section>
    );
}
