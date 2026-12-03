export type CategoryCapacityRequest = { requestedValue: string };

export type ProductSlotCapacityError = 'category_full' | 'shared_slots_full';

type CategorySlotGrant = { category: string; baseline: number; quantity: number };

function grantsFromRequests(requests: CategoryCapacityRequest[]) {
    const grants: CategorySlotGrant[] = [];
    for (const request of requests) {
        try {
            const purchase = JSON.parse(request.requestedValue) as {
                category_slot_grants?: Record<string, { baseline?: number; quantity?: number }>;
            };
            for (const [category, grant] of Object.entries(purchase.category_slot_grants || {})) {
                const baseline = Number(grant?.baseline);
                const quantity = Number(grant?.quantity);
                if (Number.isInteger(baseline) && baseline >= 0 && Number.isInteger(quantity) && quantity > 0)
                    grants.push({ category, baseline, quantity });
            }
        } catch { /* Ignore legacy requests without category grant metadata. */ }
    }
    return grants;
}

export function categorySlotLimitsFromRequests(requests: CategoryCapacityRequest[]) {
    const limits: Record<string, number> = {};
    for (const request of requests) {
        try {
            const purchase = JSON.parse(request.requestedValue) as { category_slot_limits?: Record<string, unknown> };
            for (const [category, value] of Object.entries(purchase.category_slot_limits || {})) {
                const limit = Number(value);
                if (Number.isInteger(limit) && limit > 0) limits[category] = Math.max(limits[category] || 0, limit);
            }
        } catch { /* Ignore legacy requests without category slot limits. */ }
    }
    return limits;
}

export function productSlotCapacityError(input: {
    requests: CategoryCapacityRequest[];
    categoryCounts: Record<string, number>;
    currentProductCount: number;
    category: string;
    maxProducts: number;
}): ProductSlotCapacityError | null {
    const categoryLimit = categorySlotLimitsFromRequests(input.requests)[input.category];
    const categoryCount = input.categoryCounts[input.category] || 0;
    if (categoryLimit !== undefined && categoryCount >= categoryLimit) return 'category_full';

    const grants = grantsFromRequests(input.requests);
    const addonCapacity = grants.reduce((total, grant) => total + grant.quantity, 0);
    const nextCategoryCounts = { ...input.categoryCounts, [input.category]: categoryCount + 1 };
    const reservedAfter = grants.reduce((total, grant) => total + Math.min(
        Math.max(0, (nextCategoryCounts[grant.category] || 0) - grant.baseline),
        grant.quantity,
    ), 0);
    const sharedProductsAfter = input.currentProductCount + 1 - reservedAfter;
    const sharedCapacity = Math.max(0, input.maxProducts - addonCapacity);
    return sharedProductsAfter > sharedCapacity ? 'shared_slots_full' : null;
}
