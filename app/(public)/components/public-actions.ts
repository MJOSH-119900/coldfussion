'use server';
import { createHash, randomUUID } from 'crypto';
import { cookies } from 'next/headers';
import { readJson } from '../../../lib/json-store';
import { Product } from './types/store';
import { getBrandSettings } from '../../../lib/branding';
import { reportProductFeedback, submitCustomerInquiry, submitProductFeedback } from '../../../lib/customer-content';
import { isVendorSubscriptionActive } from '../../../lib/vendor-onboarding';
import { createSupabaseServerClient } from '../../../server/supabase';
import { isNotificationActive, type StoreNotification } from '../../../lib/notification-types';
import { productSearchGroups } from '../../../lib/product-categories';
import { normalizeLatestProducts } from '../../../lib/latest-products';
import { ADMIN_STORE_VENDOR_ID } from '../../../lib/latest-products';
import { normalizeWhatsAppNumber } from '../../../lib/whatsapp-number';
import { decodeProductTags } from '../../../lib/product-kind';

export async function getStorefrontNotificationsAction(): Promise<StoreNotification[]> {
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return (Array.isArray(settings.store_notifications) ? settings.store_notifications as StoreNotification[] : [])
        .filter(item => (item.audience === 'customers' || item.audience === 'all') && isNotificationActive(item));
}

export type FairProductFilters = {
    filter_category?: string | null;
    filter_brand?: string | null;
    search_query?: string | null;
    page_limit?: number;
    page_offset?: number;
};

/** Public, paginated product discovery through the fair-ranking Postgres RPC. */
export async function getFairProductsAction(filters: FairProductFilters = {}) {
    const pageLimit = Math.min(100, Math.max(1, Math.floor(Number(filters.page_limit) || 20)));
    const pageOffset = Math.min(100000, Math.max(0, Math.floor(Number(filters.page_offset) || 0)));
    const category = String(filters.filter_category || '').trim().slice(0, 100) || null;
    const brand = String(filters.filter_brand || '').trim().slice(0, 100) || null;
    const search = String(filters.search_query || '').trim().slice(0, 120) || null;
    try {
        const supabase = await createSupabaseServerClient();
        const searchGroups: Array<Array<string | null>> = search ? productSearchGroups(search) : [[null]];
        const pageFetchLimit = search ? 100 : pageLimit;
        const searchResults = await Promise.all(searchGroups.map(async alternatives => {
            const variants = await Promise.all(alternatives.map(term => supabase.rpc('get_fair_products', {
                filter_category: category,
                filter_brand: brand,
                search_query: term,
                page_limit: pageFetchLimit,
                page_offset: search ? 0 : pageOffset,
            })));
            const failed = variants.find(result => result.error);
            if (failed?.error) throw failed.error;
            const rows = new Map<string, Record<string, unknown>>();
            for (const result of variants) {
                for (const row of result.data || []) rows.set(String(row.id || ''), row as Record<string, unknown>);
            }
            return [...rows.values()];
        }));
        let data: Record<string, unknown>[];
        let searchTotal = 0;
        if (search) {
            const commonIds = searchResults.slice(1).map(rows => new Set(rows.map(row => String(row.id || ''))));
            const matchingRows = searchResults[0].filter(row => commonIds.every(ids => ids.has(String(row.id || ''))));
            searchTotal = matchingRows.length;
            data = matchingRows;
            data = data.slice(pageOffset, pageOffset + pageLimit);
        } else {
            data = searchResults[0];
        }
        const rpcProducts: Product[] = normalizeLatestProducts(data.map((raw: Record<string, unknown>) => {
            const productTags = decodeProductTags(raw.tags);
            return ({
            id: String(raw.id || ''),
            vendor_id: String(raw.vendor_id || ''),
            title: String(raw.title || ''),
            description: String(raw.description || ''),
            price: Number(raw.price || 0),
            compare_at_price: raw.compare_at_price == null ? undefined : Number(raw.compare_at_price),
            size_prices: Array.isArray(raw.size_prices) ? raw.size_prices as Product['size_prices'] : undefined,
            giveaway: Boolean(raw.giveaway),
            giveaway_announcement: raw.giveaway_announcement == null ? undefined : String(raw.giveaway_announcement),
            available_quantity: Number(raw.available_quantity || 0),
            is_available: Boolean(raw.is_available),
            images: Array.isArray(raw.images) ? raw.images.map(String) : [],
            category: String(raw.category || 'Other'),
            subcategory: raw.subcategory == null ? undefined : String(raw.subcategory),
            brand: raw.brand == null ? 'Unbranded' : String(raw.brand),
            tags: productTags.tags,
            is_custom: productTags.isCustom,
            likes_count: Number(raw.likes_count || 0),
            vendor_whatsapp: String(raw.whatsapp_number || raw.vendor_whatsapp || ''),
            vendor_business_name: String(raw.store_name || raw.vendor_business_name || ''),
            location: raw.location == null ? undefined : String(raw.location),
            condition: raw.condition == null ? undefined : String(raw.condition) as Product['condition'],
            detail_gallery_enabled: Boolean(raw.detail_gallery_enabled),
            is_latest: Boolean(raw.is_latest),
            is_top_selling: Boolean(raw.is_top_selling),
            is_featured: Boolean(raw.is_featured),
            featured_until: raw.featured_until == null ? undefined : String(raw.featured_until),
            created_at: raw.created_at == null ? undefined : String(raw.created_at),
            vendor_item_rank: raw.vendor_item_rank == null ? undefined : Number(raw.vendor_item_rank),
            related_products_mode: raw.related_products_mode == null ? undefined : String(raw.related_products_mode) as Product['related_products_mode'],
            related_product_ids: Array.isArray(raw.related_product_ids) ? raw.related_product_ids.map(String) : [],
        }); }));
        const storedProducts = pageOffset === 0
            ? await readJson<Product[]>('products.json', [])
            : [];
        const adminProducts = storedProducts
            .filter(product => product.vendor_id === ADMIN_STORE_VENDOR_ID)
            .filter(product => category === null || product.category === category)
            .filter(product => brand === null || (product.brand || 'Unbranded') === brand)
            .filter(product => !search || [
                product.title,
                product.description,
                product.category,
                product.subcategory,
                product.brand,
                product.location,
                ...(product.tags || []),
            ].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase()));
        const combined = [...normalizeLatestProducts(adminProducts), ...rpcProducts];
        const uniqueCombined: Product[] = [];
        const combinedIds = new Set<string>();
        for (const product of combined) {
            if (combinedIds.has(product.id)) continue;
            combinedIds.add(product.id);
            uniqueCombined.push(product);
        }
        const products = search
            ? uniqueCombined.slice(0, pageLimit)
            : pageOffset === 0
                ? uniqueCombined.slice(0, pageLimit)
                : rpcProducts.slice(0, pageLimit);
        const searchTotalCombined = search ? uniqueCombined.length : 0;
        const hasMore = search
            ? searchTotalCombined > pageOffset + pageLimit
            : pageOffset === 0
                ? uniqueCombined.length > pageLimit || rpcProducts.length === pageLimit
                : rpcProducts.length === pageLimit;
        return { success: true as const, products, has_more: hasMore };
    } catch (error) {
        console.error('Could not load fair product discovery:', error);
        return { success: false as const, error: 'Fair product discovery is not available yet.' };
    }
}

/** Public storefront read only. No admin/vendor session is required. */
export async function getPublicProductsAction() {
    const [products, vendors, brand] = await Promise.all([readJson<Product[]>('products.json', []), readJson<Array<{ vendor_id: string; status?: string; subscription_status?: string; subscription_started_at?: string; subscription_expires_at?: string; access_expires_at?: string; whatsapp_number?: string; business_name?: string }>>('vendors.json', []), getBrandSettings()]);
    const activeVendorIds = new Set([
        ...vendors.filter(isVendorSubscriptionActive).map(vendor => vendor.vendor_id),
        ADMIN_STORE_VENDOR_ID,
    ]);
    return products.filter(product => activeVendorIds.has(product.vendor_id)).map(p => { const vendor = vendors.find(v => v.vendor_id === p.vendor_id); const whatsapp = normalizeWhatsAppNumber(vendor?.whatsapp_number) || (p.vendor_id === ADMIN_STORE_VENDOR_ID ? normalizeWhatsAppNumber(p.vendor_whatsapp) : null); return { ...p, vendor_business_name: vendor?.business_name || `${brand.companyName} seller`, vendor_whatsapp: whatsapp || '' }; });
}

export async function submitCustomerInquiryAction(formData: FormData) {
    try {
        const result = await submitCustomerInquiry({
            whatsapp: formData.get('whatsapp'),
            category: formData.get('category'),
            message: formData.get('message'),
        });
        return { success: true, whatsappUrl: result.whatsappUrl };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not save your enquiry.' };
    }
}

export async function submitProductFeedbackAction(formData: FormData) {
    try {
        const feedback = await submitProductFeedback({
            productId: formData.get('product_id'),
            name: formData.get('name'),
            rating: formData.get('rating'),
            message: formData.get('message'),
        });
        return {
            success: true,
            published: feedback.status === 'approved',
            feedback: {
                id: feedback.id,
                product_id: feedback.product_id,
                product_title: feedback.product_title,
                name: feedback.name,
                rating: feedback.rating,
                message: feedback.message,
                created_at: feedback.created_at,
                status: feedback.status,
            },
        };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not submit product feedback.' };
    }
}

export async function reportProductFeedbackAction(feedbackId: string) {
    try {
        const cookieStore = await cookies();
        const cookieName = 'product_feedback_reporter';
        let reporterId = cookieStore.get(cookieName)?.value;
        if (!reporterId || !/^[0-9a-f-]{36}$/i.test(reporterId)) {
            reporterId = randomUUID();
            cookieStore.set(cookieName, reporterId, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
                maxAge: 60 * 60 * 24 * 365,
            });
        }
        const reporterHash = createHash('sha256').update(reporterId).digest('hex');
        const result = await reportProductFeedback(feedbackId, reporterHash);
        return { success: true, alreadyReported: result.alreadyReported };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : 'Could not report this feedback.' };
    }
}
