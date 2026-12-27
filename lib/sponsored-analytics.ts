import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { readJson, updateJson } from './json-store';
import type { Product } from '../app/(public)/components/types/store';

export type SponsoredEventType = 'sponsored_impression' | 'sponsored_click';
type AnalyticsEvent = { event_id: string; type: string; product_id: string; vendor_id: string; visitor_id: string; timestamp: string };

export async function recordSponsoredEvent(input: {
    type: SponsoredEventType;
    productId: string;
    visitorId: string;
    featuredUntil: string;
}) {
    const productId = input.productId.trim().slice(0, 100);
    const visitorId = input.visitorId.trim().slice(0, 100);
    const products = await readJson<Product[]>('products.json', []);
    const product = products.find(item => item.id === productId);
    const expiresAt = Date.parse(input.featuredUntil);
    if (!product || !visitorId || !product.is_featured || product.featured_until !== input.featuredUntil || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        return { success: false as const, duplicate: false };
    }

    // Hash the per-tab identifier together with the boost expiry so a new boost
    // for the same product starts a fresh, privacy-preserving campaign count.
    const campaignVisitorId = createHash('sha256')
        .update(`${input.featuredUntil}:${visitorId}`)
        .digest('hex')
        .slice(0, 40);
    const timestamp = new Date().toISOString();
    let duplicate = false;
    await updateJson<AnalyticsEvent[]>('analytics.json', events => {
        if (events.some(event => event.type === input.type && event.product_id === productId && event.visitor_id === campaignVisitorId)) {
            duplicate = true;
            return events;
        }
        return [...events, {
            event_id: `sponsored-${randomUUID()}`,
            type: input.type,
            product_id: productId,
            vendor_id: product.vendor_id,
            visitor_id: campaignVisitorId,
            timestamp,
        }];
    }, []);

    return { success: true as const, duplicate };
}
