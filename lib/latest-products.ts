export const LATEST_PRODUCT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const ADMIN_STORE_VENDOR_ID = 'admin';

type LatestProduct = {
    id: string;
    vendor_id: string;
    created_at?: string;
    is_latest?: boolean;
};

export function getLatestProductIds<T extends LatestProduct>(
    products: T[],
    now = Date.now(),
): Set<string> {
    const cutoff = now - LATEST_PRODUCT_WINDOW_MS;
    const newestByVendor = new Map<string, T>();
    products
        .filter(product => {
            const createdAt = Date.parse(product.created_at || '');
            return Number.isFinite(createdAt) && createdAt >= cutoff && createdAt <= now;
        })
        .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''))
        .forEach(product => {
            if (!newestByVendor.has(product.vendor_id))
                newestByVendor.set(product.vendor_id, product);
        });

    return new Set(Array.from(newestByVendor.values(), product => product.id));
}

export function normalizeLatestProducts<T extends LatestProduct>(
    products: T[],
    now = Date.now(),
): T[] {
    const latestIds = getLatestProductIds(products, now);
    return products.map(product => ({
        ...product,
        is_latest: latestIds.has(product.id),
    }));
}
