'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getVendorApplicationSettingsAction, registerVendorAction, requestVendorWhatsAppSetupLinkAction } from '../../(admin)/admin/actions';
import { useToast } from '../../components/ToastProvider';
import { useBranding } from '../../(public)/components/BrandingProvider';
import { optimizeImageInput } from '../../../lib/image-optimizer';
import { getProductSubcategories, PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';
import { DEFAULT_VENDOR_ONBOARDING_SETTINGS, type VendorOnboardingSettings } from '../../../lib/vendor-onboarding';
import { BackToStorefrontLink } from '../../(public)/components/StorefrontLinks';
import { getUploadLimitsAction } from '../../upload-settings/actions';
import { DEFAULT_UPLOAD_LIMITS, formatUploadLimit, type UploadLimits } from '../../../lib/upload-limits';
import { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/min';
import { normalizeVendorWhatsAppNumber } from '../../../lib/vendor-phone-number';
import { FaArrowUpRightFromSquare, FaCheck } from 'react-icons/fa6';

const businessFields = [
    { name: 'username', label: 'Username', type: 'text', placeholder: 'Choose a seller name', autoComplete: 'username' },
    { name: 'business_name', label: 'Business name', type: 'text', placeholder: 'Your store or business name', autoComplete: 'organization' },
    { name: 'owner_name', label: 'Owner full name', type: 'text', placeholder: 'Name of the primary contact', autoComplete: 'name' },
    { name: 'email_username', label: 'Gmail username', type: 'text', placeholder: 'yourname', autoComplete: 'off' },
    { name: 'confirm_email_username', label: 'Re-enter Gmail username', type: 'text', placeholder: 'Enter the same name again', autoComplete: 'off' },
    { name: 'whatsapp_number', label: 'WhatsApp number', type: 'tel', placeholder: 'Enter your local number', autoComplete: 'tel-national' },
    { name: 'business_address', label: 'Business address', type: 'text', placeholder: 'City and business location', autoComplete: 'street-address' },
] as const;

const fieldClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100';
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const phoneCountries = getCountries()
    .map(code => ({ code, name: countryNames.of(code) || code, callingCode: getCountryCallingCode(code) }))
    .sort((left, right) => left.name.localeCompare(right.name));

function cleanGmailUsername(value: string) {
    return value.replace(/\s+/g, '').replace(/@gmail\.com$/i, '').replace(/@.*$/, '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 30);
}

export default function VendorRegister() {
    const { notify } = useToast();
    const { brand } = useBranding();
    const [pending, setPending] = useState(false);
    const [step, setStep] = useState(1);
    const [done, setDone] = useState(false);
    const [error, setError] = useState('');
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [whatsappUrl, setWhatsappUrl] = useState('');
    const [requestId, setRequestId] = useState('');
    const [invitationSent, setInvitationSent] = useState(false);
    const [setupLink, setSetupLink] = useState('');
    const [applicationEmail, setApplicationEmail] = useState('');
    const [emailUsername, setEmailUsername] = useState('');
    const [confirmEmailUsername, setConfirmEmailUsername] = useState('');
    const [phoneCountry, setPhoneCountry] = useState<CountryCode>('NG');
    const [phoneInput, setPhoneInput] = useState('');
    const [submittedPayment, setSubmittedPayment] = useState<{ required: boolean; amount: number }>({ required: false, amount: 0 });
    const [requestingSetupLink, setRequestingSetupLink] = useState(false);
    const [setupRequestMessage, setSetupRequestMessage] = useState('');
    const [setupRequestWhatsappUrl, setSetupRequestWhatsappUrl] = useState('');
    const [uploadLimits, setUploadLimits] = useState<UploadLimits>(DEFAULT_UPLOAD_LIMITS);
    const [logoStatus, setLogoStatus] = useState('');
    const [onboardingSettings, setOnboardingSettings] = useState<VendorOnboardingSettings>(DEFAULT_VENDOR_ONBOARDING_SETTINGS);
    const [settingsLoaded, setSettingsLoaded] = useState(false);
    const [settingsError, setSettingsError] = useState(false);
    const [mainCategory, setMainCategory] = useState('');
    const [subcategory, setSubcategory] = useState('');
    const subcategories = getProductSubcategories(mainCategory);

    useEffect(() => {
        let active = true;
        void getVendorApplicationSettingsAction().then(settings => {
            if (active) {
                setOnboardingSettings(settings);
            }
        }).catch(error => {
            console.error('Could not load vendor application instructions:', error);
            setSettingsError(true);
        }).finally(() => {
            if (active) setSettingsLoaded(true);
        });
        return () => { active = false; };
    }, []);

    useEffect(() => { void getUploadLimitsAction().then(setUploadLimits).catch(() => undefined); }, []);

    function fieldErrorText(name: string) {
        return fieldErrors[name]
            ? <span id={`${name}-error`} role="alert" className="mt-1 block text-xs font-semibold leading-5 text-red-700">{fieldErrors[name]}</span>
            : null;
    }

    function continueToPayment() {
        setError('');
        setFieldErrors({});
        const form = document.getElementById('vendor-registration-form') as HTMLFormElement | null;
        const section = document.getElementById('seller-business-section');
        const invalid = section?.querySelector(':invalid') as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
        if (invalid) {
            invalid.focus();
            invalid.reportValidity();
            return;
        }
        const values = form ? new FormData(form) : new FormData();
        const emailUsername = String(values.get('email_username') || '').trim().toLowerCase();
        const confirmEmailUsername = String(values.get('confirm_email_username') || '').trim().toLowerCase();
        if (emailUsername !== confirmEmailUsername) {
            setFieldErrors({ confirm_email_username: 'These names do not match. Re-enter the same name before @gmail.com.' });
            const confirmation = form?.elements.namedItem('confirm_email_username');
            if (confirmation instanceof HTMLElement) confirmation.focus();
            return;
        }
        setStep(2);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const invalidPaymentField = document.getElementById('seller-payment-section')?.querySelector(':invalid') as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
        if (invalidPaymentField) {
            invalidPaymentField.focus();
            invalidPaymentField.reportValidity();
            return;
        }
        const whatsappNumber = normalizeVendorWhatsAppNumber(phoneInput, phoneCountry);
        if (!whatsappNumber) {
            setFieldErrors({ whatsapp_number: 'Enter a valid WhatsApp number for the selected country.' });
            setStep(1);
            requestAnimationFrame(() => {
                const phoneField = form.elements.namedItem('whatsapp_number');
                if (phoneField instanceof HTMLElement) phoneField.focus();
            });
            return;
        }
        setPending(true);
        setError('');
        setFieldErrors({});
        try {
            const formData = new FormData(form);
            formData.set('whatsapp_number', whatsappNumber);
            const result = await registerVendorAction(formData);
            if (!result.success) {
                const message = result.error || 'Registration failed.';
                if (result.field) {
                    setFieldErrors({ [result.field]: message });
                    setStep(result.field === 'payment_receipt' ? 2 : 1);
                    requestAnimationFrame(() => {
                        const field = form.elements.namedItem(result.field!);
                        if (field instanceof HTMLElement) field.focus();
                    });
                } else if (result.applicationSaved) {
                    setError('Your application has been saved, but account setup could not be completed. Please contact the store support team; do not submit another application.');
                } else {
                    setError(`We could not submit your application: ${message}`);
                }
                return;
            }
            setDone(true);
            setRequestId(result.requestId || '');
            setWhatsappUrl(result.whatsappUrl || '');
            setInvitationSent(Boolean(result.invitationSent));
            setSetupLink(result.setupLink || '');
            const submittedEmailUsername = cleanGmailUsername(String(new FormData(form).get('email_username') || '')).toLowerCase();
            setApplicationEmail(`${submittedEmailUsername}@gmail.com`);
            setSubmittedPayment({ required: onboardingSettings.payment_enabled, amount: onboardingSettings.payment_amount });
            setStep(3);
            notify('success', 'Your seller application has been received.', 'Application submitted');
        }
        catch (err) {
            console.error('Could not complete vendor registration:', err);
            setError('We could not complete your application right now. Please try again or contact the store support team.');
        }
        finally {
            setPending(false);
        }
    }

    return <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-slate-50 via-white to-violet-50 px-4 py-8 sm:px-6 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-violet-200/50 blur-3xl"/>
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-fuchsia-100/70 blur-3xl"/>
      <div className="relative mx-auto max-w-5xl">
        <header className="mb-8 flex items-center justify-between gap-4">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            {brand.logo && <Image src={brand.logo} alt="" width={40} height={40} className="h-10 w-10 rounded-xl bg-white p-1 object-contain shadow-sm ring-1 ring-slate-200"/>}
            <span className="truncate text-sm font-extrabold uppercase tracking-[.14em] text-slate-800">{brand.companyName} marketplace</span>
          </Link>
          <Link href="/vendor/login" className="shrink-0 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm transition hover:border-violet-200 hover:text-violet-700">Seller sign in</Link>
        </header>

        <section className="overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-xl shadow-slate-900/5">
          <div className="bg-gradient-to-r from-violet-50 via-white to-fuchsia-50 px-6 py-8 sm:px-10 sm:py-10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-violet-800">Seller application</span>
              <span className="text-xs font-semibold text-slate-500">Apply for a verified seller account</span>
            </div>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Grow your business with {brand.companyName}.</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">Submit your business details and verification documents. We aim to review applications within 24 hours on workdays. Your vendor account is enabled after admin approval.</p>
            <p className="mt-3 max-w-3xl rounded-xl border border-violet-100 bg-white/80 px-4 py-3 text-sm font-semibold leading-6 text-violet-900">Centrafuse supports creativity: showcase ready-to-buy products or share your original ideas as made-to-order designs.</p>
            <div aria-label="Vendor application steps" className="mt-6 flex flex-wrap gap-2 text-xs font-semibold">
              {[
                { number: '01', label: 'Register', active: !done && step === 1 },
                { number: '02', label: 'Payment', active: !done && step === 2 },
                { number: '03', label: 'Set up & wait for approval', active: done },
                { number: '04', label: 'Sign in after approval', active: false },
              ].map(item => <span key={item.number} aria-current={item.active ? 'step' : undefined} className={`rounded-full border px-3 py-2 ${item.active ? 'border-violet-300 bg-violet-100 text-violet-900' : 'border-slate-200 bg-white/80 text-slate-600'}`}>{item.number}&nbsp; {item.label}</span>)}
            </div>
          </div>

          <div className="px-6 py-7 sm:px-10 sm:py-9">
            {done ? <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 sm:p-8">
              <span aria-hidden="true" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><FaCheck className="h-5 w-5"/></span>
              <h2 className="mt-4 text-2xl font-black text-emerald-950">Application received</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-900">Your application {requestId ? `(${requestId}) ` : ''}has been received. The administrator will review your business documents and payment, if required. {setupLink ? 'Use the private setup link below to create your password. Sign in after your application is approved.' : invitationSent ? 'Use the secure password setup link sent to the Gmail address you provided. Sign in after your application is approved.' : 'Account setup instructions will be provided after your application is reviewed. Sign in once it has been approved.'}</p>
              {submittedPayment.required
                ? <p className="mt-3 max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>Receipt submitted · payment pending verification.</strong> Your {brand.companyName} access period starts only after the administrator verifies the receipt and approves your application. After you sign in, your dashboard will show the subscription start and expiry dates. Renew early to keep your listings visible without a gap.</p>
                : <p className="mt-3 max-w-2xl rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">No application payment is required. Your access period starts after the administrator approves your application; the dashboard will show its start and expiry dates.</p>}
              {setupLink && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4"><p className="font-bold text-amber-950">Set up your password</p><p className="mt-1 text-sm text-amber-900">This private setup link expires in 24 hours and can only be used once.</p><a href={setupLink} className="mt-3 inline-flex rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-bold text-white">Continue to password setup</a></div>}
              {whatsappUrl
                ? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-200">Share application on WhatsApp <FaArrowUpRightFromSquare aria-hidden="true" className="h-3.5 w-3.5 text-emerald-100"/></a>
                : null}
              <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="font-bold text-slate-900">Need help setting up your account?</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">Request help with a secure one-time password setup link.</p>
                <button type="button" disabled={requestingSetupLink || !requestId} onClick={async () => {
                  setRequestingSetupLink(true);
                  setSetupRequestMessage('');
                  try {
                    const result = await requestVendorWhatsAppSetupLinkAction(requestId, applicationEmail);
                    if (!result.success) throw new Error('We could not record your request. Please try again.');
                    setSetupRequestWhatsappUrl(result.whatsappUrl || '');
                    setSetupRequestMessage(result.whatsappUrl ? 'Your request is ready. Send the message to request account setup help.' : 'Your request has been recorded. Please contact the store support team for help.');
                  } catch {
                    setSetupRequestMessage('We could not record your request. Please try again or contact the store support team.');
                  } finally {
                    setRequestingSetupLink(false);
                  }
                }} className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 disabled:opacity-50">{requestingSetupLink ? 'Recording request…' : 'Request password setup help'}</button>
                {setupRequestMessage && <p role="status" className="mt-3 text-sm text-slate-700">{setupRequestMessage}</p>}
                {setupRequestWhatsappUrl && <a href={setupRequestWhatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Send request on WhatsApp <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3 text-emerald-100"/></a>}
              </div>
              <div><BackToStorefrontLink className="mt-6"/></div>
            </div> : <form id="vendor-registration-form" encType="multipart/form-data" noValidate onChange={event => {
              const target = event.target;
              if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)) return;
              if (target.name && fieldErrors[target.name]) setFieldErrors(current => {
                const next = { ...current };
                delete next[target.name];
                return next;
              });
              if (error) setError('');
            }} onSubmit={submit} className="space-y-9">
              <p className="-mb-6 text-xs text-slate-500"><span aria-hidden="true" className="font-black text-red-600">*</span> Required fields</p>
              {settingsError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">We could not load the registration and payment details. Reload this page before continuing.</p>}
              {settingsError && <button type="button" onClick={() => window.location.reload()} className="w-full rounded-xl border border-slate-300 bg-white py-3 font-bold text-slate-700 hover:bg-slate-50">Reload registration</button>}
              {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
              <div id="seller-business-section" className={step === 1 ? 'space-y-9' : 'hidden'}>
              <section aria-labelledby="seller-business-heading">
                <div className="mb-5">
                  <h2 id="seller-business-heading" className="text-lg font-black text-slate-900">Business details</h2>
                  <p className="mt-1 text-sm text-slate-500">Use accurate contact details so the admin can review your application.</p>
                </div>
                <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                  {businessFields.map(field => <label key={field.name} className="block text-sm font-bold text-slate-700">
                    {field.label}
                    {field.name === 'email_username' || field.name === 'confirm_email_username'
                      ? <><div className={`mt-2 flex overflow-hidden rounded-xl border bg-slate-50 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-100 ${fieldErrors[field.name] ? 'border-red-400' : 'border-slate-200'}`}><input required name={field.name} type="text" minLength={6} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9.]{4,28}[A-Za-z0-9]" title="Use 6 to 30 Gmail username characters: letters, numbers, and periods. Do not use consecutive periods." placeholder={field.placeholder} autoComplete={field.autoComplete} value={field.name === 'email_username' ? emailUsername : confirmEmailUsername} onChange={event => { const clean = cleanGmailUsername(event.currentTarget.value); if (field.name === 'email_username') setEmailUsername(clean); else setConfirmEmailUsername(clean); }} aria-invalid={Boolean(fieldErrors[field.name])} aria-describedby={fieldErrors[field.name] ? `${field.name}-error` : undefined} className="min-w-0 flex-1 bg-transparent px-4 py-3 text-slate-900 outline-none placeholder:text-slate-400"/><span className="flex items-center border-l border-slate-200 bg-violet-50 px-3 text-sm font-bold text-violet-800">@gmail.com</span></div>{field.name === 'email_username' && <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">Enter only the name before @gmail.com. Spaces and email domains are removed as you type.</span>}{fieldErrorText(field.name)}</>
                      : field.name === 'whatsapp_number'
                        ? <>
                            <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                              <select aria-label="WhatsApp country" value={phoneCountry} onChange={event => {
                                const selectedCountry = phoneCountries.find(country => country.code === event.target.value);
                                if (selectedCountry) setPhoneCountry(selectedCountry.code);
                              }} className={`${fieldClass} mt-0 min-w-0`}>
                                {phoneCountries.map(country => <option key={country.code} value={country.code}>{country.name} (+{country.callingCode})</option>)}
                              </select>
                              <div className={`flex min-w-0 overflow-hidden rounded-xl border bg-slate-50 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-100 ${fieldErrors.whatsapp_number ? 'border-red-400' : 'border-slate-200'}`}>
                                <span aria-hidden="true" className="flex items-center border-r border-slate-200 bg-violet-50 px-3 text-sm font-bold text-violet-800">+{getCountryCallingCode(phoneCountry)}</span>
                                <input required name="whatsapp_number" type="tel" inputMode="tel" autoComplete={field.autoComplete} value={phoneInput} onChange={event => setPhoneInput(event.target.value)} placeholder={field.placeholder} maxLength={25} aria-invalid={Boolean(fieldErrors.whatsapp_number)} aria-describedby={fieldErrors.whatsapp_number ? 'whatsapp_number-error' : undefined} className="min-w-0 flex-1 bg-transparent px-3 py-3 text-slate-900 outline-none placeholder:text-slate-400"/>
                              </div>
                            </div>
                            <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">Choose your country and enter your local number. The country code is added automatically; numbers with or without a leading zero are accepted.</span>
                            {fieldErrorText(field.name)}
                          </>
                        : <><input required name={field.name} type={field.type} placeholder={field.placeholder} autoComplete={field.autoComplete} aria-invalid={Boolean(fieldErrors[field.name])} aria-describedby={fieldErrors[field.name] ? `${field.name}-error` : undefined} className={`${fieldClass} ${fieldErrors[field.name] ? 'border-red-400' : ''}`}/>{fieldErrorText(field.name)}</>}
                  </label>)}
                </div>
                <label className="mt-5 block text-sm font-bold text-slate-700">
                  Business description
                  <textarea required name="business_description" rows={4} placeholder="What do you sell, and what should customers know about your business?" aria-invalid={Boolean(fieldErrors.business_description)} aria-describedby={fieldErrors.business_description ? 'business_description-error' : undefined} className={`${fieldClass} resize-y ${fieldErrors.business_description ? 'border-red-400' : ''}`}/>
                  <span className="mt-1.5 block text-xs font-normal text-slate-500">A clear description helps us understand your products and business.</span>
                  {fieldErrorText('business_description')}
                </label>
                <fieldset className="mt-5 rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5">
                  <legend className="px-1 text-sm font-black text-slate-900">Choose your listing type <span className="text-red-600">*</span></legend>
                  <p className="text-xs leading-5 text-slate-600">Your dashboard will show the matching product form. You can request an upgrade later to unlock both types.</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm"><input required type="radio" name="listing_mode" value="standard" defaultChecked className="mt-1 accent-violet-700"/><span><b>Ready-to-buy products</b><span className="mt-1 block text-xs leading-5 text-slate-600">Set a price and available stock for items buyers can order.</span></span></label>
                    <label className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm"><input required type="radio" name="listing_mode" value="custom" className="mt-1 accent-violet-700"/><span><b>Custom ideas and made-to-order</b><span className="mt-1 block text-xs leading-5 text-slate-600">Showcase designs buyers can discuss with you before any payment.</span></span></label>
                  </div>
                </fieldset>
                {fieldErrorText('listing_mode')}
                <div className="mt-5 rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5">
                  <h3 className="text-sm font-black text-slate-900">Your first product category</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-600">The base plan includes one category, one brand in that category, and five product slots. You can request additional access later.</p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold text-slate-700">
                      Main category
                      <select required name="product_main_category" value={mainCategory} onChange={event => { setMainCategory(event.target.value); setSubcategory(''); }} aria-invalid={Boolean(fieldErrors.product_main_category)} aria-describedby={fieldErrors.product_main_category ? 'product_main_category-error' : undefined} className={`${fieldClass} ${fieldErrors.product_main_category ? 'border-red-400' : ''}`}>
                        <option value="" disabled>Select a main category</option>
                        {PRODUCT_MAIN_CATEGORIES.map(value => <option key={value} value={value}>{value}</option>)}
                      </select>
                      {fieldErrorText('product_main_category')}
                    </label>
                    <label className="block text-sm font-bold text-slate-700">
                      Subcategory
                      <select required name="product_subcategory" value={subcategory} onChange={event => setSubcategory(event.target.value)} disabled={!mainCategory} aria-invalid={Boolean(fieldErrors.product_subcategory)} aria-describedby={fieldErrors.product_subcategory ? 'product_subcategory-error' : undefined} className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60 ${fieldErrors.product_subcategory ? 'border-red-400' : ''}`}>
                        <option value="" disabled>Select a subcategory</option>
                        {subcategories.map(value => <option key={value} value={value}>{value}</option>)}
                      </select>
                      {fieldErrorText('product_subcategory')}
                    </label>
                    {subcategory === 'Other' && <label className="block text-sm font-bold text-slate-700 sm:col-span-2">
                      Specify the product or subcategory
                      <input required maxLength={100} name="product_subcategory_custom" placeholder="For example, handmade baskets" className={fieldClass}/>
                      {fieldErrorText('product_subcategory_custom')}
                    </label>}
                    <label className="block text-sm font-bold text-slate-700 sm:col-span-2">
                      First brand
                      <input required maxLength={80} name="requested_brand" placeholder="Brand name (or Unbranded)" aria-invalid={Boolean(fieldErrors.requested_brand)} aria-describedby={fieldErrors.requested_brand ? 'requested_brand-error' : undefined} className={`${fieldClass} ${fieldErrors.requested_brand ? 'border-red-400' : ''}`}/>
                      {fieldErrorText('requested_brand')}
                    </label>
                  </div>
                </div>
              </section>

              <section aria-labelledby="seller-verification-heading" className={`border-t border-slate-100 pt-8 ${step === 1 ? '' : 'hidden'}`}>
                <h2 id="seller-verification-heading" className="text-lg font-black text-slate-900">Business verification</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">Provide the name on your bank account and a public social media profile where we can review your business activity. These details help our team review your application.</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-bold text-slate-700">Name on bank account
                    <input required name="bank_account_name" maxLength={120} autoComplete="name" placeholder="Enter the account holder name" aria-invalid={Boolean(fieldErrors.bank_account_name)} aria-describedby={fieldErrors.bank_account_name ? 'bank_account_name-error' : undefined} className={`${fieldClass} ${fieldErrors.bank_account_name ? 'border-red-400' : ''}`}/>
                    {fieldErrorText('bank_account_name')}
                  </label>
                  <label className="block text-sm font-bold text-slate-700">Active social media profile
                    <input required name="social_media_url" type="url" maxLength={500} placeholder="https://instagram.com/yourbusiness" aria-invalid={Boolean(fieldErrors.social_media_url)} aria-describedby={fieldErrors.social_media_url ? 'social_media_url-error' : undefined} className={`${fieldClass} ${fieldErrors.social_media_url ? 'border-red-400' : ''}`}/>
                    {fieldErrorText('social_media_url')}
                  </label>
                  {onboardingSettings.legacy_identity_enabled && <>
                  <label className="block text-sm font-bold text-slate-700">Document type
                    <select required name="verification_doc_type" defaultValue="" aria-invalid={Boolean(fieldErrors.verification_doc_type)} aria-describedby={fieldErrors.verification_doc_type ? 'verification_doc_type-error' : undefined} className={`${fieldClass} ${fieldErrors.verification_doc_type ? 'border-red-400' : ''}`}>
                      <option value="" disabled>Select CAC or NIN</option>
                      <option value="CAC">CAC certificate</option>
                      <option value="NIN">NIN document</option>
                    </select>
                    {fieldErrorText('verification_doc_type')}
                  </label>
                  <label className="block text-sm font-bold text-slate-700">Verification file
                    <input required name="verification_document" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" aria-invalid={Boolean(fieldErrors.verification_document)} aria-describedby={fieldErrors.verification_document ? 'verification_document-error' : undefined} className={`${fieldClass} ${fieldErrors.verification_document ? 'border-red-400' : ''}`}/>
                    <span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPG, PNG, or WEBP; maximum 1 MB.</span>
                    {fieldErrorText('verification_document')}
                  </label>
                  </>}
                </div>
              </section>

              <section aria-labelledby="seller-logo-heading" className="border-t border-slate-100 pt-8">
                <h2 id="seller-logo-heading" className="text-lg font-black text-slate-900">Business logo <span className="text-sm font-medium text-slate-400">Optional</span></h2>
                <p className="mt-1 text-sm text-slate-500">A clear, high-quality image can help customers recognize your business.</p>
                <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 px-5 py-7 text-center transition hover:border-violet-300 hover:bg-violet-50/50">
                  <span className="text-sm font-bold text-slate-700">Choose a logo image</span>
                  <span className="mt-1 text-xs text-slate-500">PNG, JPG, or WEBP</span>
                  <input name="business_logo" type="file" accept="image/png,image/jpeg,image/webp" aria-invalid={Boolean(fieldErrors.business_logo)} aria-describedby={fieldErrors.business_logo ? 'business_logo-error' : undefined} onChange={async event => { const input = event.currentTarget; input.disabled = true; setLogoStatus('Compressing logo…'); try { const files = await optimizeImageInput(input); setLogoStatus(files[0] ? `${files[0].name} ready · ${(files[0].size / 1024).toFixed(0)} KB` : ''); } catch (error) { input.value = ''; const message = error instanceof Error ? error.message : 'Could not prepare the logo.'; setLogoStatus(''); setFieldErrors({ business_logo: message }); } finally { input.disabled = false; } }} className="mt-4 block max-w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-100 file:px-3 file:py-2 file:font-bold file:text-violet-800 hover:file:bg-violet-200"/>
                  <span className="mt-2 block text-xs text-slate-500">Allowed image size after compression: {formatUploadLimit(uploadLimits.minimum_kb)}–{formatUploadLimit(uploadLimits.maximum_kb)}. {logoStatus}</span>
                  {fieldErrorText('business_logo')}
                </label>
              </section>
              <section aria-labelledby="seller-marketplace-note-heading" className="rounded-2xl border border-violet-100 bg-violet-50/70 p-4 sm:p-5">
                <h2 id="seller-marketplace-note-heading" className="text-sm font-black text-slate-900">A quick marketplace note</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">{brand.companyName} helps buyers and sellers find and contact each other. Buyers and sellers arrange payment and delivery directly; {brand.companyName} does not process or refund those transactions. Please use care, and contact us if you need to report a concerning buyer or seller.</p>
                <a href="/faq" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-violet-800 underline underline-offset-2">Read marketplace safety guidance <FaArrowUpRightFromSquare aria-hidden="true" className="h-3 w-3"/></a>
                <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-violet-100 bg-white p-3 text-sm leading-5 text-slate-700">
                  <input required type="checkbox" name="marketplace_consent" value="accepted" aria-invalid={Boolean(fieldErrors.marketplace_consent)} aria-describedby={fieldErrors.marketplace_consent ? 'marketplace_consent-error' : undefined} className="mt-0.5 h-4 w-4 shrink-0 accent-violet-700" />
                  <span>I understand and agree to follow this marketplace safety note.</span>
                </label>
                {fieldErrorText('marketplace_consent')}
              </section>
              <button type="button" disabled={!settingsLoaded || settingsError} onClick={continueToPayment} className="w-full rounded-xl bg-violet-700 py-3.5 font-bold text-white shadow-lg shadow-violet-700/15 transition hover:bg-violet-800 focus:outline-none focus:ring-4 focus:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-50">{!settingsLoaded ? 'Loading application details…' : settingsError ? 'Reload to continue' : 'Continue to payment'}</button>
              </div>

              <section id="seller-payment-section" aria-labelledby="seller-payment-heading" className={step === 2 ? 'space-y-6' : 'hidden'}>
                <h2 id="seller-payment-heading" className="text-lg font-black text-slate-900">Application payment</h2>
                {onboardingSettings.payment_enabled
                  ? <>
                    <p className="text-sm font-semibold text-slate-700">Amount: ₦{onboardingSettings.payment_amount.toLocaleString()}</p>
                    <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">{onboardingSettings.payment_instructions}</p>
                    <label className="block text-sm font-bold text-slate-700">Payment receipt
                      <input required name="payment_receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" aria-invalid={Boolean(fieldErrors.payment_receipt)} aria-describedby={fieldErrors.payment_receipt ? 'payment_receipt-error' : undefined} className={`${fieldClass} ${fieldErrors.payment_receipt ? 'border-red-400' : ''}`}/>
                      <span className="mt-1 block text-xs font-normal text-slate-500">Upload a clear receipt showing the payment details. PDF, JPG, PNG, or WEBP; maximum 1 MB.</span>
                      {fieldErrorText('payment_receipt')}
                    </label>
                  </>
                  : <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">No application payment is required. Continue to submit your registration.</p>}
                <div className="border-t border-slate-100 pt-6">
                  <p className="mb-4 text-sm text-slate-500">After submission, set up your password and wait for the administrator to review your documents and payment, if applicable. Applications are normally reviewed within 24 hours on workdays.</p>
                  <div className="flex flex-col-reverse gap-3 sm:flex-row">
                    <button type="button" onClick={() => { setError(''); setStep(1); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="w-full rounded-xl border border-slate-300 bg-white py-3.5 font-bold text-slate-700 transition hover:bg-slate-50 sm:w-1/3">Back to registration</button>
                    <button disabled={pending || !settingsLoaded || settingsError} className="w-full rounded-xl bg-violet-700 py-3.5 font-bold text-white shadow-lg shadow-violet-700/15 transition hover:bg-violet-800 focus:outline-none focus:ring-4 focus:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-1">{pending ? 'Submitting application…' : 'Submit application & continue to setup'}</button>
                  </div>
                </div>
              </section>
              <div className={step === 2 ? '' : 'hidden'}>
                <p className="mt-4 text-center text-sm text-slate-500">Already approved? <Link href="/vendor/login" className="font-bold text-violet-700 hover:text-violet-900">Sign in to your account</Link></p>
              </div>
            </form>}
          </div>
        </section>
        <p className="mt-6 text-center text-xs text-slate-500">Your application will be reviewed before your seller account is activated.</p>
      </div>
    </main>;
}
