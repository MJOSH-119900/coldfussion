'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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

const businessFields = [
    { name: 'username', label: 'Username', type: 'text', placeholder: 'Choose a seller name', autoComplete: 'username' },
    { name: 'business_name', label: 'Business name', type: 'text', placeholder: 'Your store or business name', autoComplete: 'organization' },
    { name: 'owner_name', label: 'Owner full name', type: 'text', placeholder: 'Name of the primary contact', autoComplete: 'name' },
    { name: 'email_username', label: 'Gmail username', type: 'text', placeholder: 'yourname', autoComplete: 'off' },
    { name: 'confirm_email_username', label: 'Re-enter Gmail username', type: 'text', placeholder: 'Enter the same name again', autoComplete: 'off' },
    { name: 'whatsapp_number', label: 'WhatsApp number', type: 'tel', placeholder: 'Include your country code', autoComplete: 'tel' },
    { name: 'business_address', label: 'Business address', type: 'text', placeholder: 'City and business location', autoComplete: 'street-address' },
] as const;

const fieldClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100';

export default function VendorRegister() {
    const router = useRouter();
    const { notify } = useToast();
    const { brand } = useBranding();
    const [pending, setPending] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState('');
    const [whatsappUrl, setWhatsappUrl] = useState('');
    const [requestId, setRequestId] = useState('');
    const [whatsappSettingsUnavailable, setWhatsappSettingsUnavailable] = useState(false);
    const [invitationSent, setInvitationSent] = useState(false);
    const [setupLink, setSetupLink] = useState('');
    const [setupCountdown, setSetupCountdown] = useState(10);
    const [applicationEmail, setApplicationEmail] = useState('');
    const [requestingSetupLink, setRequestingSetupLink] = useState(false);
    const [setupRequestMessage, setSetupRequestMessage] = useState('');
    const [setupRequestWhatsappUrl, setSetupRequestWhatsappUrl] = useState('');
    const [uploadLimits, setUploadLimits] = useState<UploadLimits>(DEFAULT_UPLOAD_LIMITS);
    const [logoStatus, setLogoStatus] = useState('');
    const [onboardingSettings, setOnboardingSettings] = useState<VendorOnboardingSettings>(DEFAULT_VENDOR_ONBOARDING_SETTINGS);
    const [settingsLoaded, setSettingsLoaded] = useState(false);
    const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(true);
    const [mainCategory, setMainCategory] = useState('');
    const [subcategory, setSubcategory] = useState('');
    const subcategories = getProductSubcategories(mainCategory);

    useEffect(() => {
        if (!setupLink) return;
        const timer = window.setInterval(() => setSetupCountdown(value => {
            if (value <= 1) {
                window.clearInterval(timer);
                const destination = new URL(setupLink, window.location.origin);
                if (destination.origin === window.location.origin) {
                    router.push(`${destination.pathname}${destination.search}${destination.hash}`);
                } else {
                    window.location.assign(destination.toString());
                }
                return 0;
            }
            return value - 1;
        }), 1000);
        return () => window.clearInterval(timer);
    }, [setupLink, router]);

    useEffect(() => {
        let active = true;
        void getVendorApplicationSettingsAction().then(settings => {
            if (active) {
                setOnboardingSettings(settings);
                setEmailNotificationsEnabled(settings.email_notifications_enabled !== false);
            }
        }).catch(error => {
            console.error('Could not load vendor application instructions:', error);
        }).finally(() => {
            if (active) setSettingsLoaded(true);
        });
        return () => { active = false; };
    }, []);

    useEffect(() => { void getUploadLimitsAction().then(setUploadLimits).catch(() => undefined); }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setPending(true);
        setError('');
        const form = event.currentTarget;
        try {
            const result = await registerVendorAction(new FormData(form));
            if (!result.success) {
                const message = result.error || 'Registration failed.';
                setError(message);
                notify('error', message, message.toLowerCase().includes('account already exists') ? 'Account already exists' : 'Vendor registration');
                return;
            }
            setDone(true);
            setRequestId(result.requestId || '');
            setWhatsappUrl(result.whatsappUrl || '');
            setWhatsappSettingsUnavailable(Boolean(result.whatsappSettingsUnavailable));
            setInvitationSent(Boolean(result.invitationSent));
            setSetupLink(result.setupLink || '');
            setSetupCountdown(10);
            setApplicationEmail(`${String(new FormData(form).get('email_username') || '').trim()}@gmail.com`);
            notify('success', 'Your seller application is waiting for admin approval.', 'Application submitted');
        }
        catch (err) {
            const message = err instanceof Error ? err.message : 'Could not submit your application.';
            setError(message);
            notify('error', message, 'Vendor registration');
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
            <div className="mt-6 flex flex-wrap gap-3 text-xs font-semibold text-slate-600">
              <span className="rounded-full border border-slate-200 bg-white/80 px-3 py-2">01&nbsp; Business details</span>
              <span className="rounded-full border border-slate-200 bg-white/80 px-3 py-2">02&nbsp; Account security</span>
              <span className="rounded-full border border-slate-200 bg-white/80 px-3 py-2">03&nbsp; Admin review</span>
            </div>
          </div>

          <div className="px-6 py-7 sm:px-10 sm:py-9">
            {done ? <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 sm:p-8">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-xl font-black text-emerald-700" aria-hidden="true">✓</span>
              <h2 className="mt-4 text-2xl font-black text-emerald-950">Application received</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-900">Your application {requestId ? `(${requestId}) ` : ''}is saved and pending administrator review. {setupLink ? 'Email is disabled. Use your private one-time setup link to create a password; dashboard access starts after approval.' : invitationSent ? 'We sent a secure account setup link to your email. You can set your password now; dashboard access starts after approval.' : 'The setup email could not be sent yet. Your application is saved for the admin, who can approve it and retry the invitation. You do not need to apply again.'}</p>
              {setupLink && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4"><p role="status" className="font-bold text-amber-950">Opening your one-time setup link in {setupCountdown} seconds…</p><p className="mt-1 text-sm text-amber-900">This secure link expires in 24 hours and can only be used once.</p><a href={setupLink} className="mt-2 block break-all text-sm font-semibold text-violet-800 underline">{setupLink}</a></div>}
              {whatsappUrl
                ? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-200">Share application on WhatsApp ↗</a>
                : <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{whatsappSettingsUnavailable ? 'Your application is saved, but admin WhatsApp settings could not be loaded. Contact the store administrator to share your application.' : 'Admin WhatsApp is not configured. Your application is saved and visible to the administrator.'}</p>}
              <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="font-bold text-slate-900">Can’t use the setup email link?</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600">Request a one-time WhatsApp setup link. The request is recorded for the admin to review; an admin must verify your application and generate the link. The email option remains available too.</p>
                <button type="button" disabled={requestingSetupLink || !requestId} onClick={async () => {
                  setRequestingSetupLink(true);
                  setSetupRequestMessage('');
                  try {
                    const result = await requestVendorWhatsAppSetupLinkAction(requestId, applicationEmail);
                    if (!result.success) throw new Error(result.error || 'Could not record the setup link request.');
                    setSetupRequestWhatsappUrl(result.whatsappUrl || '');
                    setSetupRequestMessage(result.whatsappUrl ? 'Request recorded. Send the prepared WhatsApp message so the admin can verify and respond.' : 'Your request is recorded for the admin. Admin WhatsApp is not configured, so please use the store’s support contact as well.');
                  } catch (error) {
                    setSetupRequestMessage(error instanceof Error ? error.message : 'Could not record the setup link request.');
                  } finally {
                    setRequestingSetupLink(false);
                  }
                }} className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 disabled:opacity-50">{requestingSetupLink ? 'Recording request…' : 'Request one-time setup link'}</button>
                {setupRequestMessage && <p role="status" className="mt-3 text-sm text-slate-700">{setupRequestMessage}</p>}
                {setupRequestWhatsappUrl && <a href={setupRequestWhatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Send request on WhatsApp ↗</a>}
              </div>
              <div><BackToStorefrontLink className="mt-6"/></div>
            </div> : <form encType="multipart/form-data" onSubmit={submit} className="space-y-9">
              <section aria-labelledby="seller-business-heading">
                <div className="mb-5">
                  <h2 id="seller-business-heading" className="text-lg font-black text-slate-900">Business details</h2>
                  <p className="mt-1 text-sm text-slate-500">Use accurate contact details so the admin can review your application.</p>
                </div>
                <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                  {businessFields.filter(field => field.name !== 'confirm_email_username' || !emailNotificationsEnabled).map(field => <label key={field.name} className="block text-sm font-bold text-slate-700">
                    {field.label}
                    {field.name === 'email_username' || field.name === 'confirm_email_username'
                      ? <><div className="mt-2 flex overflow-hidden rounded-xl border border-slate-200 bg-slate-50 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-100"><input required name={field.name} type="text" minLength={6} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9.]{4,28}[A-Za-z0-9]" title="Use 6 to 30 Gmail username characters: letters, numbers, and periods. Do not use consecutive periods." placeholder={field.placeholder} autoComplete={field.autoComplete} className="min-w-0 flex-1 bg-transparent px-4 py-3 text-slate-900 outline-none placeholder:text-slate-400"/><span className="flex items-center border-l border-slate-200 bg-violet-50 px-3 text-sm font-bold text-violet-800">@gmail.com</span></div>{field.name === 'email_username' && !emailNotificationsEnabled && <span className="mt-1 block text-xs font-normal leading-5 text-amber-800">Email messages are paused. Enter a Gmail inbox you can access. Re-entering the username catches typos but cannot confirm inbox ownership.</span>}</>
                      : <input required name={field.name} type={field.type} placeholder={field.placeholder} autoComplete={field.autoComplete} className={fieldClass}/>}
                  </label>)}
                </div>
                <label className="mt-5 block text-sm font-bold text-slate-700">
                  Business description
                  <textarea required name="business_description" rows={4} placeholder="What do you sell, and what should customers know about your business?" className={`${fieldClass} resize-y`}/>
                  <span className="mt-1.5 block text-xs font-normal text-slate-500">A clear description helps us understand your products and business.</span>
                </label>
                <div className="mt-5 rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5">
                  <h3 className="text-sm font-black text-slate-900">Your first product category</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-600">The base plan includes one category, one brand in that category, and five product slots. You can request additional access later.</p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold text-slate-700">
                      Main category
                      <select required name="product_main_category" value={mainCategory} onChange={event => { setMainCategory(event.target.value); setSubcategory(''); }} className={fieldClass}>
                        <option value="" disabled>Select a main category</option>
                        {PRODUCT_MAIN_CATEGORIES.map(value => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </label>
                    <label className="block text-sm font-bold text-slate-700">
                      Subcategory
                      <select required name="product_subcategory" value={subcategory} onChange={event => setSubcategory(event.target.value)} disabled={!mainCategory} className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`}>
                        <option value="" disabled>Select a subcategory</option>
                        {subcategories.map(value => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </label>
                    {subcategory === 'Other' && <label className="block text-sm font-bold text-slate-700 sm:col-span-2">
                      Specify the product or subcategory
                      <input required maxLength={100} name="product_subcategory_custom" placeholder="For example, handmade baskets" className={fieldClass}/>
                    </label>}
                    <label className="block text-sm font-bold text-slate-700 sm:col-span-2">
                      First brand
                      <input required maxLength={80} name="requested_brand" placeholder="Brand name (or Unbranded)" className={fieldClass}/>
                    </label>
                  </div>
                </div>
              </section>

              <section aria-labelledby="seller-verification-heading" className="border-t border-slate-100 pt-8">
                <h2 id="seller-verification-heading" className="text-lg font-black text-slate-900">Business verification</h2>
                <p className="mt-1 text-sm text-slate-500">Upload one CAC certificate or NIN document. Files are private and only available to admins reviewing your application.</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-bold text-slate-700">Document type
                    <select required name="verification_doc_type" defaultValue="" className={fieldClass}>
                      <option value="" disabled>Select CAC or NIN</option>
                      <option value="CAC">CAC certificate</option>
                      <option value="NIN">NIN document</option>
                    </select>
                  </label>
                  <label className="block text-sm font-bold text-slate-700">Verification file
                    <input required name="verification_document" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className={fieldClass}/>
                    <span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPG, PNG, or WEBP; maximum 1 MB.</span>
                  </label>
                </div>
              </section>

              {settingsLoaded && onboardingSettings.payment_enabled && <section aria-labelledby="seller-payment-heading" className="border-t border-slate-100 pt-8">
                <h2 id="seller-payment-heading" className="text-lg font-black text-slate-900">Application payment</h2>
                <p className="mt-1 text-sm font-semibold text-slate-700">Amount: ₦{onboardingSettings.payment_amount.toLocaleString()}</p>
                <p className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">{onboardingSettings.payment_instructions}</p>
                <label className="mt-4 block text-sm font-bold text-slate-700">Payment receipt
                  <input required name="payment_receipt" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className={fieldClass}/>
                  <span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPG, PNG, or WEBP; maximum 1 MB. Admin approval follows payment verification.</span>
                </label>
              </section>}

              <section aria-labelledby="seller-security-heading" className="border-t border-slate-100 pt-8">
                <h2 id="seller-security-heading" className="text-lg font-black text-slate-900">What happens next</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{emailNotificationsEnabled ? 'We email you a secure account setup link after submission. Set your password, then wait for the admin to verify your documents and any payment and activate your account.' : 'Email messages are paused. Use a Gmail inbox you can access; your email is used as your sign-in address. We can check for typing errors, but cannot verify inbox ownership while email delivery is off. Contact the admin through the listed support or WhatsApp channel if you need help with account access.'}</p>
              </section>

              <section aria-labelledby="seller-logo-heading" className="border-t border-slate-100 pt-8">
                <h2 id="seller-logo-heading" className="text-lg font-black text-slate-900">Business logo <span className="text-sm font-medium text-slate-400">Optional</span></h2>
                <p className="mt-1 text-sm text-slate-500">A clear, high-quality image can help customers recognize your business.</p>
                <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 px-5 py-7 text-center transition hover:border-violet-300 hover:bg-violet-50/50">
                  <span className="text-sm font-bold text-slate-700">Choose a logo image</span>
                  <span className="mt-1 text-xs text-slate-500">PNG, JPG, or WEBP</span>
                  <input name="business_logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={async event => { const input = event.currentTarget; input.disabled = true; setLogoStatus('Compressing logo…'); try { const files = await optimizeImageInput(input); setLogoStatus(files[0] ? `${files[0].name} ready · ${(files[0].size / 1024).toFixed(0)} KB` : ''); } catch (error) { input.value = ''; const message = error instanceof Error ? error.message : 'Could not prepare the logo.'; setLogoStatus(''); setError(message); notify('error', message, 'Image preparation failed'); } finally { input.disabled = false; } }} className="mt-4 block max-w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-100 file:px-3 file:py-2 file:font-bold file:text-violet-800 hover:file:bg-violet-200"/>
                  <span className="mt-2 block text-xs text-slate-500">Allowed image size after compression: {formatUploadLimit(uploadLimits.minimum_kb)}–{formatUploadLimit(uploadLimits.maximum_kb)}. {logoStatus}</span>
                </label>
              </section>

              {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
              <div className="border-t border-slate-100 pt-6">
                <p className="mb-4 text-sm text-slate-500">Applications submitted on workdays are reviewed within 24 hours.</p>
                <button disabled={pending || !settingsLoaded} className="w-full rounded-xl bg-violet-700 py-3.5 font-bold text-white shadow-lg shadow-violet-700/15 transition hover:bg-violet-800 focus:outline-none focus:ring-4 focus:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-50">{pending ? 'Submitting application…' : !settingsLoaded ? 'Loading application settings…' : 'Submit seller application'}</button>
                <p className="mt-4 text-center text-sm text-slate-500">Already approved? <Link href="/vendor/login" className="font-bold text-violet-700 hover:text-violet-900">Sign in to your account</Link></p>
              </div>
            </form>}
          </div>
        </section>
        <p className="mt-6 text-center text-xs text-slate-500">Your application will be reviewed before your seller account is activated.</p>
      </div>
    </main>;
}
