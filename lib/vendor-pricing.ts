export type VendorPlanKey = 'daily' | 'weekly' | 'monthly' | 'annually';
export type VendorAddonKey = 'extra_category' | 'extra_slots' | 'extra_image_views' | 'featured_boost' | 'both_listing_modes';

export type VendorPricingSettings = {
    plans: Record<VendorPlanKey, { label: string; price: number; duration_days: number; enabled: boolean; max_products: number; max_product_images: number }>;
    addons: Record<VendorAddonKey, { label: string; price: number; duration_days: number; enabled: boolean; quantity: number }>;
    vendor_overrides: Record<string, { prices?: Record<string, number>; disabled?: string[] }>;
};

export const DEFAULT_VENDOR_PRICING: VendorPricingSettings = {
    plans: {
        daily: { label: 'Daily', price: 100, duration_days: 1, enabled: true, max_products: 5, max_product_images: 3 },
        weekly: { label: 'Weekly', price: 500, duration_days: 7, enabled: true, max_products: 5, max_product_images: 3 },
        monthly: { label: 'Monthly', price: 1000, duration_days: 30, enabled: true, max_products: 5, max_product_images: 3 },
        annually: { label: 'Annually', price: 10000, duration_days: 365, enabled: true, max_products: 5, max_product_images: 3 },
    },
    addons: {
        extra_category: { label: 'New category + five slots', price: 1000, duration_days: 0, enabled: true, quantity: 1 },
        extra_slots: { label: 'Five slots in a category', price: 300, duration_days: 0, enabled: true, quantity: 5 },
        extra_image_views: { label: 'Extra images per product', price: 250, duration_days: 0, enabled: true, quantity: 1 },
        featured_boost: { label: 'Featured product boost', price: 500, duration_days: 7, enabled: true, quantity: 1 },
        both_listing_modes: { label: 'Unlock both listing types', price: 500, duration_days: 0, enabled: true, quantity: 1 },
    },
    vendor_overrides: {},
};

export function normalizeVendorPricing(value: unknown): VendorPricingSettings {
    const raw = value && typeof value === 'object' ? value as Record<string, any> : {};
    const plans = { ...DEFAULT_VENDOR_PRICING.plans };
    const addons = { ...DEFAULT_VENDOR_PRICING.addons };
    for (const key of Object.keys(plans) as VendorPlanKey[]) {
        const item = raw.plans?.[key];
        if (!item || typeof item !== 'object') continue;
        plans[key] = {
            label: String(item.label || plans[key].label).trim().slice(0, 40),
            price: finiteInt(item.price, plans[key].price, 0, 100000000),
            duration_days: finiteInt(item.duration_days, plans[key].duration_days, 1, 3650),
            enabled: item.enabled !== false,
            max_products: finiteInt(item.max_products, plans[key].max_products, 1, 100000),
            max_product_images: finiteInt(item.max_product_images, plans[key].max_product_images, 1, 20),
        };
    }
    for (const key of Object.keys(addons) as VendorAddonKey[]) {
        const item = raw.addons?.[key];
        if (!item || typeof item !== 'object') continue;
        addons[key] = {
            label: String(item.label || addons[key].label).trim().slice(0, 60),
            price: finiteInt(item.price, addons[key].price, 0, 100000000),
            duration_days: finiteInt(item.duration_days, addons[key].duration_days, 0, 3650),
            enabled: item.enabled !== false,
            quantity: finiteInt(item.quantity, addons[key].quantity, 1, 100000),
        };
    }
    const overrides: VendorPricingSettings['vendor_overrides'] = {};
    if (raw.vendor_overrides && typeof raw.vendor_overrides === 'object') {
        for (const [vendorId, override] of Object.entries(raw.vendor_overrides as Record<string, any>)) {
            if (!override || typeof override !== 'object') continue;
            const prices: Record<string, number> = {};
            if (override.prices && typeof override.prices === 'object') {
                for (const [key, price] of Object.entries(override.prices)) prices[key] = finiteInt(price, 0, 0, 100000000);
            }
            overrides[vendorId] = { prices, disabled: Array.isArray(override.disabled) ? override.disabled.map(String) : [] };
        }
    }
    return { plans, addons, vendor_overrides: overrides };
}

function finiteInt(value: unknown, fallback: number, min: number, max: number) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.floor(number))) : fallback;
}

export function vendorPriceFor(settings: VendorPricingSettings, vendorId: string, key: string, fallback: number) {
    const value = settings.vendor_overrides[vendorId]?.prices?.[key];
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}
