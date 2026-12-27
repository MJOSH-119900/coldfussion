'use server';
import path from 'path';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { revalidatePath } from 'next/cache';
import { getSession, requireAdmin, requireSuperAdmin, requireVendor } from '../../../lib/auth';
import { nextId, readJson, updateJson, updateProductsAtomically, writeJson } from '../../../lib/json-store';
import { Order, Product, VendorAdminOverview, VendorProductAccess, VendorProductRequest, VendorProductRequestStatus } from '../../(public)/components/types/store';
import { deleteMusicTrack, getMusicTracks, getMusicSettings, saveMusicTrack, setMusicEnabled } from '../../../lib/music';
import { getBannerSettings, removeBanner, saveBanner, saveBannerInterval, saveFeaturedProductOrder } from '../../../lib/banners';
import type { BannerIntervalUnit, BannerSettings } from '../../(public)/components/types/store';
import { getBrandSettings, saveBrandSettings } from '../../../lib/branding';
import { saveStorefrontTheme } from '../../../lib/storefront-theme';
import { getOwnerAbout, saveOwnerAbout } from '../../../lib/about';
import { clearProductFeedbackReports, getAdminCustomerContent, getAdminCustomerContentCount, markCustomerInquiryRead, moderateProductFeedback, removeProductFeedback, setProductFeedbackAutoPublish } from '../../../lib/customer-content';
import { deleteUpgradeAnnouncement, getUpgradeAnnouncement, saveUpgradeAnnouncement } from '../../../lib/announcements';
import { createSupabaseAdminClient } from '../../../server/supabase-admin';
import { createSupabaseServerClient, getAuthCallbackUrl } from '../../../server/supabase';
import { createVendorVerificationSignedUrl, deleteProductImage, deleteStoreAsset, deleteStoreAssetIfUnused, deleteVendorVerificationFile, getStoreAssetPathFromUrl, uploadCompressedProductImage, uploadStoreAsset, uploadVendorVerificationFile } from '../../../server/storage';
import { prisma } from '../../../server/db';
import { isValidProductCategoryPair, normalizeSelectedProductSubcategory, PRODUCT_MAIN_CATEGORIES } from '../../../lib/product-categories';
import { isValidProductImage, productImageContentType } from '../../../lib/product-image-validation';
import { parseProductImageOrder, type ProductImageReference } from '../../../lib/product-image-order';
import { authorizeVendorProductSubmission, matchesApprovedProductRequest } from '../../../lib/vendor-product-permissions';
import { categorySlotLimitsFromRequests, productSlotCapacityError } from '../../../lib/vendor-product-capacity';
import { DEFAULT_VENDOR_ONBOARDING_SETTINGS, isVendorAccessActive, normalizeVendorOnboardingSettings, type VendorOnboardingSettings } from '../../../lib/vendor-onboarding';
import { validateVendorDocumentFile } from '../../../lib/vendor-document-validation';
import { checkPasswordAgainstBreaches } from '../../../lib/password-security';
import { getPasswordPolicyError } from '../../../lib/password-policy';
import { normalizeVendorPricing, vendorPriceFor, type VendorAddonKey, type VendorPlanKey } from '../../../lib/vendor-pricing';
import { getUploadLimits } from '../../../lib/upload-limits-server';
import { isNotificationActive, type NotificationAudience, type StoreNotification } from '../../../lib/notification-types';
import type { SupportSettings } from '../../../lib/support-types';
import { normalizeLatestProducts } from '../../../lib/latest-products';
import { normalizeWhatsAppNumber } from '../../../lib/whatsapp-number';
import {
    approveVendorVerificationReplacement,
    requestAnotherVendorVerificationUpload,
    requestVendorVerificationReplacement,
    type VendorVerificationReplacementState,
} from '../../../lib/vendor-document-replacement';
const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function readVendorPricing() {
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return normalizeVendorPricing(settings.vendor_pricing);
}

export async function getVendorPricingAdminAction() {
    await requireAdmin();
    const [pricing, vendors] = await Promise.all([
        readVendorPricing(),
        prisma.vendor.findMany({ select: { vendorId: true, businessName: true, email: true, status: true, maxProducts: true, maxProductImages: true, allowedCategories: true, allowedBrands: true, subscriptionStatus: true, subscriptionPlan: true, subscriptionExpiresAt: true }, orderBy: { businessName: 'asc' } }),
    ]);
    return { pricing, vendors: vendors.map(v => ({ vendor_id: v.vendorId, business_name: v.businessName, email: v.email, status: v.status, max_products: v.maxProducts, max_product_images: v.maxProductImages, allowed_categories: v.allowedCategories, allowed_brands: v.allowedBrands, subscription_status: v.subscriptionStatus, subscription_plan: v.subscriptionPlan, subscription_expires_at: v.subscriptionExpiresAt })) };
}

export async function saveVendorPricingAction(input: unknown) {
    await requireAdmin();
    const normalized = normalizeVendorPricing(input);
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const previous = normalizeVendorPricing(settings.vendor_pricing);
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({ ...current, vendor_pricing: normalized }), {});
    await prisma.$transaction(async tx => {
        const activeVendors = await tx.vendor.findMany({ where: { subscriptionStatus: 'active', subscriptionPlan: { in: ['daily', 'weekly', 'monthly', 'annually'] } } });
        for (const vendor of activeVendors) {
            const key = vendor.subscriptionPlan as VendorPlanKey;
            const nextPlan = normalized.plans[key];
            const previousPlan = previous.plans[key];
            const expiry = vendor.subscriptionExpiresAt || vendor.accessExpiresAt;
            if (!expiry) continue;
            const oldDays = Math.max(1, vendor.accessDays || previousPlan.duration_days);
            const startedAt = new Date(Date.parse(expiry) - oldDays * 86400000);
            const nextExpiry = new Date(startedAt.getTime() + nextPlan.duration_days * 86400000).toISOString();
            const publishedCount = await tx.product.count({ where: { vendorId: vendor.vendorId } });
            await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: {
                maxProducts: Math.max(publishedCount, nextPlan.max_products),
                maxProductImages: nextPlan.max_product_images,
                accessDays: nextPlan.duration_days, accessExpiresAt: nextExpiry,
                subscriptionExpiresAt: nextExpiry,
                subscriptionStatus: vendor.subscriptionStatus,
                updatedAt: new Date().toISOString(),
            } });
        }
    }, { isolationLevel: 'Serializable' });
    revalidatePath('/admin'); revalidatePath('/vendor/dashboard');
    return { success: true as const, pricing: normalized };
}

export async function saveVendorFeatureAvailabilityAction(vendorId: string, itemKey: string, enabled: boolean) {
    await requireAdmin();
    const keyAllowed = ['plan_daily', 'plan_weekly', 'plan_monthly', 'plan_annually', 'extra_category', 'extra_slots', 'extra_image_views', 'featured_boost'].includes(itemKey);
    if (!keyAllowed || !await prisma.vendor.findUnique({ where: { vendorId }, select: { vendorId: true } })) return { success: false as const, error: 'Choose a valid vendor and pricing item.' };
    await updateJson<Record<string, unknown>>('site_settings.json', current => {
        const pricing = normalizeVendorPricing(current.vendor_pricing);
        const override = pricing.vendor_overrides[vendorId] || { prices: {}, disabled: [] };
        const disabled = new Set(override.disabled || []);
        if (enabled) disabled.delete(itemKey); else disabled.add(itemKey);
        pricing.vendor_overrides[vendorId] = { ...override, disabled: [...disabled] };
        return { ...current, vendor_pricing: pricing };
    }, {});
    revalidatePath('/vendor/dashboard');
    return { success: true as const };
}

export async function saveVendorPriceOverrideAction(vendorId: string, priceKey: string, priceInput: number | null) {
    await requireAdmin();
    const keyAllowed = ['plan_daily', 'plan_weekly', 'plan_monthly', 'plan_annually', 'extra_category', 'extra_slots', 'extra_image_views', 'featured_boost'].includes(priceKey);
    const price = priceInput == null ? null : Number(priceInput);
    if (!vendorId.trim() || !keyAllowed || (price !== null && (!Number.isInteger(price) || price < 0 || price > 100000000)))
        return { success: false as const, error: 'Enter a valid vendor price override.' };
    if (!await prisma.vendor.findUnique({ where: { vendorId }, select: { vendorId: true } })) return { success: false as const, error: 'Vendor not found.' };
    await updateJson<Record<string, unknown>>('site_settings.json', current => {
        const pricing = normalizeVendorPricing(current.vendor_pricing);
        const vendor = pricing.vendor_overrides[vendorId] || { prices: {}, disabled: [] };
        const prices = { ...(vendor.prices || {}) };
        if (price === null) delete prices[priceKey]; else prices[priceKey] = price;
        pricing.vendor_overrides[vendorId] = { ...vendor, prices };
        return { ...current, vendor_pricing: pricing };
    }, {});
    revalidatePath('/vendor/dashboard');
    return { success: true as const };
}

export async function updateVendorEntitlementsAction(vendorId: string, input: { durationDays: number; maxProducts: number; maxProductImages: number; categories: string[]; brands: string[]; planKey?: string; subscriptionStatus?: 'active' | 'inactive' }) {
    const admin = await requireAdmin();
    const durationDays = Number(input.durationDays);
    const maxProducts = Number(input.maxProducts);
    const maxProductImages = Number(input.maxProductImages);
    const categories = [...new Set((input.categories || []).map(String).map(value => value.trim()).filter(Boolean))];
    const brands = [...new Set((input.brands || []).map(String).map(value => value.trim()).filter(Boolean))];
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650 || !Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 100000 || !Number.isInteger(maxProductImages) || maxProductImages < 1 || maxProductImages > 20)
        return { success: false as const, error: 'Use valid subscription duration, product-slot, and image limits.' };
    const now = new Date();
    const expiry = new Date(now.getTime() + durationDays * 86400000).toISOString();
    try {
        await prisma.vendor.update({ where: { vendorId }, data: { subscriptionStatus: input.subscriptionStatus === 'inactive' ? 'inactive' : 'active', subscriptionPlan: input.planKey || null, subscriptionStartedAt: now.toISOString(), subscriptionExpiresAt: expiry, accessDays: durationDays, accessExpiresAt: expiry, maxProducts, maxProductImages, allowedCategories: categories, allowedBrands: brands, updatedAt: now.toISOString() } });
    } catch { return { success: false as const, error: 'Could not update this vendor’s subscription and entitlements.' }; }
    revalidatePath('/admin'); revalidatePath('/vendor/dashboard'); revalidatePath(`/vendor/${vendorId}`); revalidatePath('/');
    return { success: true as const, expiresAt: expiry, updatedBy: admin.email };
}

async function areEmailNotificationsEnabled() {
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return settings.email_notifications_enabled !== false;
}

export async function getEmailNotificationsEnabledAction() {
    await requireAdmin();
    return areEmailNotificationsEnabled();
}

export async function saveEmailNotificationsEnabledAction(enabled: boolean) {
    await requireAdmin();
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({ ...current, email_notifications_enabled: Boolean(enabled) }), {});
    revalidatePath('/admin');
    revalidatePath('/vendor/register');
    return { success: true, enabled: Boolean(enabled) };
}

export async function getAdminNotificationsAction(): Promise<StoreNotification[]> {
    await requireAdmin();
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return Array.isArray(settings.store_notifications) ? settings.store_notifications as StoreNotification[] : [];
}

export async function createStoreNotificationAction(input: { title: string; message: string; audience: NotificationAudience; expires_at?: string | null }) {
    await requireAdmin();
    const title = String(input?.title || '').trim().slice(0, 100);
    const message = String(input?.message || '').trim().slice(0, 2000);
    const audience = input?.audience;
    const expiresAt = input?.expires_at ? Date.parse(input.expires_at) : null;
    if (!title || !message) return { success: false as const, error: 'Add a title and notification message.' };
    if (!['customers', 'vendors', 'all'].includes(audience)) return { success: false as const, error: 'Choose customers, vendors, or everyone.' };
    if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) {
        return { success: false as const, error: 'Choose an expiry time in the future.' };
    }
    const notification: StoreNotification = {
        id: randomUUID(),
        title,
        message,
        audience,
        created_at: new Date().toISOString(),
        ...(expiresAt !== null ? { expires_at: new Date(expiresAt).toISOString() } : {}),
    };
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({
        ...current,
        store_notifications: [notification, ...(Array.isArray(current.store_notifications) ? current.store_notifications as StoreNotification[] : [])].slice(0, 100),
    }), {});
    revalidatePath('/');
    revalidatePath('/vendor/dashboard');
    revalidatePath('/admin');
    return { success: true as const, notification };
}

export async function deleteStoreNotificationAction(id: string) {
    await requireAdmin();
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({
        ...current,
        store_notifications: (Array.isArray(current.store_notifications) ? current.store_notifications as StoreNotification[] : []).filter(item => item.id !== id),
    }), {});
    revalidatePath('/');
    revalidatePath('/vendor/dashboard');
    revalidatePath('/admin');
    return { success: true as const };
}

export async function getVendorNotificationsAction(): Promise<StoreNotification[]> {
    await requireVendor();
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return (Array.isArray(settings.store_notifications) ? settings.store_notifications as StoreNotification[] : [])
        .filter(item => (item.audience === 'vendors' || item.audience === 'all') && isNotificationActive(item));
}

export async function saveSupportSettingsAction(input: SupportSettings) {
    await requireAdmin();
    const support: SupportSettings = {
        email: String(input?.email || '').trim().slice(0, 254),
        phone: String(input?.phone || '').trim().slice(0, 40),
        whatsapp: String(input?.whatsapp || '').trim().replace(/[^\d+]/g, '').slice(0, 20),
        hours: String(input?.hours || '').trim().slice(0, 300),
        instructions: String(input?.instructions || '').trim().slice(0, 2000),
    };
    if (support.email && !validEmail(support.email)) return { success: false as const, error: 'Enter a valid support email address.' };
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({ ...current, support }), {});
    revalidatePath('/support');
    revalidatePath('/admin');
    return { success: true as const, support };
}

export async function getSupportSettingsAdminAction(): Promise<SupportSettings> {
    await requireAdmin();
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const support = settings.support && typeof settings.support === 'object' ? settings.support as Record<string, unknown> : {};
    return {
        email: String(support.email || ''), phone: String(support.phone || ''), whatsapp: String(support.whatsapp || ''),
        hours: String(support.hours || ''), instructions: String(support.instructions || ''),
    };
}

function vendorSetupUrl(token: string) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
    if (!siteUrl) throw new Error('NEXT_PUBLIC_SITE_URL is not configured.');
    const setupUrl = new URL('/vendor/setup', siteUrl);
    setupUrl.hash = new URLSearchParams({ setup_token: token }).toString();
    return setupUrl.toString();
}

async function issueVendorSetupLink(requestId: string) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const updated = await prisma.vendorRequest.updateMany({
        where: { requestId, status: { in: ['pending', 'approved'] } },
        data: { setupTokenHash: tokenHash, setupTokenExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), setupTokenUsedAt: null },
    });
    if (updated.count !== 1) throw new Error('Application is no longer eligible for setup.');
    return vendorSetupUrl(token);
}

class ProductActionError extends Error {}

type VendorRegistrationRecord = {
    [key: string]: unknown;
    request_id?: string;
    vendor_id?: string;
    email?: string;
    status?: string;
    username?: string;
    business_name?: string;
    owner_name?: string;
    whatsapp_number?: string;
    business_address?: string;
    business_category?: string;
    business_description?: string;
    logo?: string;
    product_main_category?: string;
    product_subcategory?: string;
    requested_brand?: string;
    payment_required?: boolean;
    verification_doc_path?: string;
    verification_replacement_path?: string;
    payment_receipt_path?: string;
    supabase_uid?: string;
    access_days?: number;
    access_expires_at?: string;
    subscription_started_at?: string;
    subscription_expires_at?: string;
    subscription_status?: string;
    subscription_plan?: string;
    payment_authorized_at?: string;
    max_products?: number;
    max_product_images?: number;
    allowed_categories?: string[];
    allowed_brands?: string[];
    category_brands?: Record<string, string[]>;
    created_at?: string;
    updated_at?: string;
};

type AnalyticsRecord = { type: string; product_id?: string; vendor_id?: string; visitor_id?: string; event_id?: string; timestamp?: string; order_id?: string };

async function findSupabaseUserIdByEmail(email: string) {
    const admin = createSupabaseAdminClient();
    const normalizedEmail = email.trim().toLowerCase();
    for (let page = 1; ; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const existing = data.users.find(user => user.email?.trim().toLowerCase() === normalizedEmail);
        if (existing) return existing.id;
        if (data.users.length < 1000) return undefined;
    }
}

export async function getSubAdminsAction() {
    await requireSuperAdmin();
    const supabase = createSupabaseAdminClient();
    const users: Array<{ id: string; email: string; created_at: string }> = [];
    for (let page = 1; ; page++) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw new Error('Could not load administrator accounts.');
        users.push(...data.users.filter(user => user.app_metadata?.role === 'admin').map(user => ({ id: user.id, email: user.email || '', created_at: user.created_at })));
        if (data.users.length < 1000) break;
    }
    return users.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function inviteSubAdminAction(emailInput: string) {
    await requireSuperAdmin();
    const email = emailInput.trim().toLowerCase();
    if (!validEmail(email)) return { success: false, error: 'Enter a valid email address.' };
    if (!await areEmailNotificationsEnabled()) return { success: false, error: 'Email notifications are disabled. Enable them before inviting a sub-admin.' };
    try {
        const supabase = createSupabaseAdminClient();
        const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo: getAuthCallbackUrl('/admin'), data: { invited_as: 'sub_admin' } });
        if (error || !data.user) return { success: false, error: 'Could not invite this sub-admin. Check whether the email already has an account.' };
        const { error: roleError } = await supabase.auth.admin.updateUserById(data.user.id, { app_metadata: { role: 'admin' } });
        if (roleError) {
            await supabase.auth.admin.deleteUser(data.user.id);
            return { success: false, error: 'The invite could not be assigned administrator access.' };
        }
        revalidatePath('/admin');
        return { success: true };
    } catch {
        return { success: false, error: 'Could not invite this sub-admin right now.' };
    }
}

export async function revokeSubAdminAction(userId: string) {
    await requireSuperAdmin();
    if (!userId) return { success: false, error: 'Invalid administrator account.' };
    const supabase = createSupabaseAdminClient();
    const { data, error: lookupError } = await supabase.auth.admin.getUserById(userId);
    if (lookupError || data.user?.app_metadata?.role !== 'admin') return { success: false, error: 'Sub-admin account was not found.' };
    const { error } = await supabase.auth.admin.updateUserById(userId, { app_metadata: { role: 'revoked' } });
    if (error) return { success: false, error: 'Could not revoke this sub-admin.' };
    revalidatePath('/admin');
    return { success: true };
}

export async function deleteSubAdminAction(userId: string) {
    await requireSuperAdmin();
    if (!userId) return { success: false, error: 'Invalid administrator account.' };
    const supabase = createSupabaseAdminClient();
    const { data, error: lookupError } = await supabase.auth.admin.getUserById(userId);
    if (lookupError || data.user?.app_metadata?.role !== 'admin') return { success: false, error: 'Sub-admin account was not found.' };
    const { error } = await supabase.auth.admin.deleteUser(userId);
    if (error) return { success: false, error: 'Could not delete this sub-admin.' };
    revalidatePath('/admin');
    return { success: true };
}
export async function getUpgradeAnnouncementAction() {
    await requireAdmin();
    return getUpgradeAnnouncement();
}
export async function saveUpgradeAnnouncementAction(title: string, message: string, enabled: boolean, expiresAt?: string | null) {
    await requireAdmin();
    try {
        const announcement = await saveUpgradeAnnouncement(title, message, enabled, expiresAt);
        revalidatePath('/');
        revalidatePath('/vendor/dashboard');
        return { success: true, announcement };
    }
    catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save the announcement.' };
    }
}
export async function deleteUpgradeAnnouncementAction() {
    await requireAdmin();
    try {
        const announcement = await deleteUpgradeAnnouncement();
        revalidatePath('/');
        revalidatePath('/vendor/dashboard');
        return { success: true, announcement };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not delete the announcement.' };
    }
}
export async function getProductsAction() {
    await requireAdmin();
    const products = await readJson<Product[]>('products.json', []);
    const vendorIds = [...new Set(products.filter(product => product.vendor_id && product.vendor_id !== 'admin').map(product => product.vendor_id))];
    if (!vendorIds.length) return products;
    const vendors = await prisma.vendor.findMany({ where: { vendorId: { in: vendorIds } }, select: { vendorId: true, maxProductImages: true } });
    const imageLimits = new Map(vendors.map(vendor => [vendor.vendorId, vendor.maxProductImages]));
    return products.map(product => ({ ...product, vendor_max_product_images: imageLimits.get(product.vendor_id) }));
}
export async function getProductVendorContextAction(productId: string) {
    await requireAdmin();
    const [products, vendors] = await Promise.all([
        readJson<Product[]>('products.json', []),
        readJson<Array<{ vendor_id?: string; business_name?: string; owner_name?: string; email?: string; whatsapp_number?: string; status?: string }>>('vendors.json', []),
    ]);
    const product = products.find(item => item.id === productId);
    if (!product) return { success: false as const, error: 'Product not found.' };
    const vendor = vendors.find(item => item.vendor_id === product.vendor_id);
    return {
        success: true as const,
        vendor: vendor ? {
            vendor_id: String(vendor.vendor_id || ''),
            business_name: String(vendor.business_name || ''),
            owner_name: String(vendor.owner_name || ''),
            email: String(vendor.email || ''),
            whatsapp_number: String(vendor.whatsapp_number || ''),
            status: String(vendor.status || ''),
        } : null,
        products: products.filter(item => item.vendor_id === product.vendor_id),
    };
}
export async function saveProductAction(formData: FormData, vendorId: string, productId?: string) {
    const session = await getSession();
    if (!session)
        return { success: false, error: 'Unauthorized' };
    if (session.role !== 'admin' && session.role !== 'super_admin' && session.role !== 'vendor')
        return { success: false, error: 'Unauthorized' };
    if (session.role === 'vendor' && session.renewalOnly)
        return { success: false, error: 'Your access expired. Request a monthly renewal to restore product management.' };
    if (session.role === 'vendor' && session.vendorId !== vendorId)
        return { success: false, error: 'You cannot use another vendor account.' };
    const products = await readJson<Product[]>('products.json', []);
    const existing = productId ? products.find(p => p.id === productId) : undefined;
    if (productId && !existing)
        return { success: false, error: 'Product not found' };
    if (session.role === 'vendor' && existing && existing.vendor_id !== session.vendorId)
        return { success: false, error: 'You cannot edit another vendor’s product.' };
    const owner = existing?.vendor_id || (session.role !== 'vendor' ? vendorId : session.vendorId);
    if (!owner) return { success: false, error: 'Vendor account is not linked to a valid vendor profile.' };
    const isCustom = formData.get('is_custom') === 'true';
    const productRecordId = existing?.id || productId || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const title = String(formData.get('title') || '').trim();
    const description = String(formData.get('description') || '').trim();
    const category = String(formData.get('category') || '').trim();
    const brand = String(formData.get('brand') || '').trim().replace(/\s+/g, ' ') || 'Unbranded';
    const selectedSubcategory = String(formData.get('subcategory') || '').trim();
    const customSubcategory = String(formData.get('subcategory_custom') || '');
    const subcategory = normalizeSelectedProductSubcategory(
        selectedSubcategory,
        customSubcategory,
    ) || (session.role === 'vendor' && selectedSubcategory === 'Other' && !customSubcategory.trim() ? 'Other' : '');
    if (!title || title.length > 150) return { success: false, error: 'Product name is required and must be 150 characters or fewer.' };
    if (!brand || brand.length > 80) return { success: false, error: 'Enter a valid product brand (or use “Unbranded”).' };
    if (!description || description.length > 5000) return { success: false, error: 'Product description is required and must be 5,000 characters or fewer.' };
    if (!subcategory || !isValidProductCategoryPair(category, subcategory)) {
        const unchangedLegacyCategory = Boolean(existing) &&
            category === existing?.category &&
            subcategory === (existing?.subcategory || '');
        if (!unchangedLegacyCategory) return { success: false, error: 'Select a valid main category and subcategory.' };
    }

    let preflightPermission: ReturnType<typeof authorizeVendorProductSubmission> | undefined;
    const vendorEntitlements = owner !== 'admin' ? await prisma.vendor.findUnique({
        where: { vendorId: owner },
        select: { maxProducts: true, maxProductImages: true, allowedCategories: true, allowedBrands: true, categoryBrands: true, subscriptionStatus: true, subscriptionStartedAt: true, subscriptionExpiresAt: true },
    }) : null;
    if (session.role === 'vendor') {
        if (!vendorEntitlements) return { success: false, error: 'Your vendor listing permissions could not be verified. Contact an administrator.' };
        if (vendorEntitlements?.subscriptionStatus && vendorEntitlements.subscriptionStatus !== 'active')
            return { success: false, error: 'Your subscription is not active. Request renewal from the vendor dashboard.' };
        if (vendorEntitlements?.subscriptionExpiresAt && Date.parse(vendorEntitlements.subscriptionExpiresAt) <= Date.now())
            return { success: false, error: 'Your subscription has expired. Request renewal from the vendor dashboard.' };
        if (vendorEntitlements?.subscriptionStartedAt && Date.parse(vendorEntitlements.subscriptionStartedAt) > Date.now())
            return { success: false, error: 'Your subscription has not started yet. You can add products when your access start date arrives.' };
        if (vendorEntitlements?.maxProducts != null && !vendorEntitlements.allowedCategories.includes(category))
            return { success: false, error: 'This product category is not unlocked for your vendor account.' };
        if (!existing && vendorEntitlements?.maxProducts != null) {
            const categoryCapacityRequests = await prisma.vendorUpgradeRequest.findMany({
                where: { vendorId: owner, status: 'approved', requestType: { in: ['extra_category', 'extra_slots'] } },
                select: { requestType: true, requestedValue: true },
            });
            const vendorProducts = products.filter(item => item.vendor_id === owner);
            const counts = vendorProducts.reduce((result, item) => { result[item.category] = (result[item.category] || 0) + 1; return result; }, {} as Record<string, number>);
            const capacityError = productSlotCapacityError({ requests: categoryCapacityRequests, categoryCounts: counts, currentProductCount: vendorProducts.length, category, maxProducts: vendorEntitlements.maxProducts });
            if (capacityError === 'category_full') return { success: false, error: `You have used all approved product slots for ${category}. Request more slots for this category.` };
            if (capacityError === 'shared_slots_full') return { success: false, error: 'The remaining shared product slots are already in use. Request more slots for this category.' };
        }
        if (!existing && vendorEntitlements?.maxProducts !== null && vendorEntitlements?.maxProducts !== undefined && products.filter(item => item.vendor_id === owner).length >= vendorEntitlements.maxProducts)
            return { success: false, error: 'You have used all product slots. Request an extra slot pack to add five more.' };
        const policy = await prisma.vendorProductPolicy.findUnique({ where: { vendorId: owner } });
        if (!policy) return { success: false, error: 'Your vendor account has no product upload policy. Contact an administrator.' };
        if (existing) {
            if (category !== existing.category || subcategory !== (existing.subcategory || '')) {
                return { success: false, error: 'Product categories cannot be changed after publication. Request approval for another product instead.' };
            }
            const approvedRequest = await prisma.vendorProductRequest.findFirst({
                where: { vendorId: owner, publishedProductId: existing.id, status: 'approved' },
            });
            if (approvedRequest && !matchesApprovedProductRequest(approvedRequest, { category, subcategory, title, description })) {
                return { success: false, error: 'Product name, description, category, and subcategory are fixed by its approved request.' };
            }
        } else if (vendorEntitlements?.maxProducts == null) {
            const requests = await prisma.vendorProductRequest.findMany({
                where: { vendorId: owner, status: 'approved', fulfilledAt: null, publishedProductId: null },
            });
            preflightPermission = authorizeVendorProductSubmission(
                {
                    mainCategory: policy.mainCategory,
                    subcategory: policy.subcategory,
                    initialPermissionAvailable: policy.initialProductPublishedAt === null &&
                        !products.some(item => item.vendor_id === owner),
                },
                requests.map(request => ({
                    requestId: request.requestId,
                    mainCategory: request.mainCategory,
                    subcategory: request.subcategory,
                    productName: request.productName,
                    productDescription: request.productDescription,
                    status: request.status,
                    fulfilledAt: request.fulfilledAt,
                })),
                { category, subcategory, title, description },
                String(formData.get('product_permission_request_id') || '').trim() || undefined,
            );
            if (!preflightPermission.allowed) return { success: false, error: preflightPermission.error };
        }
    }

    const uploadedFiles = formData.getAll('image_files').filter((v): v is File => v instanceof File && v.size > 0);
    if (uploadedFiles.length > 20) return { success: false, error: 'Upload a maximum of 20 product photos at a time.' };
    const imageLimit = Math.max(1, vendorEntitlements?.maxProductImages ?? 3);
    let imageOrder: ProductImageReference[] | undefined;
    const rawImageOrder = formData.get('image_order');
    if (rawImageOrder !== null) {
        let parsedImageOrder: unknown;
        try {
            if (typeof rawImageOrder !== 'string') throw new Error('Invalid image order');
            parsedImageOrder = JSON.parse(rawImageOrder);
        } catch {
            return { success: false, error: 'The product photo order is invalid. Refresh and try again.' };
        }
        const result = parseProductImageOrder(parsedImageOrder, existing?.images?.length || 0, uploadedFiles.length, imageLimit);
        if (!result.success) return { success: false, error: result.error };
        imageOrder = result.references;
    } else if (uploadedFiles.length > imageLimit) {
        return { success: false, error: `Your plan allows ${imageLimit} product image(s). Request extra image views to add more.` };
    }
    const uploadedImages: string[] = [];
    const productImageBytes: Buffer[] = [];
    const uploadLimits = await getUploadLimits();
    if (uploadedFiles.length) {
        for (const file of uploadedFiles) {
            if (file.size < uploadLimits.minimum_kb * 1024 || file.size > uploadLimits.maximum_kb * 1024) return { success: false, error: `“${file.name}” must be between ${uploadLimits.minimum_kb} KB and ${uploadLimits.maximum_kb} KB. Select it again for compression.` };
            if (file.type !== 'image/webp' || path.extname(file.name).toLowerCase() !== '.webp')
                return { success: false, error: `“${file.name}” must be a compressed WebP product image.` };
            const bytes = Buffer.from(await file.arrayBuffer());
            if (!isValidProductImage('.webp', bytes)) return { success: false, error: `“${file.name}” is not a valid WebP image.` };
            productImageBytes.push(bytes);
        }
    }
    const price = isCustom ? 0 : Number(formData.get('price') || 0);
    if (!Number.isFinite(price) || price < 0) return { success: false, error: 'Enter a valid product price.' };
    const compareRaw = isCustom ? '' : String(formData.get('compare_at_price') ?? '').trim();
    const sizePricesText = isCustom ? '' : String(formData.get('size_prices_text') || '');
    const sizeLines = sizePricesText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const requiresSizeVariants = !isCustom && ((category === 'Fashion and Apparel' && (['Men', 'Women', 'Kids', 'Shoes', 'Traditional Wear', 'Sportswear'].includes(subcategory) || subcategory.startsWith('Shoes - '))) || Boolean(existing?.size_prices?.length && category === existing.category && subcategory === (existing.subcategory || '')));
    if (requiresSizeVariants && !sizeLines.length) return { success: false, error: 'Add at least one size and its price for clothing and footwear products.' };
    if (!requiresSizeVariants && sizeLines.length) return { success: false, error: 'Size pricing is only available for clothing and footwear categories.' };
    const size_prices = sizeLines.map(line => {
        const priceParts = line.split(';');
        if (priceParts.length > 2)
            return null;
        const sizeParts = priceParts[0].split('|');
        if (sizeParts.length > 2)
            return null;
        const match = sizeParts[0].trim().match(/^(.+?)\s*(?:=|:)\s*([0-9]+(?:\.[0-9]{1,2})?)\s*$/);
        const size = match?.[1].trim();
        const conventionalSize = sizeParts[1]?.trim();
        const sizeCompareRaw = priceParts[1]?.trim();
        const sizeCompare = sizeCompareRaw ? Number(sizeCompareRaw) : undefined;
        const currentSizePrice = match ? Number(match[2]) : NaN;
        if (!match || !size || size.length > 50 ||
            (sizeParts.length === 2 && (!conventionalSize || conventionalSize.length > 30)) ||
            (priceParts.length === 2 && (!sizeCompareRaw || sizeCompare === undefined || !Number.isFinite(sizeCompare) || sizeCompare <= currentSizePrice)))
            return null;
        return {
            size,
            price: currentSizePrice,
            ...(conventionalSize ? { conventional_size: conventionalSize } : {}),
            ...(sizeCompare !== undefined ? { compare_at_price: sizeCompare } : {}),
        };
    }).filter((v): v is { size: string; price: number; conventional_size?: string; compare_at_price?: number } => Boolean(v && Number.isFinite(v.price) && v.price >= 0));
    if (sizeLines.length && (size_prices.length !== sizeLines.length || size_prices.length > 20)) return { success: false, error: 'Check size pricing. Use “Size = Price”, optionally followed by “| Equivalent” and “; Previous price”. Each previous price must be greater than its size price, with no more than 20 sizes.' };
    if (new Set(size_prices.map(v => v.size.toLowerCase())).size !== size_prices.length) return { success: false, error: 'Each size can only be listed once.' };
    const compare = compareRaw ? Number(compareRaw) : undefined;
    const sizesUsingMainCompare = size_prices.filter(v => v.compare_at_price === undefined);
    const highestPriceUsingMainCompare = sizesUsingMainCompare.length
        ? Math.max(...sizesUsingMainCompare.map(v => v.price))
        : price;
    if (compareRaw && (compare === undefined || !Number.isFinite(compare) || compare <= highestPriceUsingMainCompare))
        return { success: false, error: 'The main previous price must be higher than every current size price without an individual previous price.' };
    const isAdmin = session.role !== 'vendor';
    try {
        for (const bytes of productImageBytes) uploadedImages.push(await uploadCompressedProductImage(owner, productRecordId, bytes, uploadLimits.maximum_kb * 1024));
    } catch (error) {
        await Promise.all(uploadedImages.map(async image => {
            try { await deleteStoreAsset(image); }
            catch (cleanupError) { console.error('Could not remove a partially uploaded product image:', { image, cleanupError }); }
        }));
        return { success: false, error: error instanceof Error ? error.message : 'Could not upload product images.' };
    }
    const availableQuantity = isCustom ? 0 : Math.max(0, Number(formData.get('available_quantity') || 0));
    const existingImages = existing?.images || [];
    const productImages = imageOrder
        ? imageOrder.map(reference => reference.kind === 'existing' ? existingImages[reference.index] : uploadedImages[reference.index])
        : (uploadedImages.length ? uploadedImages : existingImages).slice(0, imageLimit);
    const product: Product = {
        id: productRecordId,
        created_at: existing?.created_at || new Date().toISOString(),
        vendor_id: owner,
        title,
        description,
        price,
        compare_at_price: compare,
        size_prices: size_prices.length ? size_prices : undefined,
        is_custom: isCustom,
        available_quantity: availableQuantity,
        is_available: isCustom || availableQuantity > 0,
        giveaway: formData.get('giveaway') === 'true',
        giveaway_announcement: String(formData.get('giveaway_announcement') || '').trim() || undefined,
        images: productImages,
        category,
        subcategory,
        brand,
        tags: String(formData.get('tags') || '').split(',').map(s => s.trim()).filter(Boolean),
        likes_count: existing?.likes_count || 0,
        vendor_whatsapp: String(formData.get('vendor_whatsapp') || '').trim(),
        location: String(formData.get('location') || '').trim(),
        condition: String(formData.get('condition') || 'new') as Product['condition'],
        detail_gallery_enabled: productImages.length > 1,
        is_latest: existing?.is_latest || false,
        is_top_selling: isAdmin ? formData.get('is_top_selling') === 'true' : existing?.is_top_selling || false,
        is_featured: existing?.is_featured || false,
        featured_until: existing?.featured_until,
        related_products_mode: String(formData.get('related_products_mode') || 'category') as Product['related_products_mode'],
        related_product_ids: formData.getAll('related_product_ids').map(String).filter(Boolean).slice(0, 4),
    };
    try {
        const savedProduct = await updateProductsAtomically<Product, Product>(async (current, tx) => {
            const currentExisting = productId ? current.find(item => item.id === productId) : undefined;
            if (productId && !currentExisting) throw new ProductActionError('Product not found.');
            const transactionEntitlements = owner !== 'admin' ? await tx.vendor.findUnique({
                where: { vendorId: owner },
                select: { maxProducts: true, maxProductImages: true, allowedCategories: true, allowedBrands: true, categoryBrands: true, subscriptionStatus: true, subscriptionStartedAt: true, subscriptionExpiresAt: true },
            }) : null;
            if (productImages.length > (transactionEntitlements?.maxProductImages ?? 3)) throw new ProductActionError('This vendor plan allows fewer photos than selected. Refresh and try again.');
            if (session.role === 'vendor' && transactionEntitlements?.maxProducts != null) {
                if (transactionEntitlements.subscriptionStatus && transactionEntitlements.subscriptionStatus !== 'active') throw new ProductActionError('Your subscription is not active. Request renewal from the vendor dashboard.');
                if (transactionEntitlements.subscriptionExpiresAt && Date.parse(transactionEntitlements.subscriptionExpiresAt) <= Date.now()) throw new ProductActionError('Your subscription has expired. Request renewal from the vendor dashboard.');
                if (transactionEntitlements.subscriptionStartedAt && Date.parse(transactionEntitlements.subscriptionStartedAt) > Date.now()) throw new ProductActionError('Your subscription has not started yet. You can add products when your access start date arrives.');
                if (!transactionEntitlements.allowedCategories.includes(category)) throw new ProductActionError('This product category is not unlocked for your vendor account.');
            }
            let approvedRequestImage: string | undefined;
            if (session.role === 'vendor') {
                if (currentExisting && currentExisting.vendor_id !== session.vendorId) {
                    throw new ProductActionError('You cannot edit another vendor’s product.');
                }
                if (currentExisting) {
                    if (category !== currentExisting.category || subcategory !== (currentExisting.subcategory || '')) {
                        throw new ProductActionError('Product categories cannot be changed after publication. Request approval for another product instead.');
                    }
                    const approvedRequest = await tx.vendorProductRequest.findFirst({
                        where: { vendorId: owner, publishedProductId: currentExisting.id, status: 'approved' },
                    });
                    if (approvedRequest && !matchesApprovedProductRequest(approvedRequest, { category, subcategory, title, description })) {
                        throw new ProductActionError('Product name, description, category, and subcategory are fixed by its approved request.');
                    }
                    if (approvedRequest?.productImage &&
                        (uploadedImages.length || productImages.length !== currentExisting.images.length ||
                            productImages.some((image, index) => image !== currentExisting.images[index]))) {
                        throw new ProductActionError('The product image is fixed by its approved request.');
                    }
                } else if (transactionEntitlements?.maxProducts != null) {
                    if (current.filter(item => item.vendor_id === owner).length >= transactionEntitlements.maxProducts) {
                        throw new ProductActionError('You have used all product slots. Request an extra slot pack to add five more.');
                    }
                    const categoryCapacityRequests = await tx.vendorUpgradeRequest.findMany({
                        where: { vendorId: owner, status: 'approved', requestType: { in: ['extra_category', 'extra_slots'] } },
                        select: { requestType: true, requestedValue: true },
                    });
                    const vendorProducts = current.filter(item => item.vendor_id === owner);
                    const counts = vendorProducts.reduce((result, item) => { result[item.category] = (result[item.category] || 0) + 1; return result; }, {} as Record<string, number>);
                    const capacityError = productSlotCapacityError({ requests: categoryCapacityRequests, categoryCounts: counts, currentProductCount: vendorProducts.length, category, maxProducts: transactionEntitlements.maxProducts });
                    if (capacityError === 'category_full') throw new ProductActionError(`You have used all approved product slots for ${category}. Request more slots for this category.`);
                    if (capacityError === 'shared_slots_full') throw new ProductActionError('The remaining shared product slots are already in use. Request more slots for this category.');
                    const currentPolicy = await tx.vendorProductPolicy.findUnique({ where: { vendorId: owner } });
                    if (currentPolicy?.initialProductPublishedAt === null) {
                        await tx.vendorProductPolicy.updateMany({
                            where: { vendorId: owner, initialProductPublishedAt: null, initialProductId: null },
                            data: { initialProductId: product.id, initialProductPublishedAt: new Date().toISOString() },
                        });
                    }
                } else {
                    const policy = await tx.vendorProductPolicy.findUnique({ where: { vendorId: owner } });
                    const requests = await tx.vendorProductRequest.findMany({
                        where: { vendorId: owner, status: 'approved', fulfilledAt: null, publishedProductId: null },
                    });
                    const permission = authorizeVendorProductSubmission(
                        policy ? {
                            mainCategory: policy.mainCategory,
                            subcategory: policy.subcategory,
                            initialPermissionAvailable: policy.initialProductPublishedAt === null &&
                                !current.some(item => item.vendor_id === owner),
                        } : null,
                        requests.map(request => ({
                            requestId: request.requestId,
                            mainCategory: request.mainCategory,
                            subcategory: request.subcategory,
                            productName: request.productName,
                            productDescription: request.productDescription,
                            status: request.status,
                            fulfilledAt: request.fulfilledAt,
                        })),
                        { category, subcategory, title, description },
                        String(formData.get('product_permission_request_id') || '').trim() || undefined,
                    );
                    if (!permission.allowed) throw new ProductActionError(permission.error);

                    const now = new Date().toISOString();
                    const grant = permission.grant;
                    if (grant.type === 'initial') {
                        const claimed = await tx.vendorProductPolicy.updateMany({
                            where: { vendorId: owner, initialProductPublishedAt: null, initialProductId: null },
                            data: { initialProductId: product.id, initialProductPublishedAt: now },
                        });
                        if (claimed.count !== 1) throw new ProductActionError('The first product permission was already used. Refresh and check your product requests.');
                    } else {
                        const approvedRequest = requests.find(request => request.requestId === grant.requestId);
                        if (approvedRequest?.productImage) {
                            if (uploadedImages.length) {
                                throw new ProductActionError('Use the product image submitted with this approved request.');
                            }
                            approvedRequestImage = approvedRequest.productImage;
                        }
                        const claimed = await tx.vendorProductRequest.updateMany({
                            where: {
                                requestId: grant.requestId,
                                vendorId: owner,
                                status: 'approved',
                                fulfilledAt: null,
                                publishedProductId: null,
                            },
                            data: { publishedProductId: product.id, fulfilledAt: now },
                        });
                        if (claimed.count !== 1) throw new ProductActionError('This product approval was already used. Refresh the dashboard and try again.');
                    }
                }
            }
            const saved = {
                ...product,
                ...(approvedRequestImage ? { images: [approvedRequestImage] } : {}),
                likes_count: currentExisting?.likes_count || 0,
                created_at: (
                    (isAdmin && formData.get('relist_as_latest') === 'true') ||
                    (session.role === 'vendor' && currentExisting != null &&
                        availableQuantity > (currentExisting.available_quantity ?? 0))
                ) ? new Date().toISOString() : product.created_at,
            };
            const nextProducts = productId
                ? current.map(item => item.id === productId ? saved : item)
                : [...current, saved];
            const productsWithLatestDrops = normalizeLatestProducts(nextProducts);
            return {
                next: productsWithLatestDrops,
                result: productsWithLatestDrops.find(item => item.id === saved.id)!,
            };
        });
        Object.assign(product, savedProduct);
    } catch (error) {
        await Promise.all(uploadedImages.map(async image => {
            try { await deleteStoreAsset(image); }
            catch (cleanupError) { console.error('Could not roll back an uncommitted product image:', { image, cleanupError }); }
        }));
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        throw error;
    }
    await Promise.all((existing?.images || []).filter(image => !product.images.includes(image)).map(deleteProductImage));
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    revalidatePath(`/product/${product.id}`);
    return { success: true, product };
}
export async function deleteProductAction(id: string) {
    const session = await getSession();
    if (!session || (session.role !== 'admin' && session.role !== 'super_admin' && session.role !== 'vendor'))
        return { success: false, error: 'Unauthorized' };
    if (session.role === 'vendor' && session.renewalOnly)
        return { success: false, error: 'Your access expired. Request a monthly renewal to restore product management.' };
    let target: Product | undefined;
    try {
        await updateProductsAtomically<Product, void>(async current => {
            target = current.find(product => product.id === id);
            if (!target) throw new ProductActionError('Product not found.');
            if (session.role === 'vendor' && target.vendor_id !== session.vendorId) {
                throw new ProductActionError('You cannot delete another vendor product.');
            }
            return { next: current.filter(product => product.id !== id), result: undefined };
        });
    } catch (error) {
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        throw error;
    }
    if (!target) return { success: false, error: 'Product not found.' };
    await Promise.all((target.images || []).map(deleteProductImage));
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true };
}

async function revokePublishedVendorProduct(adminEmail: string, productId: string, reason: string) {
    const auditRequestId = await nextId('VPRQ', 4, 'vendorProductRequest');
    let removedImages: string[] = [];
    try {
        await prisma.$transaction(async tx => {
            const product = await tx.product.findUnique({ where: { id: productId } });
            const existingRequest = await tx.vendorProductRequest.findUnique({
                where: { publishedProductId: productId },
            });
            if (!product && !existingRequest) throw new ProductActionError('Product not found.');

            const now = new Date().toISOString();
            if (existingRequest) {
                await tx.vendorProductRequest.update({
                    where: { requestId: existingRequest.requestId },
                    data: {
                        status: 'revoked',
                        adminComment: reason,
                        reviewedBy: adminEmail,
                        reviewedAt: now,
                    },
                });
            } else if (product) {
                await tx.vendorProductRequest.create({
                    data: {
                        requestId: auditRequestId,
                        vendorId: product.vendorId,
                        mainCategory: product.category,
                        subcategory: product.subcategory || '',
                        productName: product.title,
                        productDescription: product.description,
                        productImage: product.images[0] || null,
                        reason: 'Initial or unmatched product permission revoked by an administrator.',
                        status: 'revoked',
                        adminComment: reason,
                        reviewedBy: adminEmail,
                        createdAt: now,
                        reviewedAt: now,
                        publishedProductId: product.id,
                        fulfilledAt: now,
                    },
                });
            }

            if (product) {
                removedImages = product.images;
                await tx.product.delete({ where: { id: productId } });
            }
        }, { isolationLevel: 'Serializable' });
    } catch (error) {
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        throw error;
    }

    await Promise.all(removedImages.map(deleteProductImage));
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    revalidatePath(`/product/${productId}`);
    return { success: true };
}

export async function revokeVendorProductAction(productId: string, reason: string) {
    const admin = await requireAdmin();
    const id = String(productId || '').trim();
    const comment = String(reason || '').trim();
    if (!id) return { success: false, error: 'Select a vendor product to revoke.' };
    if (!comment) return { success: false, error: 'Add a reason for revoking this product.' };
    if (comment.length > 2000) return { success: false, error: 'The revocation reason must be 2,000 characters or fewer.' };
    return revokePublishedVendorProduct(admin.email, id, comment);
}

export async function revokeVendorProductRequestAction(requestId: string, reason: string) {
    const admin = await requireAdmin();
    const id = String(requestId || '').trim();
    const comment = String(reason || '').trim();
    if (!id) return { success: false, error: 'Select a vendor product approval to revoke.' };
    if (!comment) return { success: false, error: 'Add a reason for revoking this approval.' };
    if (comment.length > 2000) return { success: false, error: 'The revocation reason must be 2,000 characters or fewer.' };

    const request = await prisma.vendorProductRequest.findUnique({ where: { requestId: id } });
    if (!request || request.status !== 'approved') {
        return { success: false, error: 'Only an approved product permission can be revoked.' };
    }
    if (request.publishedProductId) {
        return revokePublishedVendorProduct(admin.email, request.publishedProductId, comment);
    }

    const result = await prisma.vendorProductRequest.updateMany({
        where: { requestId: id, status: 'approved', publishedProductId: null, fulfilledAt: null },
        data: {
            status: 'revoked',
            adminComment: comment,
            reviewedBy: admin.email,
            reviewedAt: new Date().toISOString(),
        },
    });
    if (result.count !== 1) return { success: false, error: 'This product permission was already used or revoked.' };
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true };
}

function toVendorProductRequest(row: {
    requestId: string;
    vendorId: string;
    mainCategory: string;
    subcategory: string;
    productName: string;
    productDescription: string;
    productImage: string | null;
    reason: string;
    status: string;
    adminComment: string | null;
    reviewedBy: string | null;
    createdAt: string;
    reviewedAt: string | null;
    publishedProductId: string | null;
    fulfilledAt: string | null;
}): VendorProductRequest {
    return {
        request_id: row.requestId,
        vendor_id: row.vendorId,
        main_category: row.mainCategory,
        subcategory: row.subcategory,
        product_name: row.productName,
        product_description: row.productDescription,
        product_image: row.productImage || undefined,
        reason: row.reason,
        status: row.status as VendorProductRequestStatus,
        admin_comment: row.adminComment || undefined,
        reviewed_by: row.reviewedBy || undefined,
        created_at: row.createdAt,
        reviewed_at: row.reviewedAt || undefined,
        published_product_id: row.publishedProductId || undefined,
        fulfilled_at: row.fulfilledAt || undefined,
    };
}

export async function getVendorProductAccessAction(): Promise<VendorProductAccess | null> {
    const session = await requireVendor();
    const [policy, publishedProducts, requests, approvedRequests, entitlements, categoryProducts, categoryCapacityRequests] = await Promise.all([
        prisma.vendorProductPolicy.findUnique({ where: { vendorId: session.vendorId } }),
        prisma.product.count({ where: { vendorId: session.vendorId } }),
        prisma.vendorProductRequest.findMany({
            where: { vendorId: session.vendorId },
            orderBy: { createdAt: 'desc' },
        }),
        prisma.vendorProductRequest.findMany({
            where: {
                vendorId: session.vendorId,
                status: 'approved',
                fulfilledAt: null,
                publishedProductId: null,
            },
            orderBy: { createdAt: 'asc' },
        }),
        prisma.vendor.findUnique({ where: { vendorId: session.vendorId }, select: { maxProducts: true, maxProductImages: true, allowedCategories: true, allowedBrands: true, categoryBrands: true, subscriptionExpiresAt: true } }),
        prisma.product.findMany({ where: { vendorId: session.vendorId }, select: { category: true } }),
        prisma.vendorUpgradeRequest.findMany({ where: { vendorId: session.vendorId, status: 'approved', requestType: { in: ['extra_category', 'extra_slots'] } }, select: { requestedValue: true } }),
    ]);
    if (!policy) return null;
    const initialPermissionAvailable = policy.initialProductPublishedAt === null && publishedProducts === 0;
    return {
        main_category: policy.mainCategory,
        subcategory: policy.subcategory,
        initial_permission_available: initialPermissionAvailable,
        published_products: publishedProducts,
        remaining_permissions: entitlements?.maxProducts != null
            ? Math.max(0, entitlements.maxProducts - publishedProducts)
            : Number(initialPermissionAvailable) + approvedRequests.length,
        requests: requests.map(toVendorProductRequest),
        approved_requests: approvedRequests.map(toVendorProductRequest),
        plan_enabled: entitlements?.maxProducts != null,
        max_products: entitlements?.maxProducts,
        max_product_images: entitlements?.maxProductImages,
        allowed_categories: entitlements?.allowedCategories,
        allowed_brands: entitlements?.allowedBrands,
        category_brands: entitlements?.categoryBrands as Record<string, string[]> | null | undefined,
        category_product_limits: categorySlotLimitsFromRequests(categoryCapacityRequests),
        category_product_usage: categoryProducts.reduce((counts, product) => { counts[product.category] = (counts[product.category] || 0) + 1; return counts; }, {} as Record<string, number>),
        subscription_expires_at: entitlements?.subscriptionExpiresAt,
        listing_mode: 'both',
    };
}

export async function submitCustomOrderAgreementAction(formData: FormData) {
    const session = await requireVendor();
    const buyerName = String(formData.get('buyer_name') || '').trim();
    const buyerContact = String(formData.get('buyer_contact') || '').trim();
    const orderReference = String(formData.get('order_reference') || '').trim();
    if (!buyerName || buyerName.length > 120) return { success: false, error: 'Enter the buyer name (up to 120 characters).' };
    if (buyerContact.length > 120 || orderReference.length > 120) return { success: false, error: 'Buyer contact and order reference must be 120 characters or fewer.' };
    if (formData.get('both_agreed') !== 'accepted') return { success: false, error: 'Confirm that both buyer and maker agreed to the attached terms.' };
    let document: Awaited<ReturnType<typeof validateVendorDocumentFile>>;
    try { document = await validateVendorDocumentFile(formData.get('agreement_file'), 'signed or confirmed agreement'); }
    catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Choose a valid agreement file.' }; }
    const id = randomUUID();
    const documentPath = `custom-order-agreements/${session.vendorId}/${id}${document.extension}`;
    try {
        const vendor = await prisma.vendor.findUnique({ where: { vendorId: session.vendorId }, select: { businessName: true, username: true } });
        if (!vendor) return { success: false, error: 'Your vendor profile could not be found.' };
        await uploadVendorVerificationFile(documentPath, document.bytes, document.contentType);
        await prisma.vendorCustomAgreement.create({ data: { id, vendorId: session.vendorId, vendorName: vendor.businessName, vendorUsername: vendor.username, buyerName, buyerContact, orderReference, documentPath, createdAt: new Date().toISOString() } });
        revalidatePath('/vendor/dashboard');
        revalidatePath('/admin');
        return { success: true };
    } catch (error) {
        await deleteVendorVerificationFile(documentPath).catch(() => undefined);
        console.error('Could not save custom order agreement:', error);
        return { success: false, error: 'Could not save the agreement. Please try again.' };
    }
}

export async function getVendorCustomAgreementsAction() {
    const session = await requireVendor();
    const rows = await prisma.vendorCustomAgreement.findMany({ where: { vendorId: session.vendorId }, orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map(async row => ({ id: row.id, buyer_name: row.buyerName, buyer_contact: row.buyerContact, order_reference: row.orderReference, created_at: row.createdAt, document_url: await createVendorVerificationSignedUrl(row.documentPath) })));
}

export async function getAdminCustomOrderAgreementsAction() {
    await requireAdmin();
    const rows = await prisma.vendorCustomAgreement.findMany({ orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map(async row => ({ id: row.id, vendor_name: row.vendorName, vendor_username: row.vendorUsername, buyer_name: row.buyerName, buyer_contact: row.buyerContact, order_reference: row.orderReference, created_at: row.createdAt, document_url: await createVendorVerificationSignedUrl(row.documentPath) })));
}

type VendorUpgradeType = VendorAddonKey | 'monthly_renewal';

async function requireUpgradeRequestVendor() {
    const session = await getSession();
    if (!session || session.role !== 'vendor' || !session.vendorId) throw new Error('Unauthorized');
    return session as typeof session & { vendorId: string };
}

export async function createVendorUpgradeRequestAction(typeInput: string, valueInput = '') {
    const session = await requireUpgradeRequestVendor();
    if (!['monthly_renewal', 'extra_category', 'extra_slots', 'extra_image_views', 'featured_boost'].includes(typeInput)) return { success: false, error: 'Choose a valid upgrade.' };
    const type = typeInput as VendorUpgradeType;
    if (session.renewalOnly && type !== 'monthly_renewal') return { success: false, error: 'Your access expired. Request a monthly renewal to restore the vendor workspace.' };
    const pricing = await readVendorPricing();
    let planKey: VendorPlanKey | undefined;
    let durationDays = 0;
    let amountNaira = 0;
    let value = valueInput.trim();
    if (type === 'monthly_renewal') {
        planKey = (['daily', 'weekly', 'monthly', 'annually'] as const).find(key => key === value) || 'monthly';
        const plan = pricing.plans[planKey];
        const priceKey = `plan_${planKey}`;
        if (!plan.enabled || pricing.vendor_overrides[session.vendorId]?.disabled?.includes(priceKey)) return { success: false, error: 'That subscription plan is not currently available.' };
        durationDays = plan.duration_days;
        amountNaira = vendorPriceFor(pricing, session.vendorId, priceKey, plan.price);
        value = planKey;
    } else {
        const addon = pricing.addons[type];
        if (!addon.enabled || pricing.vendor_overrides[session.vendorId]?.disabled?.includes(type)) return { success: false, error: 'This add-on is not currently available for your account.' };
        amountNaira = vendorPriceFor(pricing, session.vendorId, type, addon.price);
        durationDays = addon.duration_days;
    }
    if (value.length > (type === 'extra_category' ? 3000 : 180)) return { success: false, error: 'The requested value is too long.' };
    if ((type === 'extra_category' || type === 'extra_slots' || type === 'featured_boost') && !value)
        return { success: false, error: 'Choose the category or product for this request.' };
    if (type === 'featured_boost') {
        const product = await prisma.product.findFirst({ where: { id: value, vendorId: session.vendorId }, select: { id: true } });
        if (!product) return { success: false, error: 'Select one of your own products to feature.' };
    }
    const [vendorAccess, legacyPolicy, legacyProducts] = await Promise.all([
        prisma.vendor.findUnique({ where: { vendorId: session.vendorId }, select: { maxProducts: true, allowedCategories: true, allowedBrands: true, categoryBrands: true } }),
        prisma.vendorProductPolicy.findUnique({ where: { vendorId: session.vendorId }, select: { mainCategory: true } }),
        prisma.product.findMany({ where: { vendorId: session.vendorId }, select: { category: true, brand: true } }),
    ]);
    const unlockedCategories = vendorAccess?.maxProducts != null
        ? vendorAccess.allowedCategories
        : [...new Set([...(legacyPolicy ? [legacyPolicy.mainCategory] : []), ...legacyProducts.map(product => product.category)])];
    if (type === 'extra_category') {
        let categories: string[];
        try {
            const parsed = JSON.parse(value) as { categories?: unknown };
            categories = Array.isArray(parsed.categories) ? parsed.categories.map(item => String(item).trim()) : [];
        } catch {
            categories = [value]; // Accept existing single-category requests from older vendor clients.
        }
        const categoryLimit = pricing.addons.extra_category.quantity;
        if (!categories.length || categories.length !== categoryLimit || new Set(categories).size !== categories.length)
            return { success: false, error: `Choose exactly ${categoryLimit} different categories for this package.` };
        if (categories.some(category => !(PRODUCT_MAIN_CATEGORIES as readonly string[]).includes(category)))
            return { success: false, error: 'Choose valid product categories.' };
        if (categories.some(category => unlockedCategories.includes(category)))
            return { success: false, error: 'Remove categories that are already unlocked.' };
    }
    if (type === 'extra_slots' && !unlockedCategories.includes(value)) return { success: false, error: 'Choose a category that is already unlocked for your store.' };
    if (type === 'extra_category') {
        try {
            const parsed = JSON.parse(value) as { categories?: unknown; details?: Record<string, { subcategory?: unknown; brand?: unknown }> };
            if (parsed.details && typeof parsed.details === 'object') {
                for (const requestedCategory of Array.isArray(parsed.categories) ? parsed.categories.map(String) : []) {
                    const detail = parsed.details[requestedCategory];
                    if (!detail || typeof detail.subcategory !== 'string' || !isValidProductCategoryPair(requestedCategory, detail.subcategory))
                        return { success: false, error: `Choose a valid subcategory for ${requestedCategory}.` };
                }
            }
        } catch {
            return { success: false, error: 'Review the category details and submit again.' };
        }
    }
    const siteSettings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const billing = normalizeVendorOnboardingSettings(siteSettings.vendor_application);
    if (!billing.payment_instructions.trim()) return { success: false, error: 'The store admin has not configured bank transfer instructions yet.' };
    const pendingRequests = await prisma.vendorUpgradeRequest.findMany({ where: { vendorId: session.vendorId, requestType: type, status: 'pending' }, select: { referenceCode: true, requestedValue: true } });
    const existing = pendingRequests.find(request => {
        if (request.requestedValue === value) return true;
        try { const parsed = JSON.parse(request.requestedValue); return parsed.value === value || parsed.planKey === value || parsed.productId === value; } catch { return false; }
    });
    if (existing) return { success: false, error: `This request is already pending with reference ${existing.referenceCode}.` };
    const id = await nextId('VUP', 5, 'vendorUpgradeRequest');
    const referenceCode = `VND-${randomBytes(3).toString('hex').toUpperCase()}`;
    const requestValue = JSON.stringify({ value, planKey: planKey || null, durationDays, quantity: type === 'monthly_renewal' ? pricing.plans[planKey!].max_products : pricing.addons[type].quantity, categorySlotsPerCategory: type === 'extra_category' ? 5 : undefined, maxProductImages: planKey ? pricing.plans[planKey].max_product_images : null });
    try {
        await prisma.vendorUpgradeRequest.create({ data: {
            id, vendorId: session.vendorId, requestType: type, requestedValue: requestValue,
            amountNaira, referenceCode, status: 'pending', createdAt: new Date().toISOString(),
        } });
    } catch (error) {
        console.error('Vendor add-on request creation failed:', error);
        return { success: false, error: 'Could not create the transfer request. Please try again.' };
    }
    revalidatePath('/vendor/dashboard');
    revalidatePath('/admin');
    return { success: true, reference_code: referenceCode, amount_naira: amountNaira, payment_instructions: billing.payment_instructions };
}

export async function getVendorUpgradeRequestsAction() {
    const session = await requireUpgradeRequestVendor();
    const [requests, settings, sponsoredEvents] = await Promise.all([
        prisma.vendorUpgradeRequest.findMany({ where: { vendorId: session.vendorId }, orderBy: { createdAt: 'desc' } }),
        readJson<Record<string, unknown>>('site_settings.json', {}),
        readJson<AnalyticsRecord[]>('analytics.json', []),
    ]);
    const billing = normalizeVendorOnboardingSettings(settings.vendor_application);
    const [vendor, policy, products, pricing] = await Promise.all([
        prisma.vendor.findUnique({ where: { vendorId: session.vendorId }, select: { maxProducts: true, maxProductImages: true, allowedCategories: true, allowedBrands: true, categoryBrands: true, subscriptionStartedAt: true, paymentAuthorizedAt: true, accessExpiresAt: true, subscriptionExpiresAt: true, subscriptionPlan: true } }),
        prisma.vendorProductPolicy.findUnique({ where: { vendorId: session.vendorId }, select: { mainCategory: true } }),
        prisma.product.findMany({ where: { vendorId: session.vendorId }, select: { id: true, category: true, brand: true, title: true, isFeatured: true, featuredUntil: true } }),
        readVendorPricing(),
    ]);
    const reminders = vendor?.subscriptionExpiresAt ? await prisma.vendorSubscriptionReminder.findMany({
        where: { vendorId: session.vendorId, subscriptionExpiresAt: vendor.subscriptionExpiresAt }, orderBy: { createdAt: 'desc' },
    }) : [];
    const fallbackCategories = [...new Set([...(policy ? [policy.mainCategory] : []), ...products.map(product => product.category)])];
    const fallbackBrands = [...new Set(products.map(product => product.brand || 'Unbranded'))];
    const categoryProductLimits = categorySlotLimitsFromRequests(requests.filter(request => request.status === 'approved'));
    const categoryProductUsage = products.reduce((counts, product) => { counts[product.category] = (counts[product.category] || 0) + 1; return counts; }, {} as Record<string, number>);
    return {
        requests: requests.map(request => {
            let purchase: { value?: string; quantity?: number } = {};
            try { purchase = JSON.parse(request.requestedValue); } catch { purchase = { value: request.requestedValue }; }
            let activation: { active: boolean; message: string; impressions?: number; clicks?: number } | undefined;
            if (request.status === 'approved') {
                if (request.requestType === 'both_listing_modes') {
                    activation = { active: true, message: 'Both ready-to-buy and custom made-to-order listing forms are unlocked.' };
                } else if (request.requestType === 'extra_slots') {
                    const category = purchase.value || 'selected category';
                    const categoryLimit = categoryProductLimits[category];
                    activation = { active: true, message: `+${purchase.quantity || 5} product slots activated for ${category} with no expiry. This category now has a ${categoryLimit ?? 'updated'}-product limit; ${Math.max(0, (categoryLimit || 0) - (categoryProductUsage[category] || 0))} slots remain there.` };
                } else if (request.requestType === 'extra_image_views') {
                    activation = { active: true, message: `+${purchase.quantity || 1} total photo slot per product activated with no expiry. The current limit is ${vendor?.maxProductImages || 3} total photos per product, including the main image.` };
                } else if (request.requestType === 'extra_category') {
                    let categories: string[] = [];
                    try {
                        const value = JSON.parse(purchase.value || '');
                        categories = Array.isArray(value.categories) ? value.categories.map(String) : [];
                    } catch { if (purchase.value) categories = [purchase.value]; }
                    activation = { active: true, message: `Category access and five product slots per category are active: ${categories.join(', ') || purchase.value || 'approved category'}.` };
                } else if (request.requestType === 'extra_brand') {
                    try {
                        const value = JSON.parse(purchase.value || '');
                        activation = { active: true, message: `Brand access active: ${value.brand} in ${value.category}.` };
                    } catch { activation = { active: true, message: 'Brand access is active.' }; }
                } else if (request.requestType === 'featured_boost') {
                    const product = products.find(item => item.id === purchase.value);
                    const expiresAt = product?.featuredUntil || '';
                    const active = Boolean(product?.isFeatured && Date.parse(expiresAt) > Date.now());
                    const campaignStartedAt = request.reviewedAt || request.createdAt;
                    const campaignEvents = sponsoredEvents.filter(event => event.product_id === product?.id && event.vendor_id === session.vendorId && Date.parse(String(event.timestamp || '')) >= Date.parse(campaignStartedAt));
                    const impressions = campaignEvents.filter(event => event.type === 'sponsored_impression').length;
                    const clicks = campaignEvents.filter(event => event.type === 'sponsored_click').length;
                    activation = {
                        active,
                        impressions,
                        clicks,
                        message: active ? `Featured placement active for ${product?.title} until ${new Date(expiresAt).toLocaleDateString()}.` : 'Featured placement has ended.',
                    };
                } else if (request.requestType === 'monthly_renewal') {
                    const expiresAt = vendor?.subscriptionExpiresAt || '';
                    const active = Boolean(expiresAt && Date.parse(expiresAt) > Date.now());
                    activation = { active, message: active ? `Subscription active until ${new Date(expiresAt).toLocaleDateString()}.` : 'Subscription access has ended.' };
                }
            }
            return { id: request.id, request_type: request.requestType, requested_value: request.requestedValue, amount_naira: request.amountNaira, reference_code: request.referenceCode, status: request.status, created_at: request.createdAt, activation };
        }),
        pricing: {
            plans: (Object.keys(pricing.plans) as VendorPlanKey[]).filter(key => pricing.plans[key].enabled && !pricing.vendor_overrides[session.vendorId]?.disabled?.includes(`plan_${key}`)).map(key => ({ key, ...pricing.plans[key], price: vendorPriceFor(pricing, session.vendorId, `plan_${key}`, pricing.plans[key].price) })),
            addons: (Object.keys(pricing.addons) as VendorAddonKey[]).filter(key => pricing.addons[key].enabled && !pricing.vendor_overrides[session.vendorId]?.disabled?.includes(key)).map(key => ({ key, ...pricing.addons[key], price: vendorPriceFor(pricing, session.vendorId, key, pricing.addons[key].price) })),
        },
        payment_instructions: billing.payment_instructions,
        reminders: reminders.map(reminder => ({ id: reminder.id, plan_key: reminder.planKey, days_before_expiry: reminder.daysBeforeExpiry, email_status: reminder.emailStatus, created_at: reminder.createdAt })),
        entitlements: vendor ? {
            max_products: vendor.maxProducts,
            published_products: products.length,
            remaining_product_slots: vendor.maxProducts == null ? null : Math.max(0, vendor.maxProducts - products.length),
            max_product_images: vendor.maxProductImages,
            allowed_categories: vendor.maxProducts == null ? fallbackCategories : vendor.allowedCategories,
            allowed_brands: vendor.maxProducts == null ? fallbackBrands : vendor.allowedBrands,
            category_product_limits: categoryProductLimits,
            category_product_usage: categoryProductUsage,
            category_brands: vendor.maxProducts == null ? Object.fromEntries(fallbackCategories.map(category => [category, [...new Set(products.filter(product => product.category === category).map(product => product.brand || 'Unbranded'))].length ? [...new Set(products.filter(product => product.category === category).map(product => product.brand || 'Unbranded'))] : ['Unbranded']])) : vendor.categoryBrands as Record<string, string[]> | null,
            subscription_plan: vendor.subscriptionPlan,
            subscription_started_at: vendor.subscriptionStartedAt || vendor.paymentAuthorizedAt,
            subscription_expires_at: vendor.subscriptionExpiresAt || vendor.accessExpiresAt,
        } : null,
    };
}

export async function getAdminVendorUpgradeRequestsAction() {
    await requireAdmin();
    const rows = await prisma.vendorUpgradeRequest.findMany({ where: { status: 'pending' }, include: { vendor: { select: { businessName: true, email: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map(row => ({ id: row.id, vendor_id: row.vendorId, vendor_name: row.vendor.businessName, email: row.vendor.email, request_type: row.requestType, requested_value: row.requestedValue, amount_naira: row.amountNaira, reference_code: row.referenceCode, created_at: row.createdAt }));
}

export async function reviewVendorUpgradeRequestAction(id: string, approve: boolean, adminNote = '') {
    const admin = await requireAdmin();
    const note = adminNote.trim().slice(0, 1000);
    try {
        await prisma.$transaction(async tx => {
            const request = await tx.vendorUpgradeRequest.findUnique({ where: { id }, include: { vendor: true } });
            if (!request || request.status !== 'pending') throw new ProductActionError('This request has already been reviewed. Refresh the list.');
            let purchase: { value: string; planKey?: VendorPlanKey; durationDays?: number; quantity?: number; maxProductImages?: number; categorySlotsPerCategory?: number; category_slot_limits?: Record<string, number>; category_slot_grants?: Record<string, { baseline: number; quantity: number }> };
            try { purchase = JSON.parse(request.requestedValue); }
            catch { purchase = { value: request.requestedValue }; }
            const requestedValue = purchase.value ?? request.requestedValue;
            let reviewedRequestedValue = request.requestedValue;
            const now = new Date();
            if (approve) {
                let vendor = request.vendor;
                const ensurePlanEntitlements = async () => {
                    if (vendor.maxProducts !== null) return vendor;
                    const [products, policy] = await Promise.all([
                        tx.product.findMany({ where: { vendorId: vendor.vendorId }, select: { category: true, brand: true } }),
                        tx.vendorProductPolicy.findUnique({ where: { vendorId: vendor.vendorId }, select: { mainCategory: true } }),
                    ]);
                    const categories = [...new Set([...(policy ? [policy.mainCategory] : []), ...products.map(product => product.category)])];
                    if (!categories.length) throw new ProductActionError('This vendor has no approved product category. Update the vendor policy before approving this add-on.');
                    const categoryBrands: Record<string, string[]> = {};
                    for (const category of categories) {
                        const brands = [...new Set(products.filter(product => product.category === category).map(product => product.brand || 'Unbranded'))];
                        categoryBrands[category] = brands.length ? brands : ['Unbranded'];
                    }
                    const allowedBrands = [...new Set(Object.values(categoryBrands).flat())];
                    vendor = await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: {
                        maxProducts: Math.max(5, products.length), allowedCategories: categories,
                        allowedBrands, categoryBrands, subscriptionStatus: vendor.subscriptionStatus || 'active',
                        subscriptionExpiresAt: vendor.subscriptionExpiresAt || vendor.accessExpiresAt,
                    } });
                    return vendor;
                };
                if (request.requestType === 'monthly_renewal') {
                    const expiry = vendor.subscriptionExpiresAt || vendor.accessExpiresAt;
                    const base = expiry && Date.parse(expiry) > now.getTime() ? new Date(expiry) : now;
                    const duration = Number.isInteger(purchase.durationDays) ? purchase.durationDays! : 30;
                    base.setDate(base.getDate() + duration);
                    const publishedCount = await tx.product.count({ where: { vendorId: vendor.vendorId } });
                    const approvedCapacityAddons = await tx.vendorUpgradeRequest.findMany({
                        where: { vendorId: vendor.vendorId, status: 'approved', requestType: { in: ['extra_slots', 'extra_category', 'extra_image_views'] } },
                        select: { requestType: true, requestedValue: true },
                    });
                    const purchasedCapacity = approvedCapacityAddons.reduce((totals, addonRequest) => {
                        try {
                            const addonPurchase = JSON.parse(addonRequest.requestedValue) as { value?: string; quantity?: number; categorySlotsPerCategory?: number };
                            const quantity = Number(addonPurchase.quantity);
                            if (Number.isInteger(quantity) && quantity > 0) {
                                if (addonRequest.requestType === 'extra_slots') totals.productSlots += quantity;
                                if (addonRequest.requestType === 'extra_image_views') totals.imagesPerProduct += quantity;
                                if (addonRequest.requestType === 'extra_category' && addonPurchase.categorySlotsPerCategory) {
                                    try {
                                        const categoryRequest = JSON.parse(addonPurchase.value || '') as { categories?: unknown[] };
                                        totals.productSlots += (categoryRequest.categories?.length || quantity) * addonPurchase.categorySlotsPerCategory;
                                    } catch { totals.productSlots += addonPurchase.categorySlotsPerCategory; }
                                }
                            }
                        } catch { /* Ignore older malformed request snapshots. */ }
                        return totals;
                    }, { productSlots: 0, imagesPerProduct: 0 });
                    const renewedBaseSlots = purchase.quantity || 5;
                    const renewedBaseImages = purchase.maxProductImages || 3;
                    const currentPeriodActive = Boolean(expiry && Date.parse(expiry) > now.getTime());
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: {
                        subscriptionStatus: 'active', subscriptionPlan: purchase.planKey || 'monthly', subscriptionStartedAt: currentPeriodActive ? (vendor.subscriptionStartedAt || now.toISOString()) : now.toISOString(), subscriptionExpiresAt: base.toISOString(), status: 'approved', accessDays: duration, accessExpiresAt: base.toISOString(),
                        maxProducts: Math.max(publishedCount, renewedBaseSlots + purchasedCapacity.productSlots),
                        maxProductImages: renewedBaseImages + purchasedCapacity.imagesPerProduct,
                        updatedAt: now.toISOString(),
                    } });
                } else if (request.requestType === 'extra_slots') {
                    const planVendor = await ensurePlanEntitlements();
                    const category = typeof requestedValue === 'string' ? requestedValue.trim() : '';
                    const quantity = Number.isInteger(purchase.quantity) && purchase.quantity! > 0 ? purchase.quantity! : 5;
                    if (category && !planVendor.allowedCategories.includes(category)) throw new ProductActionError('The selected category is no longer unlocked.');
                    if (category) {
                        const [categoryProducts, priorCapacityRequests] = await Promise.all([
                            tx.product.count({ where: { vendorId: vendor.vendorId, category } }),
                            tx.vendorUpgradeRequest.findMany({ where: { vendorId: vendor.vendorId, status: 'approved', requestType: { in: ['extra_category', 'extra_slots'] } }, select: { requestedValue: true } }),
                        ]);
                        const existingLimit = categorySlotLimitsFromRequests(priorCapacityRequests)[category] || 0;
                        const grantBaseline = Math.max(existingLimit, categoryProducts);
                        purchase.category_slot_limits = { ...(purchase.category_slot_limits || {}), [category]: grantBaseline + quantity };
                        purchase.category_slot_grants = { ...(purchase.category_slot_grants || {}), [category]: { baseline: grantBaseline, quantity } };
                        reviewedRequestedValue = JSON.stringify(purchase);
                    }
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: { maxProducts: (planVendor.maxProducts ?? 5) + quantity, updatedAt: now.toISOString() } });
                } else if (request.requestType === 'extra_image_views') {
                    const planVendor = await ensurePlanEntitlements();
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: { maxProductImages: (planVendor.maxProductImages ?? 3) + (purchase.quantity || 1), updatedAt: now.toISOString() } });
                } else if (request.requestType === 'both_listing_modes') {
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: { listingMode: 'both', updatedAt: now.toISOString() } });
                } else if (request.requestType === 'extra_category') {
                    vendor = await ensurePlanEntitlements();
                    const categories = new Set(vendor.allowedCategories || []);
                    const categoryBrands = { ...((vendor.categoryBrands || {}) as Record<string, string[]>) };
                    let categoriesToAdd: string[];
                    let categoryDetails: Record<string, { subcategory?: string; brand?: string }> = {};
                    try {
                        const parsedCategories = JSON.parse(requestedValue) as { categories?: unknown; details?: Record<string, { subcategory?: string; brand?: string }> };
                        categoriesToAdd = Array.isArray(parsedCategories.categories) ? parsedCategories.categories.map(item => String(item).trim()) : [];
                        categoryDetails = parsedCategories.details && typeof parsedCategories.details === 'object' ? parsedCategories.details : {};
                    } catch {
                        categoriesToAdd = [requestedValue]; // Older requests stored one plain category name.
                    }
                    const expectedCount = Number.isInteger(purchase.quantity) ? purchase.quantity! : 1;
                    if (!categoriesToAdd.length || categoriesToAdd.length !== expectedCount || new Set(categoriesToAdd).size !== categoriesToAdd.length)
                        throw new ProductActionError('This category package does not match the saved request. Ask the vendor to submit it again.');
                    if (categoriesToAdd.some(category => !(PRODUCT_MAIN_CATEGORIES as readonly string[]).includes(category) || categories.has(category)))
                        throw new ProductActionError('One or more requested categories are invalid or already unlocked.');
                    const [categoryProducts, priorCapacityRequests] = await Promise.all([
                        tx.product.findMany({ where: { vendorId: vendor.vendorId, category: { in: categoriesToAdd } }, select: { category: true } }),
                        tx.vendorUpgradeRequest.findMany({ where: { vendorId: vendor.vendorId, status: 'approved', requestType: { in: ['extra_category', 'extra_slots'] } }, select: { requestedValue: true } }),
                    ]);
                    const previousLimits = categorySlotLimitsFromRequests(priorCapacityRequests);
                    const productCounts = new Map<string, number>();
                    categoryProducts.forEach(product => productCounts.set(product.category, (productCounts.get(product.category) || 0) + 1));
                    const slotsPerCategory = Number.isInteger(purchase.categorySlotsPerCategory) && purchase.categorySlotsPerCategory! > 0 ? purchase.categorySlotsPerCategory! : 5;
                    const categorySlotLimits = { ...previousLimits };
                    const categorySlotGrants = { ...(purchase.category_slot_grants || {}) };
                    for (const category of categoriesToAdd) {
                        categories.add(category);
                        const baseline = productCounts.get(category) || 0;
                        const grantBaseline = Math.max(previousLimits[category] || 0, baseline);
                        categorySlotLimits[category] = grantBaseline + slotsPerCategory;
                        categorySlotGrants[category] = { baseline: grantBaseline, quantity: slotsPerCategory };
                        const requestedBrand = categoryDetails[category]?.brand?.trim();
                        const existingBrands = Array.isArray(categoryBrands[category]) ? categoryBrands[category] : [];
                        categoryBrands[category] = [...new Set([...existingBrands, requestedBrand || vendor.allowedBrands[0] || 'Unbranded'])];
                    }
                    const allowedBrands = [...new Set([...vendor.allowedBrands, ...Object.values(categoryBrands).flat()])];
                    purchase.categorySlotsPerCategory = slotsPerCategory;
                    purchase.category_slot_limits = categorySlotLimits;
                    purchase.category_slot_grants = categorySlotGrants;
                    reviewedRequestedValue = JSON.stringify(purchase);
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: { allowedCategories: [...categories], allowedBrands, categoryBrands, maxProducts: (vendor.maxProducts ?? 5) + slotsPerCategory * categoriesToAdd.length, updatedAt: now.toISOString() } });
                } else if (request.requestType === 'extra_brand') {
                    vendor = await ensurePlanEntitlements();
                    const parsed = JSON.parse(requestedValue) as { category: string; subcategory?: string; brand: string };
                    if (!(PRODUCT_MAIN_CATEGORIES as readonly string[]).includes(parsed.category) || (parsed.subcategory
                        ? !isValidProductCategoryPair(parsed.category, parsed.subcategory)
                        : !vendor.allowedCategories.includes(parsed.category))) throw new ProductActionError('The requested category or subcategory is no longer valid.');
                    if (!vendor.allowedCategories.includes(parsed.category)) throw new ProductActionError('This category is no longer unlocked. The vendor must request category access first.');
                    const brands = new Set(vendor.allowedBrands || []);
                    brands.add(parsed.brand.trim());
                    const categoryBrands = { ...((vendor.categoryBrands || {}) as Record<string, string[]>) };
                    categoryBrands[parsed.category] = [...new Set([...(Array.isArray(categoryBrands[parsed.category]) ? categoryBrands[parsed.category] : []), parsed.brand.trim()])];
                    await tx.vendor.update({ where: { vendorId: vendor.vendorId }, data: { allowedBrands: [...brands], categoryBrands, updatedAt: now.toISOString() } });
                } else if (request.requestType === 'featured_boost') {
                    const product = await tx.product.findFirst({ where: { id: requestedValue, vendorId: vendor.vendorId } });
                    if (!product) throw new ProductActionError('The selected product no longer exists.');
                    const activeUntil = product.featuredUntil && Date.parse(product.featuredUntil) > now.getTime() ? new Date(product.featuredUntil) : now;
                    activeUntil.setDate(activeUntil.getDate() + (purchase.durationDays || 7));
                    await tx.product.update({ where: { id: product.id }, data: { isFeatured: true, featuredUntil: activeUntil.toISOString() } });
                }
            }
            const updated = await tx.vendorUpgradeRequest.updateMany({ where: { id, status: 'pending' }, data: { requestedValue: approve ? reviewedRequestedValue : request.requestedValue, status: approve ? 'approved' : 'rejected', reviewedAt: now.toISOString(), reviewedBy: admin.email, adminNote: note || null } });
            if (updated.count !== 1) throw new ProductActionError('This request has already been reviewed. Refresh the list.');
        }, { isolationLevel: 'Serializable' });
    } catch (error) {
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        console.error('Could not review vendor add-on request:', error);
        return { success: false, error: 'Could not update the request. No approval was recorded.' };
    }
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    revalidatePath('/');
    return { success: true };
}

export async function createVendorProductRequestAction(formData: FormData) {
    const session = await requireVendor();
    const mainCategory = String(formData.get('main_category') || '').trim();
    const subcategory = normalizeSelectedProductSubcategory(
        String(formData.get('subcategory') || ''),
        String(formData.get('subcategory_custom') || ''),
    );
    const productName = String(formData.get('product_name') || '').trim();
    const productDescription = String(formData.get('product_description') || '').trim();
    const reason = String(formData.get('reason') || '').trim();
    if (!subcategory || !isValidProductCategoryPair(mainCategory, subcategory)) {
        return { success: false, error: 'Select a valid product category and subcategory.' };
    }
    if (!productName || productName.length > 150) {
        return { success: false, error: 'Product name is required and must be 150 characters or fewer.' };
    }
    if (!productDescription || productDescription.length > 5000) {
        return { success: false, error: 'Product description is required and must be 5,000 characters or fewer.' };
    }
    if (!reason || reason.length > 2000) {
        return { success: false, error: 'A reason is required and must be 2,000 characters or fewer.' };
    }

    const policy = await prisma.vendorProductPolicy.findUnique({ where: { vendorId: session.vendorId } });
    if (!policy) return { success: false, error: 'Your vendor account has no product upload policy. Contact an administrator.' };
    if (policy.initialProductPublishedAt === null) {
        return { success: false, error: 'Publish your first authorized product before requesting another product.' };
    }

    const requestId = await nextId('VPRQ', 4, 'vendorProductRequest');
    const imageFile = formData.get('product_image');
    let productImage: string | undefined;
    if (imageFile instanceof File && imageFile.size > 0) {
        if (imageFile.size > 500 * 1024) {
            return { success: false, error: 'The request image must be 500 KB or smaller.' };
        }
        const extension = path.extname(imageFile.name).toLowerCase();
        if (!new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']).has(extension)) {
            return { success: false, error: 'Use a JPG, JPEG, PNG, WEBP, GIF or AVIF product image.' };
        }
        const bytes = Buffer.from(await imageFile.arrayBuffer());
        if (!isValidProductImage(extension, bytes)) {
            return { success: false, error: 'The selected product image is not a valid image file.' };
        }
        productImage = await uploadStoreAsset(
            `${session.vendorId}/product-requests/${requestId}/proposal${extension}`,
            bytes,
            productImageContentType(extension),
        );
    }

    try {
        await prisma.$transaction(async tx => {
            const currentPolicy = await tx.vendorProductPolicy.findUnique({ where: { vendorId: session.vendorId } });
            if (!currentPolicy || currentPolicy.initialProductPublishedAt === null) {
                throw new ProductActionError('Publish your first authorized product before requesting another product.');
            }
            await tx.vendorProductRequest.create({
                data: {
                    requestId,
                    vendorId: session.vendorId,
                    mainCategory,
                    subcategory,
                    productName,
                    productDescription,
                    productImage,
                    reason,
                    status: 'pending',
                    createdAt: new Date().toISOString(),
                },
            });
        }, { isolationLevel: 'Serializable' });
    } catch (error) {
        if (productImage) await deleteStoreAsset(productImage);
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        throw error;
    }

    revalidatePath('/vendor/dashboard');
    revalidatePath('/admin');
    return { success: true, requestId };
}

export async function getVendorProductRequestsAction(): Promise<VendorProductRequest[]> {
    await requireAdmin();
    const requests = await prisma.vendorProductRequest.findMany({
        include: { vendor: true },
        orderBy: { createdAt: 'desc' },
    });
    return requests.map(request => ({
        ...toVendorProductRequest(request),
        vendor: {
            vendor_id: request.vendor.vendorId,
            business_name: request.vendor.businessName,
            owner_name: request.vendor.ownerName,
            email: request.vendor.email,
            status: request.vendor.status,
        },
    }));
}

export async function reviewVendorProductRequestAction(
    requestId: string,
    decision: 'approved' | 'rejected',
    comment = '',
) {
    const admin = await requireAdmin();
    const id = String(requestId || '').trim();
    const adminComment = String(comment || '').trim();
    if (!id) return { success: false, error: 'Select a vendor product request.' };
    if (decision !== 'approved' && decision !== 'rejected') {
        return { success: false, error: 'Choose approval or rejection.' };
    }
    if (decision === 'rejected' && !adminComment) {
        return { success: false, error: 'Add a comment explaining why this request was rejected.' };
    }
    if (adminComment.length > 2000) {
        return { success: false, error: 'The admin comment must be 2,000 characters or fewer.' };
    }
    const result = await prisma.vendorProductRequest.updateMany({
        where: { requestId: id, status: 'pending' },
        data: {
            status: decision,
            adminComment: decision === 'rejected' ? adminComment : null,
            reviewedBy: admin.email,
            reviewedAt: new Date().toISOString(),
        },
    });
    if (result.count !== 1) {
        return { success: false, error: 'This request was already reviewed or no longer exists.' };
    }
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true };
}

export async function createVendorFromRequestAction(requestId: string, approvedMainCategory?: string, approvedSubcategory?: string, accessDaysInput?: number, paymentAuthorized = false, approvedBrandInput?: string, accessRangeInput?: { start_date: string; end_date: string }) {
    const adminSession = await requireAdmin();
    const normalizedId = requestId.trim().toUpperCase().replace('-', '');
    if (!/^VREQ\d{4,}$/.test(normalizedId))
        return { success: false, error: 'Enter the exact application ID, for example VREQ0001.' };
    const requests = await readJson<VendorRegistrationRecord[]>('vendor_requests.json', []);
    const request = requests.find(r => String(r.request_id).toUpperCase().replace('-', '') === normalizedId);
    if (!request)
        return { success: false, error: 'Application ID not found.' };
    if (request.status !== 'pending')
        return { success: false, error: `This application is already ${request.status}.` };
    let accessDays = Number(accessDaysInput);
    let accessStartedAt: string;
    let accessExpiresAt: string;
    if (accessRangeInput) {
        const { start_date: startDate, end_date: endDate } = accessRangeInput;
        const isValidDate = (value: string) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const parsed = new Date(`${value}T00:00:00.000Z`);
            return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
        };
        if (!isValidDate(startDate) || !isValidDate(endDate)) return { success: false, error: 'Choose valid start and end dates.' };
        const startUtc = Date.parse(`${startDate}T00:00:00.000Z`);
        const endUtc = Date.parse(`${endDate}T00:00:00.000Z`);
        accessDays = Math.floor((endUtc - startUtc) / 86400000) + 1;
        if (accessDays < 1 || accessDays > 3650) return { success: false, error: 'Choose a date range from 1 to 3,650 days with the end date on or after the start date.' };
        accessStartedAt = new Date(`${startDate}T00:00:00+01:00`).toISOString();
        accessExpiresAt = new Date(`${endDate}T23:59:59.999+01:00`).toISOString();
    } else {
        if (!Number.isInteger(accessDays) || accessDays < 1 || accessDays > 3650)
            return { success: false, error: 'Assign an access period from 1 to 3,650 days.' };
        const start = new Date();
        accessStartedAt = start.toISOString();
        accessExpiresAt = new Date(start.getTime() + accessDays * 86400000).toISOString();
    }
    if (request.payment_required && !paymentAuthorized)
        return { success: false, error: 'Confirm the uploaded payment receipt before approving this application.' };
    const mainCategory = String(approvedMainCategory ?? request.product_main_category ?? '').trim();
    const subcategory = String(approvedSubcategory ?? request.product_subcategory ?? '').trim();
    const approvedBrand = String(approvedBrandInput ?? '').trim().replace(/\s+/g, ' ') || String(request.requested_brand || '').trim().replace(/\s+/g, ' ') || 'Unbranded';
    if (!isValidProductCategoryPair(mainCategory, subcategory)) {
        return { success: false, error: 'The application has an invalid product category selection. Ask the vendor to update their application.' };
    }
    if (!approvedBrand || approvedBrand.length > 80) return { success: false, error: 'Enter a valid brand name (or use “Unbranded”).' };
    const email = String(request.email).trim().toLowerCase();
    const emailEnabled = await areEmailNotificationsEnabled();
    const vendors = await readJson<VendorRegistrationRecord[]>('vendors.json', []);
    const existingVendor = vendors.find(v => String(v.email || '').trim().toLowerCase() === email);
    const vendorId = existingVendor?.vendor_id || await nextId('VEN', 4, 'vendor');
    let supabaseUid = String(request.supabase_uid || '');
    let sendRecoverySetupEmail = Boolean(supabaseUid);
    const adminSupabase = createSupabaseAdminClient();
    if (!supabaseUid) {
        try {
            supabaseUid = await findSupabaseUserIdByEmail(email) || '';
            sendRecoverySetupEmail = Boolean(supabaseUid);
        } catch (error) {
            console.error('Could not look up the vendor Auth user:', error instanceof Error ? error.message : error);
            return { success: false, error: 'Could not check the vendor login account. Try again later.' };
        }
        if (!supabaseUid && !emailEnabled) {
            const { data, error } = await adminSupabase.auth.admin.createUser({ email, email_confirm: true, user_metadata: { username: request.username || '' } });
            if (error || !data.user) return { success: false, error: 'Could not prepare the vendor account for activation. Try again.' };
            supabaseUid = data.user.id;
        } else if (!supabaseUid) {
            const { data: invitation, error: invitationError } = await adminSupabase.auth.admin.inviteUserByEmail(
                email,
                { redirectTo: getAuthCallbackUrl('/vendor/setup') },
            );
            if (invitationError || !invitation.user) {
                console.error('Vendor Auth invitation failed:', {
                    code: invitationError?.code,
                    status: invitationError?.status,
                    message: invitationError?.message,
                });
                return { success: false, error: 'Could not send the vendor setup email. The application is still saved; check Supabase Auth email delivery and try approval again.' };
            }
            supabaseUid = invitation.user.id;
        }
    }
    if (sendRecoverySetupEmail && emailEnabled) {
        try {
            const supabase = await createSupabaseServerClient();
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: getAuthCallbackUrl('/vendor/setup'),
            });
            if (error) throw error;
        } catch (error) {
            console.error('Could not send a fresh vendor setup email during approval:', error instanceof Error ? error.message : error);
            return { success: false, error: 'Could not send a fresh vendor setup email. The application is still pending; try approval again.' };
        }
    }

    const { error: roleError } = await adminSupabase.auth.admin.updateUserById(supabaseUid, {
        app_metadata: { role: 'vendor', vendor_id: vendorId },
        email_confirm: true,
    });
    if (roleError) {
        console.error('Vendor Auth role assignment failed:', roleError.message);
        return { success: false, error: 'Could not activate the vendor account. Try again later.' };
    }

    const now = new Date().toISOString();
    const pricing = await readVendorPricing();
    const planMatch = (Object.entries(pricing.plans) as [VendorPlanKey, typeof pricing.plans[VendorPlanKey]][]).find(([, plan]) => plan.enabled && plan.duration_days === accessDays);
    const allowedCategories = [...new Set([...(Array.isArray(existingVendor?.allowed_categories) ? existingVendor.allowed_categories : []), mainCategory])];
    const allowedBrands = [...new Set([...(Array.isArray(existingVendor?.allowed_brands) ? existingVendor.allowed_brands : []), approvedBrand])];
    const categoryBrands = { ...(existingVendor?.category_brands && typeof existingVendor.category_brands === 'object' ? existingVendor.category_brands : {}) } as Record<string, string[]>;
    categoryBrands[mainCategory] = [...new Set([...(Array.isArray(categoryBrands[mainCategory]) ? categoryBrands[mainCategory] : []), approvedBrand])];
    const vendor = { ...existingVendor, vendor_id: vendorId, username: request.username || '', business_name: request.business_name, owner_name: request.owner_name, email, whatsapp_number: request.whatsapp_number, business_address: request.business_address, business_category: mainCategory, business_description: request.business_description, logo: request.logo || existingVendor?.logo || '', status: 'approved', listing_mode: 'both', access_days: accessDays, access_expires_at: accessExpiresAt, payment_authorized_at: request.payment_required ? now : undefined, payment_authorized_by: request.payment_required ? adminSession.email : undefined, max_products: existingVendor?.max_products ?? planMatch?.[1].max_products ?? 5, max_product_images: existingVendor?.max_product_images ?? planMatch?.[1].max_product_images ?? 3, allowed_categories: allowedCategories, allowed_brands: allowedBrands, category_brands: categoryBrands, subscription_status: 'active', subscription_plan: planMatch?.[0], subscription_started_at: accessStartedAt, subscription_expires_at: accessExpiresAt, created_at: existingVendor?.created_at || now, updated_at: now };
    try {
        await prisma.$transaction(async tx => {
            const claimedRequest = await tx.vendorRequest.updateMany({
                where: { requestId: request.request_id, status: 'pending' },
                data: {
                    status: 'approved',
                    vendorId,
                    approvedAt: now,
                    paymentStatus: request.payment_required ? 'authorized' : 'not_required',
                    accessDays,
                    businessCategory: mainCategory,
                    productMainCategory: mainCategory,
                    productSubcategory: subcategory,
                    requestedBrand: approvedBrand,
                },
            });
            if (claimedRequest.count !== 1) {
                throw new ProductActionError('This application was already reviewed or no longer exists.');
            }
            const databaseVendor = await tx.vendor.findUnique({ where: { vendorId } });
            const vendorData = {
                vendorId,
                sortOrder: databaseVendor?.sortOrder ?? vendors.length,
                businessName: String(vendor.business_name || ''),
                ownerName: String(vendor.owner_name || ''),
                email: vendor.email,
                whatsappNumber: String(vendor.whatsapp_number || ''),
                businessAddress: String(vendor.business_address || ''),
                businessCategory: vendor.business_category,
                businessDescription: String(vendor.business_description || ''),
                logo: vendor.logo,
                status: vendor.status,
                username: vendor.username,
                createdAt: vendor.created_at,
                updatedAt: now,
                accessDays: vendor.access_days,
                accessExpiresAt: vendor.access_expires_at,
                paymentAuthorizedAt: vendor.payment_authorized_at ?? null,
                paymentAuthorizedBy: vendor.payment_authorized_by ?? null,
                maxProducts: vendor.max_products,
                maxProductImages: vendor.max_product_images,
                subscriptionPlan: vendor.subscription_plan,
                subscriptionStartedAt: vendor.subscription_started_at,
                allowedCategories: vendor.allowed_categories,
                allowedBrands: vendor.allowed_brands,
                categoryBrands: vendor.category_brands,
                subscriptionStatus: vendor.subscription_status,
                subscriptionExpiresAt: vendor.subscription_expires_at,
            };
            await tx.vendor.upsert({
                where: { vendorId },
                create: vendorData,
                update: vendorData,
            });
            const existingPolicy = await tx.vendorProductPolicy.findUnique({ where: { vendorId } });
            if (!existingPolicy) {
                const existingProducts = await tx.product.findMany({
                    where: { vendorId },
                    orderBy: { sortOrder: 'asc' },
                    select: { id: true },
                    take: 1,
                });
                await tx.vendorProductPolicy.create({
                    data: {
                        vendorId,
                        mainCategory,
                        subcategory,
                        initialProductId: existingProducts[0]?.id || null,
                        initialProductPublishedAt: existingProducts.length ? now : null,
                        createdAt: now,
                    },
                });
            } else if (existingPolicy.initialProductPublishedAt === null &&
                await tx.product.count({ where: { vendorId } }) === 0) {
                await tx.vendorProductPolicy.update({
                    where: { vendorId },
                    data: { mainCategory, subcategory },
                });
            }
        }, { isolationLevel: 'Serializable' });
    } catch (error) {
        if (error instanceof ProductActionError) return { success: false, error: error.message };
        throw error;
    }
    revalidatePath('/admin');
    revalidatePath('/vendor/login');
    return { success: true, vendor };
}
export async function approveVendorRequestAction(requestId: string, mainCategory?: string, subcategory?: string, accessDays?: number, paymentAuthorized = false, brand?: string, range?: { start_date: string; end_date: string }) { return createVendorFromRequestAction(requestId, mainCategory, subcategory, accessDays, paymentAuthorized, brand, range); }

export async function resendVendorSetupEmailAction(requestId: string) {
    await requireAdmin();
    if (!await areEmailNotificationsEnabled()) return { success: false, error: 'Email notifications are disabled. Enable them before sending a setup email.' };
    const normalizedId = requestId.trim().toUpperCase().replace('-', '');
    if (!/^VREQ\d{4,}$/.test(normalizedId))
        return { success: false, error: 'Enter the exact application ID, for example VREQ0001.' };

    const requests = await readJson<VendorRegistrationRecord[]>('vendor_requests.json', []);
    const request = requests.find(item => String(item.request_id || '').toUpperCase().replace('-', '') === normalizedId);
    if (!request || request.status === 'rejected')
        return { success: false, error: 'An eligible vendor application was not found.' };

    const email = String(request.email || '').trim().toLowerCase();
    if (!validEmail(email))
        return { success: false, error: 'This application does not have a valid email address.' };

    try {
        const redirectTo = getAuthCallbackUrl('/vendor/setup');
        let supabaseUid = String(request.supabase_uid || '') || await findSupabaseUserIdByEmail(email) || '';
        if (supabaseUid) {
            const supabase = await createSupabaseServerClient();
            const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) throw error;
        } else {
            const admin = createSupabaseAdminClient();
            const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
                redirectTo,
                data: { username: String(request.username || '') },
            });
            if (error || !data.user) throw error || new Error('Supabase returned no invited user.');
            supabaseUid = data.user.id;
        }

        if (supabaseUid !== String(request.supabase_uid || '')) {
            await updateJson<VendorRegistrationRecord[]>('vendor_requests.json', current => current.map(item =>
                item.request_id === request.request_id ? { ...item, supabase_uid: supabaseUid } : item), []);
        }
        revalidatePath('/admin');
        return { success: true };
    } catch (error) {
        console.error('Could not resend vendor setup email:', error instanceof Error ? error.message : error);
        return { success: false, error: 'Could not send the setup email. Check Supabase Auth email delivery and try again shortly.' };
    }
}

/** Admin-only fallback: issue a one-time app token; GET previews cannot consume it. */
export async function generateVendorWhatsAppSetupLinkAction(requestId: string) {
    await requireAdmin();
    const normalizedId = requestId.trim().toUpperCase().replace('-', '');
    if (!/^VREQ\d{4,}$/.test(normalizedId))
        return { success: false as const, error: 'Enter the exact application ID, for example VREQ0001.' };

    const request = await prisma.vendorRequest.findUnique({ where: { requestId: normalizedId } });
    if (!request || !['pending', 'approved'].includes(request.status))
        return { success: false as const, error: 'Only a pending or approved vendor application can receive this setup link.' };
    if (!validEmail(request.email))
        return { success: false as const, error: 'This application does not have a valid email address.' };

    try {
        // Keep the bearer token in the fragment so link preview bots and HTTP logs never receive it.
        return { success: true as const, setupLink: await issueVendorSetupLink(request.requestId) };
    } catch (error) {
        console.error('Could not generate vendor WhatsApp setup link:', error instanceof Error ? error.message : error);
        return { success: false as const, error: 'Could not generate a one-time setup link. Try again.' };
    }
}

/** Record a vendor's request for an administrator-authorized WhatsApp setup link. */
export async function requestVendorWhatsAppSetupLinkAction(requestIdInput: string, emailInput: string) {
    const requestId = String(requestIdInput || '').trim().toUpperCase().replace(/-/g, '');
    const email = String(emailInput || '').trim().toLowerCase();
    if (!/^VREQ\d{4,}$/.test(requestId) || !validEmail(email)) {
        return { success: false as const, error: 'Enter the application ID and email address used on the application.' };
    }

    const request = await prisma.vendorRequest.findUnique({ where: { requestId } });
    if (!request || request.status !== 'pending' || request.email.trim().toLowerCase() !== email) {
        return { success: false as const, error: 'We could not match those details to a pending application. Check the application ID and email.' };
    }

    const now = new Date();
    const lastRequest = request.setupLinkRequestedAt ? new Date(request.setupLinkRequestedAt) : null;
    const cooldownMs = 15 * 60 * 1000;
    if (!lastRequest || Number.isNaN(lastRequest.getTime()) || now.getTime() - lastRequest.getTime() >= cooldownMs) {
        await prisma.vendorRequest.update({ where: { requestId }, data: { setupLinkRequestedAt: now.toISOString() } });
    }

    let whatsappUrl: string | undefined;
    try {
        const settings = await readJson<{ admin_whatsapp?: string }>('site_settings.json', { admin_whatsapp: '' });
        const adminWhatsApp = String(settings.admin_whatsapp || process.env.FUSSION_ADMIN_WHATSAPP || '').replace(/\D/g, '');
        if (adminWhatsApp.length >= 10 && adminWhatsApp.length <= 15) {
            const message = [
                'Vendor account setup link request',
                `Application: ${request.requestId}`,
                `Business: ${request.businessName}`,
                `Applicant: ${request.ownerName}`,
                `Email: ${request.email}`,
                `Vendor WhatsApp: ${request.whatsappNumber}`,
                '',
                'Please verify my application and, if eligible, generate the one-time WhatsApp setup link in the Admin dashboard. I could not use the setup email link.',
            ].join('\n');
            whatsappUrl = `https://wa.me/${adminWhatsApp}?text=${encodeURIComponent(message)}`;
        }
    } catch (error) {
        console.error('Could not load admin WhatsApp settings for setup request:', error);
    }
    revalidatePath('/admin');
    return { success: true as const, whatsappUrl };
}

const vendorSetupTokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function getVendorWhatsAppSetupInfoAction(tokenInput: string) {
    const token = tokenInput.trim();
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return { success: false as const };
    const now = new Date().toISOString();
    const request = await prisma.vendorRequest.findFirst({ where: {
        setupTokenHash: vendorSetupTokenHash(token),
        status: { in: ['pending', 'approved'] },
        setupTokenUsedAt: null,
        OR: [{ setupTokenExpiresAt: null }, { setupTokenExpiresAt: { gt: now } }],
    } });
    if (!request) return { success: false as const };
    return { success: true as const, email: request.email, ownerName: request.ownerName };
}

export async function completeVendorWhatsAppSetupAction(tokenInput: string, password: string, confirmation: string) {
    const token = tokenInput.trim();
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return { success: false as const, error: 'This setup link is invalid or expired. Ask the administrator for a new one.' };
    const passwordError = getPasswordPolicyError(password);
    if (passwordError) return { success: false as const, error: passwordError };
    if (password !== confirmation) return { success: false as const, error: 'Passwords do not match.' };
    const breachStatus = await checkPasswordAgainstBreaches(password);
    if (breachStatus === 'breached') return { success: false as const, error: 'This password appears in known data breaches. Choose a different password.' };
    if (breachStatus === 'unavailable') return { success: false as const, error: 'Could not check the password safely. Try again shortly; the link has not been used.' };

    const hash = vendorSetupTokenHash(token);
    const now = new Date().toISOString();
    const activeToken = {
        OR: [{ setupTokenExpiresAt: null }, { setupTokenExpiresAt: { gt: now } }],
    };
    const request = await prisma.vendorRequest.findFirst({ where: {
        setupTokenHash: hash,
        status: { in: ['pending', 'approved'] },
        setupTokenUsedAt: null,
        ...activeToken,
    } });
    if (!request) return { success: false as const, error: 'This setup link was already used or replaced. Ask the administrator for a new one.' };

    const claimed = await prisma.vendorRequest.updateMany({
        where: {
            requestId: request.requestId,
            setupTokenHash: hash,
            status: { in: ['pending', 'approved'] },
            setupTokenUsedAt: null,
            ...activeToken,
        },
        data: { setupTokenUsedAt: now },
    });
    if (claimed.count !== 1) return { success: false as const, error: 'This setup link was already used or replaced. Ask the administrator for a new one.' };

    try {
        const admin = createSupabaseAdminClient();
        let userId = request.supabaseUid || await findSupabaseUserIdByEmail(request.email) || '';
        if (userId) {
            const { data, error: lookupError } = await admin.auth.admin.getUserById(userId);
            if (lookupError || !data.user || data.user.email?.toLowerCase() !== request.email.toLowerCase())
                throw new Error('The application Auth account does not match its email address.');
            const isApprovedVendor = request.status === 'approved' &&
                data.user.app_metadata?.role === 'vendor' &&
                data.user.app_metadata?.vendor_id === request.vendorId;
            if (data.user.app_metadata?.role && !isApprovedVendor)
                throw new Error('This email already belongs to an active or privileged account.');
            const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: request.status === 'approved' });
            if (error) throw error;
        } else {
            const { data, error } = await admin.auth.admin.createUser({
                email: request.email,
                password,
                email_confirm: request.status === 'approved',
                user_metadata: { username: request.username },
            });
            if (error || !data.user) throw error || new Error('Supabase did not create the vendor account.');
            userId = data.user.id;
        }

        await prisma.vendorRequest.updateMany({
            where: { requestId: request.requestId, setupTokenHash: hash, setupTokenUsedAt: now },
            data: { supabaseUid: userId },
        });
        return { success: true as const };
    } catch (error) {
        console.error('Could not complete one-time vendor setup:', error instanceof Error ? error.message : error);
        await prisma.vendorRequest.updateMany({
            where: { requestId: request.requestId, setupTokenHash: hash, setupTokenUsedAt: now },
            data: { setupTokenUsedAt: null },
        }).catch(resetError => console.error('Could not release vendor setup link after failure:', resetError));
        return { success: false as const, error: 'Could not finish account setup. This link is still available; try again or ask the administrator to resend it.' };
    }
}

export async function rejectVendorRequestAction(requestId: string) {
    await requireAdmin();
    const normalizedId = requestId.trim().toUpperCase().replace('-', '');
    if (!/^VREQ\d{4,}$/.test(normalizedId))
        return { success: false, error: 'Enter the exact application ID, for example VREQ0001.' };
    const request = (await readJson<VendorRegistrationRecord[]>('vendor_requests.json', [])).find(r => String(r.request_id).toUpperCase().replace('-', '') === normalizedId);
    if (!request)
        return { success: false, error: 'Application ID not found.' };
    const rejectionId = await nextId('REJ', 4, 'vendorRequestRejection');
    const rejected = await prisma.vendorRequest.updateMany({
        where: { requestId: request.request_id, status: 'pending' },
        data: { status: 'rejected', rejectedAt: new Date().toISOString(), rejectionId },
    });
    if (rejected.count !== 1)
        return { success: false, error: `This application is already reviewed.` };
    revalidatePath('/admin');
    return { success: true };
}
export async function updateVendorStatusAction(vendorId: string, status: 'approved' | 'suspended' | 'active') {
    await requireAdmin();
    let found = false;
    await updateJson<VendorRegistrationRecord[]>('vendors.json', vendors => {
        found = vendors.some(vendor => vendor.vendor_id === vendorId);
        return vendors.map(vendor => vendor.vendor_id === vendorId ? { ...vendor, status } : vendor);
    }, []);
    return found ? { success: true } : { success: false, error: 'Vendor not found' };
}

function getVendorVerificationReplacementState(request: VendorVerificationReplacementState) {
    return {
        status: request.verificationReplacementStatus,
        reason: request.verificationReplacementReason,
        adminNote: request.verificationReplacementAdminNote,
        requestedAt: request.verificationReplacementRequestedAt,
        requestedBy: request.verificationReplacementRequestedBy,
        submittedAt: request.verificationReplacementSubmittedAt,
        documentType: request.verificationReplacementDocType,
    };
}

export async function getAdminVendorVerificationReplacementStatusAction(vendorId: string) {
    await requireAdmin();
    const id = String(vendorId || '').trim();
    if (!id) return null;
    const request = await prisma.vendorRequest.findFirst({
        where: { vendorId: id, status: 'approved' },
        orderBy: { createdAt: 'desc' },
        select: {
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    });
    return request ? {
        ...getVendorVerificationReplacementState(request),
        cleanupPending: Boolean(request.verificationReplacementPath && request.verificationReplacementStatus !== 'submitted'),
    } : null;
}

export async function requestApprovedVendorDocumentReplacementAction(vendorId: string) {
    const admin = await requireAdmin();
    const id = String(vendorId || '').trim();
    if (!id) return { success: false as const, error: 'Choose a vendor.' };
    const request = await prisma.vendorRequest.findFirst({
        where: { vendorId: id, status: 'approved' },
        orderBy: { createdAt: 'desc' },
        select: {
            requestId: true,
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    });
    if (!request) return { success: false as const, error: 'No approved verification application was found for this vendor.' };

    const now = new Date().toISOString();
    const transition = requestVendorVerificationReplacement(
        request,
        'Please upload the correct CAC or NIN verification document.',
        now,
        admin.email,
    );
    if (!transition.success) return transition;

    const updated = await prisma.vendorRequest.updateMany({
        where: {
            requestId: request.requestId,
            status: 'approved',
            verificationReplacementStatus: request.verificationReplacementStatus,
            verificationReplacementPath: request.verificationReplacementPath,
        },
        data: transition.update,
    });
    if (updated.count !== 1) return { success: false as const, error: 'The application changed. Refresh and try again.' };
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true as const };
}

export async function getVendorVerificationReplacementQueueAction() {
    await requireAdmin();
    const requests = await prisma.vendorRequest.findMany({
        where: {
            status: 'approved',
            OR: [
                { verificationReplacementStatus: 'submitted' },
                { verificationReplacementPath: { not: '' } },
            ],
        },
        orderBy: { verificationReplacementSubmittedAt: 'asc' },
        select: {
            requestId: true,
            vendorId: true,
            businessName: true,
            email: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    });
    return Promise.all(requests.map(async request => ({
        requestId: request.requestId,
        vendorId: request.vendorId || '',
        businessName: request.businessName,
        email: request.email,
        currentDocumentType: request.verificationDocType,
        status: request.verificationReplacementStatus,
        reason: request.verificationReplacementReason,
        documentType: request.verificationReplacementDocType,
        requestedAt: request.verificationReplacementRequestedAt,
        requestedBy: request.verificationReplacementRequestedBy,
        submittedAt: request.verificationReplacementSubmittedAt,
        adminNote: request.verificationReplacementAdminNote,
        documentUrl: request.verificationReplacementStatus === 'submitted' && request.verificationReplacementPath
            ? await createVendorVerificationSignedUrl(request.verificationReplacementPath)
            : '',
    })));
}

export async function approveVendorVerificationReplacementAction(requestId: string) {
    await requireAdmin();
    const id = String(requestId || '').trim();
    const request = id ? await prisma.vendorRequest.findUnique({
        where: { requestId: id },
        select: {
            requestId: true,
            status: true,
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    }) : null;
    if (!request || request.status !== 'approved') return { success: false as const, error: 'Approved vendor application not found.' };

    const now = new Date().toISOString();
    const transition = approveVendorVerificationReplacement(request, now);
    if (!transition.success) return transition;
    const previousPath = request.verificationDocPath;
    const updated = await prisma.vendorRequest.updateMany({
        where: {
            requestId: id,
            status: 'approved',
            verificationReplacementStatus: 'submitted',
            verificationReplacementPath: request.verificationReplacementPath,
        },
        data: transition.update,
    });
    if (updated.count !== 1) return { success: false as const, error: 'This replacement was already reviewed. Refresh the queue.' };

    let warning: string | undefined;
    if (previousPath) {
        try {
            await deleteVendorVerificationFile(previousPath);
            await prisma.vendorRequest.updateMany({
                where: {
                    requestId: id,
                    status: 'approved',
                    verificationReplacementStatus: 'approved',
                    verificationReplacementPath: previousPath,
                },
                data: { verificationReplacementPath: '' },
            });
        } catch (error) {
            console.error('The replacement was approved, but the previous private document could not be removed:', error);
            warning = 'The new document is active, but the previous private file still needs cleanup. Retry from the replacement queue.';
        }
    }

    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true as const, warning };
}

export async function requestAnotherVendorVerificationUploadAction(requestId: string, reason: string) {
    await requireAdmin();
    const id = String(requestId || '').trim();
    const note = String(reason || '').trim();
    if (note.length < 3 || note.length > 1000) return { success: false as const, error: 'Provide a reason between 3 and 1,000 characters.' };

    const request = id ? await prisma.vendorRequest.findUnique({
        where: { requestId: id },
        select: {
            requestId: true,
            status: true,
            verificationDocPath: true,
            verificationDocType: true,
            verificationReplacementStatus: true,
            verificationReplacementReason: true,
            verificationReplacementPath: true,
            verificationReplacementDocType: true,
            verificationReplacementRequestedAt: true,
            verificationReplacementRequestedBy: true,
            verificationReplacementSubmittedAt: true,
            verificationReplacementReviewedAt: true,
            verificationReplacementAdminNote: true,
        },
    }) : null;
    if (!request || request.status !== 'approved') return { success: false as const, error: 'Approved vendor application not found.' };

    const now = new Date().toISOString();
    const transition = requestAnotherVendorVerificationUpload(request, note, now);
    if (!transition.success) return transition;
    const submittedPath = request.verificationReplacementPath;
    const updated = await prisma.vendorRequest.updateMany({
        where: {
            requestId: id,
            status: 'approved',
            verificationReplacementStatus: 'submitted',
            verificationReplacementPath: submittedPath,
        },
        data: transition.update,
    });
    if (updated.count !== 1) return { success: false as const, error: 'This replacement was already reviewed. Refresh the queue.' };

    let warning: string | undefined;
    try {
        await deleteVendorVerificationFile(submittedPath);
        await prisma.vendorRequest.updateMany({
            where: {
                requestId: id,
                status: 'approved',
                verificationReplacementStatus: 'required',
                verificationReplacementPath: submittedPath,
            },
            data: { verificationReplacementPath: '' },
        });
    } catch (error) {
        console.error('Could not remove a returned vendor verification document:', error);
        warning = 'The vendor can retry, but the previous private upload still needs cleanup.';
    }

    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    return { success: true as const, warning };
}

export async function cleanupVendorVerificationReplacementAction(requestId: string) {
    await requireAdmin();
    const id = String(requestId || '').trim();
    const request = id ? await prisma.vendorRequest.findUnique({
        where: { requestId: id },
        select: { status: true, verificationReplacementStatus: true, verificationReplacementPath: true },
    }) : null;
    if (!request || request.status !== 'approved') return { success: false as const, error: 'Approved vendor application not found.' };
    if (!request.verificationReplacementPath) return { success: true as const };
    if (request.verificationReplacementStatus === 'submitted') {
        return { success: false as const, error: 'A submitted replacement must be reviewed before its private file can be removed.' };
    }

    await deleteVendorVerificationFile(request.verificationReplacementPath);
    await prisma.vendorRequest.updateMany({
        where: {
            requestId: id,
            status: 'approved',
            verificationReplacementPath: request.verificationReplacementPath,
        },
        data: { verificationReplacementPath: '', verificationReplacementDocType: '' },
    });
    revalidatePath('/admin');
    return { success: true as const };
}

export async function extendVendorAccessAction(vendorId: string, daysInput: number) {
    await requireAdmin();
    const days = Number(daysInput);
    if (!Number.isInteger(days) || days < 1 || days > 3650) return { success: false, error: 'Add between 1 and 3,650 days.' };
    let updatedVendor: VendorRegistrationRecord | undefined;
    await updateJson<VendorRegistrationRecord[]>('vendors.json', current => current.map(vendor => {
        if (vendor.vendor_id !== vendorId) return vendor;
        const now = Date.now();
        const previousExpiry = Date.parse(String(vendor.access_expires_at || ''));
        const base = Number.isFinite(previousExpiry) && previousExpiry > now ? previousExpiry : now;
        const expiresAt = new Date(base + days * 24 * 60 * 60 * 1000).toISOString();
        updatedVendor = { ...vendor, status: 'approved', access_days: Number(vendor.access_days || 0) + days, access_expires_at: expiresAt, subscription_status: 'active', subscription_started_at: vendor.subscription_started_at || new Date(now).toISOString(), subscription_expires_at: expiresAt };
        return updatedVendor;
    }), []);
    if (!updatedVendor) return { success: false, error: 'Vendor not found.' };
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    revalidatePath(`/vendor/${vendorId}`);
    return { success: true, vendor: updatedVendor };
}
export async function deleteVendorAction(vendorId: string) {
    await requireAdmin();
    const id = String(vendorId || '').trim();
    if (!id) return { success: false, error: 'Choose a vendor to delete.' };
    const vendors = await readJson<VendorRegistrationRecord[]>('vendors.json', []);
    const vendor = vendors.find(item => item.vendor_id === id);
    if (!vendor) return { success: false, error: 'Vendor not found.' };

    const supabase = createSupabaseAdminClient();
    let authUserId: string | undefined;
    const normalizedVendorEmail = String(vendor.email || '').trim().toLowerCase();
    for (let page = 1; ; page++) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) return { success: false, error: 'Could not verify the vendor login account.' };
        const account = data.users.find(user =>
            (user.app_metadata?.role === 'vendor' && user.app_metadata?.vendor_id === id) ||
            (user.email?.trim().toLowerCase() === normalizedVendorEmail &&
                user.app_metadata?.role !== 'admin' &&
                (!user.app_metadata?.vendor_id || user.app_metadata.vendor_id === id))
        );
        if (account) { authUserId = account.id; break; }
        if (data.users.length < 1000) break;
    }
    const [products, applications, accessRequests, upgradeRequests] = await Promise.all([
        prisma.product.findMany({ where: { vendorId: id }, select: { id: true, images: true } }),
        prisma.vendorRequest.findMany({ where: { OR: [{ vendorId: id }, ...(normalizedVendorEmail ? [{ email: { equals: normalizedVendorEmail, mode: 'insensitive' as const } }] : []), ...(authUserId ? [{ supabaseUid: authUserId }] : [])] }, select: { logo: true, verificationDocPath: true, verificationReplacementPath: true, paymentReceiptPath: true } }),
        prisma.vendorProductRequest.findMany({ where: { vendorId: id }, select: { productImage: true } }),
        prisma.vendorUpgradeRequest.findMany({ where: { vendorId: id }, select: { receiptUrl: true } }),
    ]);
    const productIds = products.map(product => product.id);
    try {
        await prisma.$transaction(async tx => {
            await tx.product.deleteMany({ where: { vendorId: id } });
            if (productIds.length) {
                await tx.productLike.deleteMany({ where: { productId: { in: productIds } } });
                await tx.productFeedback.deleteMany({ where: { productId: { in: productIds } } });
                await tx.analyticsEvent.deleteMany({ where: { productId: { in: productIds } } });
            }
            await tx.analyticsEvent.deleteMany({ where: { vendorId: id } });
            await tx.vendorRequest.deleteMany({
                where: {
                    OR: [
                        { vendorId: id },
                        ...(normalizedVendorEmail ? [{ email: { equals: normalizedVendorEmail, mode: 'insensitive' as const } }] : []),
                        ...(authUserId ? [{ supabaseUid: authUserId }] : []),
                    ],
                },
            });
            // Product access, paid upgrade requests, and subscription fields are tied to this
            // vendor row; the related request tables cascade when the vendor is deleted.
            await tx.vendor.delete({ where: { vendorId: id } });
        });
    } catch (error) {
        console.error('Could not delete vendor records:', error);
        return { success: false, error: 'Could not remove the vendor records. Refresh and try again.' };
    }
    const cleanup = await Promise.allSettled([
        ...products.flatMap(product => product.images.map(image => { const path = getStoreAssetPathFromUrl(image); return path ? deleteStoreAssetIfUnused(path) : Promise.resolve(false); })),
        ...applications.flatMap(application => [
            ...(application.logo ? [deleteStoreAssetIfUnused(application.logo)] : []),
            ...(application.verificationDocPath ? [deleteVendorVerificationFile(application.verificationDocPath)] : []),
            ...(application.verificationReplacementPath ? [deleteVendorVerificationFile(application.verificationReplacementPath)] : []),
            ...(application.paymentReceiptPath ? [deleteVendorVerificationFile(application.paymentReceiptPath)] : []),
        ]),
        ...accessRequests.flatMap(request => { const path = request.productImage ? getStoreAssetPathFromUrl(request.productImage) : undefined; return path ? [deleteStoreAssetIfUnused(path)] : []; }),
        ...upgradeRequests.flatMap(request => request.receiptUrl ? [deleteStoreAssetIfUnused(request.receiptUrl)] : []),
        ...(vendor.logo ? [deleteStoreAssetIfUnused(vendor.logo)] : []),
    ]);
    let authCleanupWarning: string | undefined;
    if (authUserId) {
        const { error } = await supabase.auth.admin.deleteUser(authUserId);
        if (error) authCleanupWarning = 'Vendor data was removed, but Supabase Auth could not remove the login account. Retry account cleanup in Supabase Auth.';
    }
    const storageCleanupWarning = cleanup.some(result => result.status === 'rejected')
        ? 'Vendor data was removed, but one or more stored files could not be deleted.'
        : undefined;
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/vendor/dashboard');
    revalidatePath(`/vendor/${id}`);
    return { success: true, warning: [authCleanupWarning, storageCleanupWarning].filter(Boolean).join(' ') || undefined };
}
export async function registerVendorAction(data: FormData) {
    const cleanEmailInput = (value: FormDataEntryValue | null) => String(value || '').replace(/\s+/g, '').replace(/@gmail\.com$/i, '').replace(/@.*$/, '').toLowerCase();
    const emailUsername = cleanEmailInput(data.get('email_username'));
    const email = `${emailUsername}@gmail.com`;
    const username = String(data.get('username') || '').trim();
    const businessName = String(data.get('business_name') || '').trim();
    const ownerName = String(data.get('owner_name') || '').trim();
    const bankAccountName = String(data.get('bank_account_name') || '').trim().replace(/\s+/g, ' ');
    const socialMediaUrl = String(data.get('social_media_url') || '').trim();
    const whatsappNumber = normalizeWhatsAppNumber(data.get('whatsapp_number'));
    const businessAddress = String(data.get('business_address') || '').trim();
    const businessDescription = String(data.get('business_description') || '').trim();
    const productMainCategory = String(data.get('product_main_category') || '').trim();
    const listingMode = 'both';
    const requestedBrand = String(data.get('requested_brand') || '').trim().replace(/\s+/g, ' ');
    const productSubcategory = normalizeSelectedProductSubcategory(
        String(data.get('product_subcategory') || ''),
        String(data.get('product_subcategory_custom') || ''),
    );
    const confirmationEmailUsername = cleanEmailInput(data.get('confirm_email_username'));
    const marketplaceConsentAccepted = data.get('marketplace_consent') === 'accepted';
    const logoFile = data.get('business_logo');
    let logoBytes: Buffer | undefined;
    let logoExtension = '';
    const verificationDocType = String(data.get('verification_doc_type') || '').trim().toUpperCase();
    if (!/^[a-z0-9](?:[a-z0-9.]{4,28}[a-z0-9])$/.test(emailUsername) || emailUsername.includes('..'))
        return { success: false, field: 'email_username', error: 'Enter 6 to 30 Gmail username characters: letters, numbers, or periods. Do not include @gmail.com.' };
    if (!validEmail(email)) return { success: false, field: 'email_username', error: 'Enter a valid Gmail username before @gmail.com.' };
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username))
        return { success: false, field: 'username', error: 'Use 3 to 30 letters, numbers, dots, dashes, or underscores.' };
    if (!businessName) return { success: false, field: 'business_name', error: 'Enter the name customers will see for your business.' };
    if (!ownerName) return { success: false, field: 'owner_name', error: 'Enter the full name of the person responsible for this application.' };
    if (!whatsappNumber) return { success: false, field: 'whatsapp_number', error: 'Enter a valid WhatsApp number with country code (10 to 15 digits).' };
    if (!businessAddress) return { success: false, field: 'business_address', error: 'Enter your city and business location.' };
    if (!marketplaceConsentAccepted)
        return { success: false, field: 'marketplace_consent', error: 'Please acknowledge the marketplace safety note before submitting your application.' };
    if (!businessDescription) return { success: false, field: 'business_description', error: 'Describe what your business sells.' };
    const onboardingSettings = await readVendorApplicationSettings();
    if (!bankAccountName || bankAccountName.length > 120)
        return { success: false, field: 'bank_account_name', error: 'Enter the name shown on your bank account.' };
    let parsedSocialUrl: URL;
    try { parsedSocialUrl = new URL(socialMediaUrl); } catch { return { success: false, field: 'social_media_url', error: 'Enter a valid public social media profile URL.' }; }
    if (!['https:', 'http:'].includes(parsedSocialUrl.protocol) || socialMediaUrl.length > 500)
        return { success: false, field: 'social_media_url', error: 'Enter a valid public social media profile URL.' };
    if (onboardingSettings.legacy_identity_enabled && !['CAC', 'NIN'].includes(verificationDocType))
        return { success: false, field: 'verification_doc_type', error: 'Choose whether the file you are uploading is a CAC certificate or NIN document.' };
    if (!productSubcategory || !isValidProductCategoryPair(productMainCategory, productSubcategory))
        return { success: false, field: !productMainCategory ? 'product_main_category' : 'product_subcategory', error: 'Choose a valid main category and one of its subcategories.' };
    if (!requestedBrand || requestedBrand.length > 80)
        return { success: false, field: 'requested_brand', error: 'Enter the first brand name, or enter “Unbranded” if your products have no brand.' };
    const emailEnabled = await areEmailNotificationsEnabled();
    if (confirmationEmailUsername !== emailUsername)
        return { success: false, field: 'confirm_email_username', error: 'The Gmail usernames do not match. Re-enter the same name before @gmail.com.' };
    let verificationFile: Awaited<ReturnType<typeof validateVendorDocumentFile>> | undefined;
    let receiptFile: Awaited<ReturnType<typeof validateVendorDocumentFile>> | undefined;
    try {
        if (onboardingSettings.legacy_identity_enabled)
            verificationFile = await validateVendorDocumentFile(data.get('verification_document'), 'verification document');
        if (onboardingSettings.payment_enabled)
            receiptFile = await validateVendorDocumentFile(data.get('payment_receipt'), 'payment receipt');
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Choose a valid document file.';
        return { success: false, field: message.toLowerCase().includes('payment receipt') ? 'payment_receipt' : 'verification_document', error: message };
    }
    if (logoFile instanceof File && logoFile.size > 0) {
        const uploadLimits = await getUploadLimits();
        if (logoFile.size < uploadLimits.minimum_kb * 1024 || logoFile.size > uploadLimits.maximum_kb * 1024)
            return { success: false, field: 'business_logo', error: `The optimized logo must be between ${uploadLimits.minimum_kb} KB and ${uploadLimits.maximum_kb} KB.` };
        logoExtension = path.extname(logoFile.name).toLowerCase();
        if (!/^\.(jpg|jpeg|png|webp)$/.test(logoExtension))
            return { success: false, field: 'business_logo', error: 'Choose a JPG, PNG, or WEBP image for your business logo.' };
        logoBytes = Buffer.from(await logoFile.arrayBuffer());
        if (!isValidProductImage(logoExtension, logoBytes))
            return { success: false, field: 'business_logo', error: 'This file is not a valid logo image. Choose a JPG, PNG, or WEBP file.' };
    }
    const vendors = await readJson<VendorRegistrationRecord[]>('vendors.json', []);
    const requests = await readJson<VendorRegistrationRecord[]>('vendor_requests.json', []);
    if (vendors.some(v => String(v.email || '').trim().toLowerCase() === email) || requests.some(r => String(r.email || '').trim().toLowerCase() === email && r.status === 'pending'))
        return { success: false, field: 'email_username', error: 'An application or vendor account already uses this Gmail address. Check the name or contact the store administrator.' };
    if (!emailEnabled) {
        try {
            if (await findSupabaseUserIdByEmail(email))
                return { success: false, field: 'email_username', error: 'This Gmail address already has an account. Contact the store administrator for help with vendor access.' };
        } catch (error) {
            console.error('Could not check for an existing Auth account:', error instanceof Error ? error.message : error);
            return { success: false, field: 'email_username', error: 'We could not verify this Gmail address right now. Please try again later.' };
        }
    }
    if (vendors.some(v => String(v.username || '').trim().toLowerCase() === username.toLowerCase()) || requests.some(r => String(r.username || '').trim().toLowerCase() === username.toLowerCase() && r.status === 'pending'))
        return { success: false, field: 'username', error: 'That seller username is already in use. Choose a different one.' };
    const requestId = await nextId('VREQ', 4, 'vendorRequest');
    const now = new Date();
    const createdAt = now.toISOString();
    const reviewDueAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    let logo = '';
    let verificationDocPath = '';
    let paymentReceiptPath = '';
    const uploadedPrivatePaths: string[] = [];
    let uploadingField: 'verification_document' | 'payment_receipt' = 'verification_document';
    try {
        if (verificationFile) verificationDocPath = await uploadVendorVerificationFile(
            `${requestId}/identity/${verificationDocType.toLowerCase()}-${Date.now()}${verificationFile.extension}`,
            verificationFile.bytes,
            verificationFile.contentType,
        );
        if (verificationDocPath) uploadedPrivatePaths.push(verificationDocPath);
        if (receiptFile) {
            uploadingField = 'payment_receipt';
            paymentReceiptPath = await uploadVendorVerificationFile(
                `${requestId}/payment/receipt-${Date.now()}${receiptFile.extension}`,
                receiptFile.bytes,
                receiptFile.contentType,
            );
            uploadedPrivatePaths.push(paymentReceiptPath);
        }
    } catch (error) {
        await Promise.all(uploadedPrivatePaths.map(filePath => deleteVendorVerificationFile(filePath).catch(cleanupError => console.error('Could not clean up a partial vendor document upload:', cleanupError))));
        console.error('Could not save vendor verification documents:', error);
        const label = uploadingField === 'payment_receipt' ? 'payment receipt' : 'verification document';
        return { success: false, field: uploadingField, error: `We could not save your ${label}. Please try again with a valid file.` };
    }
    if (logoBytes) {
        const fileName = `logo-${Date.now()}${logoExtension}`;
        try {
            const uploadLimits = await getUploadLimits();
            logo = await uploadStoreAsset(`vendor-requests/${requestId}/${fileName}`, logoBytes, productImageContentType(logoExtension), uploadLimits.maximum_kb * 1024);
        } catch (error) {
            // A logo is optional; storage trouble must not prevent the application itself.
            console.error('Could not upload optional vendor logo:', error);
        }
    }
    const request = {
        request_id: requestId, status: 'pending', username, business_name: businessName, owner_name: ownerName, email,
        whatsapp_number: whatsappNumber, business_address: businessAddress, bank_account_name: bankAccountName, social_media_url: socialMediaUrl, business_category: productMainCategory,
        business_description: businessDescription, product_main_category: productMainCategory, listing_mode: listingMode,
        product_subcategory: productSubcategory, requested_brand: requestedBrand, logo, verification_doc_type: verificationFile ? verificationDocType : '',
        verification_doc_path: verificationDocPath, payment_receipt_path: paymentReceiptPath,
        payment_required: onboardingSettings.payment_enabled, payment_amount: onboardingSettings.payment_enabled ? onboardingSettings.payment_amount : null,
        payment_instructions: onboardingSettings.payment_enabled ? onboardingSettings.payment_instructions : '',
        payment_status: onboardingSettings.payment_enabled ? 'pending_verification' : 'not_required',
        marketplace_consent: { version: 'v1', accepted_at: new Date().toISOString() },
        review_due_at: reviewDueAt, created_at: createdAt,
    };
    let duplicatePendingApplication = false;
    let duplicateUsername = false;
    try {
        await updateJson<VendorRegistrationRecord[]>('vendor_requests.json', current => {
            duplicatePendingApplication = current.some(item =>
                String(item.email || '').trim().toLowerCase() === email && item.status === 'pending');
            duplicateUsername = current.some(item =>
                String(item.username || '').trim().toLowerCase() === username.toLowerCase() && item.status === 'pending');
            return duplicatePendingApplication || duplicateUsername ? current : [...current, request];
        }, []);
    } catch (error) {
        if (logo) await deleteStoreAsset(logo).catch(cleanupError => console.error('Could not remove an uncommitted vendor logo:', cleanupError));
        await Promise.all(uploadedPrivatePaths.map(filePath => deleteVendorVerificationFile(filePath).catch(cleanupError => console.error('Could not clean up uncommitted vendor documents:', cleanupError))));
        console.error('Could not save vendor application:', error);
        return { success: false, error: 'Could not save your application. Check your details and try again.' };
    }
    if (duplicatePendingApplication || duplicateUsername) {
        if (logo) await deleteStoreAsset(logo).catch(cleanupError => console.error('Could not remove a duplicate vendor logo:', cleanupError));
        await Promise.all(uploadedPrivatePaths.map(filePath => deleteVendorVerificationFile(filePath).catch(cleanupError => console.error('Could not clean up duplicate vendor documents:', cleanupError))));
        return duplicateUsername
            ? { success: false, field: 'username', error: 'That seller username is already in use. Choose a different one.' }
            : { success: false, field: 'email_username', error: 'An application already uses this Gmail address. Check the name or contact the store administrator.' };
    }
    let invitationSent = false;
    let setupLink: string | undefined;
    if (!emailEnabled) {
        try {
            setupLink = await issueVendorSetupLink(requestId);
        } catch (error) {
            console.error('Could not generate vendor setup link:', error instanceof Error ? error.message : error);
            return { success: false, applicationSaved: true, error: 'Your application has been saved, but account setup could not be completed.' };
        }
    } else try {
        const admin = createSupabaseAdminClient();
        const { data: invitation, error: invitationError } = await admin.auth.admin.inviteUserByEmail(
            email,
            { redirectTo: getAuthCallbackUrl('/vendor/setup'), data: { username } },
        );
        if (invitationError || !invitation.user) {
            const existingUserId = await findSupabaseUserIdByEmail(email);
            if (!existingUserId) throw invitationError || new Error('Supabase returned no invited user.');
            const supabase = await createSupabaseServerClient();
            const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: getAuthCallbackUrl('/vendor/setup'),
            });
            if (recoveryError) throw recoveryError;
            invitationSent = true;
            await updateJson<VendorRegistrationRecord[]>('vendor_requests.json', current => current.map(item =>
                item.request_id === requestId ? { ...item, supabase_uid: existingUserId } : item), []);
        } else {
            invitationSent = true;
            await updateJson<VendorRegistrationRecord[]>('vendor_requests.json', current => current.map(item =>
                item.request_id === requestId ? { ...item, supabase_uid: invitation.user.id } : item), []);
        }
    } catch (error) {
        console.error('Could not send vendor account setup email:', {
            code: typeof error === 'object' && error && 'code' in error ? error.code : undefined,
            status: typeof error === 'object' && error && 'status' in error ? error.status : undefined,
            message: error instanceof Error ? error.message : String(error),
        });
    }
    let whatsappUrl: string | undefined;
    let whatsappSettingsUnavailable = false;
    try {
        const siteSettings = await readJson<{ admin_whatsapp?: string }>('site_settings.json', { admin_whatsapp: '' });
        const adminWhatsApp = String(siteSettings.admin_whatsapp || process.env.FUSSION_ADMIN_WHATSAPP || '').replace(/\D/g, '');
        const message = ['Fussion vendor application', `Application: ${requestId}`, `Business: ${request.business_name}`, `Owner: ${request.owner_name}`, `Username: ${username}`, `Email: ${request.email}`, `WhatsApp: ${request.whatsapp_number}`, `First product category: ${productMainCategory} / ${productSubcategory}`, `Payment: ${request.payment_required ? `receipt uploaded, awaiting verification (₦${request.payment_amount})` : 'not required'}`, `Review due: ${reviewDueAt}`, `Address: ${request.business_address}`, `Description: ${request.business_description}`, '', 'Please review this application in the Fussion Admin Dashboard and approve or reject it.'].join('\n');
        whatsappUrl = adminWhatsApp.length >= 10 && adminWhatsApp.length <= 15 ? `https://wa.me/${adminWhatsApp}?text=${encodeURIComponent(message)}` : undefined;
    } catch (error) {
        console.error('Could not load admin WhatsApp settings after vendor registration:', error);
        whatsappSettingsUnavailable = true;
    }
    revalidatePath('/admin');
    return { success: true, requestId, whatsappUrl, whatsappConfigured: Boolean(whatsappUrl), whatsappSettingsUnavailable, invitationSent, setupLink, emailEnabled };
}
export async function getAdminWhatsAppAction() {
    await requireAdmin();
    const settings = await readJson<{ admin_whatsapp?: string }>('site_settings.json', { admin_whatsapp: '' });
    return settings.admin_whatsapp || '';
}
export async function saveAdminWhatsAppAction(phone: string) {
    await requireAdmin();
    const normalized = String(phone || '').replace(/\D/g, '');
    if (normalized && (normalized.length < 10 || normalized.length > 15)) {
        return { success: false, error: 'Enter the WhatsApp number with country code, using 10 to 15 digits. Example: 2348012345678.' };
    }
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({ ...current, admin_whatsapp: normalized }), {});
    revalidatePath('/admin');
    revalidatePath('/vendor/register');
    return { success: true, phone: normalized };
}
async function readVendorApplicationSettings() {
    const siteSettings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return normalizeVendorOnboardingSettings(siteSettings.vendor_application);
}
export async function getVendorApplicationSettingsAction() {
    const [settings, emailNotificationsEnabled] = await Promise.all([
        readVendorApplicationSettings(),
        areEmailNotificationsEnabled(),
    ]);
    return { ...settings, email_notifications_enabled: emailNotificationsEnabled };
}
export async function saveVendorApplicationSettingsAction(settings: VendorOnboardingSettings) {
    await requireAdmin();
    const normalized = normalizeVendorOnboardingSettings(settings);
    if (normalized.payment_enabled && (!normalized.payment_amount || !normalized.payment_instructions)) {
        return { success: false, error: 'Set a payment amount and payment instructions before enabling the payment requirement.' };
    }
    await updateJson<Record<string, unknown>>('site_settings.json', current => ({
        ...current,
        vendor_application: normalized,
    }), {});
    revalidatePath('/admin');
    revalidatePath('/vendor/register');
    return { success: true, settings: normalized };
}
export async function getVendorProductsAction() {
    const session = await requireVendor();
    const products = await readJson<Product[]>('products.json', []);
    return products.filter(product => product.vendor_id === session.vendorId);
}
export async function getVendorRequestsAction() {
    await requireAdmin();
    const requests = await readJson<VendorRegistrationRecord[]>('vendor_requests.json', []);
    return Promise.all(requests.map(async request => {
        const safeRequest = { ...request, request_id: String(request.request_id || ''), status: String(request.status || 'pending') };
        delete safeRequest.verification_doc_path;
        delete safeRequest.verification_replacement_path;
        delete safeRequest.payment_receipt_path;
        const [verification_document_url, payment_receipt_url] = await Promise.all([
            request.verification_doc_path ? createVendorVerificationSignedUrl(String(request.verification_doc_path)).catch(() => '') : Promise.resolve(''),
            request.payment_receipt_path ? createVendorVerificationSignedUrl(String(request.payment_receipt_path)).catch(() => '') : Promise.resolve(''),
        ]);
        return { ...safeRequest, verification_document_url, payment_receipt_url };
    }));
}
export async function getVendorsAction(): Promise<VendorAdminOverview[]> {
    await requireAdmin();
    const [vendors, products, policies, approvals] = await Promise.all([
        readJson<Array<{
            vendor_id?: string;
            username?: string;
            business_name?: string;
            email?: string;
            whatsapp_number?: string;
            status?: string;
            business_category?: string;
            access_days?: number;
            access_expires_at?: string;
        }>>('vendors.json', []),
        readJson<Product[]>('products.json', []),
        prisma.vendorProductPolicy.findMany(),
        prisma.vendorProductRequest.findMany({
            where: { status: 'approved', publishedProductId: { not: null } },
        }),
    ]);

    return vendors.map(vendor => {
        const vendorId = String(vendor.vendor_id || '');
        const policy = policies.find(item => item.vendorId === vendorId);
        const vendorProducts = products.filter(product => product.vendor_id === vendorId);
        return {
            vendor_id: vendorId,
            username: String(vendor.username || ''),
            business_name: String(vendor.business_name || ''),
            email: String(vendor.email || ''),
            whatsapp_number: String(vendor.whatsapp_number || ''),
            status: isVendorAccessActive(vendor) ? String(vendor.status || '') : vendor.access_expires_at ? 'expired' : String(vendor.status || ''),
            access_days: vendor.access_days,
            access_expires_at: vendor.access_expires_at,
            approved_main_category: policy?.mainCategory || String(vendor.business_category || ''),
            approved_subcategory: policy?.subcategory || '',
            products: vendorProducts.map(product => {
                const approval = approvals.find(request =>
                    request.vendorId === vendorId && request.publishedProductId === product.id);
                const matchesRequest = approval && matchesApprovedProductRequest(approval, {
                    category: product.category,
                    subcategory: product.subcategory || '',
                    title: product.title,
                    description: product.description,
                });
                const matchesInitialPermission = policy?.initialProductId === product.id &&
                    policy.mainCategory === product.category &&
                    policy.subcategory === (product.subcategory || '');
                return {
                    id: product.id,
                    title: product.title,
                    category: product.category,
                    subcategory: product.subcategory,
                    permission_status: matchesRequest
                        ? 'approved-request' as const
                        : matchesInitialPermission ? 'initial' as const : 'unmatched' as const,
                    ...(matchesRequest && approval ? { permission_request_id: approval.requestId } : {}),
                };
            }),
        };
    });
}
export async function getMarketplaceStatsAction() { await requireAdmin(); const [products, vendors, orders, analytics] = await Promise.all([readJson<Product[]>('products.json', []), readJson<VendorRegistrationRecord[]>('vendors.json', []), readJson<Order[]>('orders.json', []), readJson<AnalyticsRecord[]>('analytics.json', [])]); const sold = orders.filter(o => o.status === 'Sold'); return { vendors: vendors.length, activeVendors: vendors.filter(v => v.status === 'approved' || v.status === 'active').length, pendingVendors: (await readJson<VendorRegistrationRecord[]>('vendor_requests.json', [])).filter(v => v.status === 'pending').length, products: products.length, orders: orders.length, pendingOrders: orders.filter(o => ['Pending', 'Acknowledged', 'Processing', 'Completing'].includes(o.status)).length, completedSales: sold.length, revenue: sold.reduce((s, o) => s + o.total, 0), views: analytics.filter(a => a.type === 'view').length }; }

export async function getAdminStorageUsageAction() {
    await requireAdmin();
    const rows = await prisma.$queryRaw<Array<{
        database_size_bytes: bigint;
        storage_size_bytes: bigint;
        storage_objects: bigint;
        product_image_size_bytes: bigint;
        product_image_objects: bigint;
    }>>`
        SELECT
          pg_database_size(current_database()) AS database_size_bytes,
          COALESCE(SUM(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END), 0) AS storage_size_bytes,
          COUNT(*) AS storage_objects,
          COALESCE(SUM(CASE WHEN bucket_id = 'product-images' AND metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END), 0) AS product_image_size_bytes,
          COUNT(*) FILTER (WHERE bucket_id = 'product-images') AS product_image_objects
        FROM storage.objects
    `;
    const row = rows[0];
    if (!row) throw new Error('Supabase usage information is unavailable.');
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const estimate = settings.supabase_egress_estimate;
    const storedDays = estimate && typeof estimate === 'object' && 'days' in estimate &&
        estimate.days && typeof estimate.days === 'object'
        ? estimate.days as Record<string, unknown>
        : {};
    const currentMonth = new Date().toISOString().slice(0, 7);
    let estimatedEgressBytes = 0;
    let measuredResponses = 0;
    let unreadableResponses = 0;
    let trackedDays = 0;
    for (const [date, value] of Object.entries(storedDays)) {
        if (!date.startsWith(currentMonth) || !value || typeof value !== 'object') continue;
        const day = value as Record<string, unknown>;
        if (Number.isSafeInteger(day.bytes) && Number(day.bytes) >= 0) estimatedEgressBytes += Number(day.bytes);
        if (Number.isSafeInteger(day.responses) && Number(day.responses) >= 0) measuredResponses += Number(day.responses);
        if (Number.isSafeInteger(day.unreadableResponses) && Number(day.unreadableResponses) >= 0) unreadableResponses += Number(day.unreadableResponses);
        trackedDays++;
    }
    return {
        databaseSizeBytes: Number(row.database_size_bytes),
        storageSizeBytes: Number(row.storage_size_bytes),
        storageObjects: Number(row.storage_objects),
        productImageSizeBytes: Number(row.product_image_size_bytes),
        productImageObjects: Number(row.product_image_objects),
        egressEstimate: {
            bytes: estimatedEgressBytes,
            measuredResponses,
            unreadableResponses,
            trackedDays,
            period: currentMonth,
            lastReportedAt: estimate && typeof estimate === 'object' && 'updatedAt' in estimate && typeof estimate.updatedAt === 'string'
                ? estimate.updatedAt
                : null,
        },
        checkedAt: new Date().toISOString(),
    };
}


export async function getMusicTracksAction() {
    await requireAdmin();
    return getMusicTracks();
}

export async function getMusicSettingsAction() {
    await requireAdmin();
    return getMusicSettings();
}

export async function setMusicPlaybackAction(enabled: boolean) {
    await requireAdmin();
    const settings = await setMusicEnabled(enabled);
    revalidatePath('/');
    revalidatePath('/admin');
    return { success: true, settings };
}

export async function uploadMusicTrackAction(formData: FormData) {
    await requireAdmin();

    try {
        const file = formData.get('audio_file');
        const title = String(formData.get('title') || '');

        if (!(file instanceof File)) {
            return { success: false, error: 'Choose an audio file.' };
        }

        const track = await saveMusicTrack(file, title);
        revalidatePath('/');
        revalidatePath('/admin');

        return { success: true, track };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Could not upload the song.',
        };
    }
}

export async function deleteMusicTrackAction(trackId: string) {
    await requireAdmin();

    try {
        await deleteMusicTrack(trackId);
        revalidatePath('/');
        revalidatePath('/admin');
        return { success: true };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Could not remove the song.',
        };
    }
}

export async function getBannerSettingsAction(): Promise<BannerSettings> {
    await requireAdmin();
    return getBannerSettings();
}

export async function saveBannerAction(formData: FormData) {
    await requireAdmin();
    try {
        const file = formData.get('image_file');
        const slide = await saveBanner({
            id: String(formData.get('id') || '').trim() || undefined,
            title: String(formData.get('title') || ''),
            description: String(formData.get('description') || ''),
            button_label: String(formData.get('button_label') || ''),
            button_url: String(formData.get('button_url') || ''),
            product_id: String(formData.get('product_id') || '').trim() || undefined,
            file: file instanceof File ? file : undefined,
        });
        revalidatePath('/');
        revalidatePath('/admin');
        return { success: true, slide };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save the banner.' };
    }
}

export async function deleteBannerAction(id: string) {
    await requireAdmin();
    try {
        await removeBanner(id);
        revalidatePath('/');
        revalidatePath('/admin');
        return { success: true };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not delete the banner.' };
    }
}

export async function saveBannerIntervalAction(value: number, unit: BannerIntervalUnit) {
    await requireAdmin();
    try {
        const settings = await saveBannerInterval(value, unit);
        revalidatePath('/');
        revalidatePath('/admin');
        return { success: true, settings };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not update the carousel interval.' };
    }
}

export async function saveFeaturedProductOrderAction(productIds: string[]) {
    await requireAdmin();
    try {
        const ids = await saveFeaturedProductOrder(productIds);
        revalidatePath('/');
        revalidatePath('/admin');
        return { success: true, productIds: ids };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save featured product order.' };
    }
}

export async function saveBrandSettingsAction(formData: FormData) {
    await requireAdmin();
    try {
        const file = formData.get('logo_file');
        const brand = await saveBrandSettings(
            String(formData.get('company_name') || ''),
            file instanceof File ? file : undefined,
            formData.get('remove_logo') === 'true',
            Number(formData.get('logo_rotation') || 0),
            Number(formData.get('logo_gap') ?? 4),
        );
        revalidatePath('/', 'layout');
        return { success: true, brand };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save company branding.' };
    }
}

export async function saveStorefrontThemeAction(formData: FormData) {
    await requireAdmin();
    try {
        const input = {
            preset: String(formData.get('preset') || 'default'),
            primary: String(formData.get('primary') || ''),
            accent: String(formData.get('accent') || ''),
            mobileBackground: formData.get('mobile_background') === 'true',
        };
        const imageFile = formData.get('decoration_image');
        const theme = await saveStorefrontTheme(input, imageFile instanceof File ? imageFile : undefined, formData.get('remove_decoration_image') === 'true');
        revalidatePath('/', 'layout');
        return { success: true as const, theme };
    } catch (error) {
        return { success: false as const, error: error instanceof Error ? error.message : 'Could not save the storefront theme.' };
    }
}

export async function getOwnerAboutAction() {
    await requireAdmin();
    return getOwnerAbout();
}

export async function saveOwnerAboutAction(formData: FormData) {
    await requireAdmin();
    try {
        const profile = await saveOwnerAbout(formData);
        revalidatePath('/');
        revalidatePath('/about');
        revalidatePath('/admin');
        return { success: true, profile };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save your About profile.' };
    }
}

export async function getAdminCustomerContentAction() {
    await requireAdmin();
    try {
        return { success: true as const, content: await getAdminCustomerContent() };
    } catch (error) {
        console.error('Could not load admin customer content:', error);
        return { success: false as const, error: 'Could not load customer messages. Check the server logs for details.' };
    }
}

export async function getAdminCustomerContentCountAction() {
    await requireAdmin();
    return getAdminCustomerContentCount();
}

export async function saveProductFeedbackAutoPublishAction(enabled: boolean) {
    await requireAdmin();
    if (typeof enabled !== 'boolean')
        return { success: false as const, error: 'Choose a valid feedback publishing setting.' };
    try {
        await setProductFeedbackAutoPublish(enabled);
        revalidatePath('/admin');
        return { success: true as const, enabled };
    } catch (error) {
        return { success: false as const, error: error instanceof Error ? error.message : 'Could not save feedback settings.' };
    }
}

export async function markCustomerInquiryReadAction(id: string) {
    await requireAdmin();
    try {
        const updated = await markCustomerInquiryRead(String(id || ''));
        if (!updated)
            return { success: false, error: 'Enquiry not found.' };
        revalidatePath('/admin');
        return { success: true };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not update the enquiry.' };
    }
}

export async function moderateProductFeedbackAction(id: string, status: 'approved' | 'rejected') {
    await requireAdmin();
    if (status !== 'approved' && status !== 'rejected')
        return { success: false, error: 'Choose a valid moderation status.' };
    try {
        const updated = await moderateProductFeedback(String(id || ''), status);
        if (!updated)
            return { success: false, error: 'Product feedback not found.' };
        revalidatePath('/admin');
        revalidatePath('/product/[id]', 'page');
        return { success: true };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not moderate product feedback.' };
    }
}

export async function deleteProductFeedbackAction(id: string) {
    await requireAdmin();
    try {
        const removed = await removeProductFeedback(String(id || ''));
        if (!removed)
            return { success: false, error: 'Product feedback not found.' };
        revalidatePath('/admin');
        revalidatePath('/product/[id]', 'page');
        return { success: true };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not delete product feedback.' };
    }
}

export async function clearProductFeedbackReportsAction(id: string) {
    await requireAdmin();
    try {
        const cleared = await clearProductFeedbackReports(String(id || ''));
        if (!cleared)
            return { success: false as const, error: 'No reports remain for this feedback.' };
        revalidatePath('/admin');
        return { success: true as const };
    } catch (error) {
        return { success: false as const, error: error instanceof Error ? error.message : 'Could not clear feedback reports.' };
    }
}
