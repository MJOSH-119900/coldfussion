import assert from 'node:assert/strict';
import test from 'node:test';
import { productSlotCapacityError } from '../lib/vendor-product-capacity';

function grant(category: string, baseline: number, quantity: number, limit: number) {
    return { requestedValue: JSON.stringify({
        category_slot_limits: { [category]: limit },
        category_slot_grants: { [category]: { baseline, quantity } },
    }) };
}

test('keeps approved category slots reserved from other categories after some are used', () => {
    const requests = [grant('Electronics and Technology', 0, 5, 5)];
    assert.equal(productSlotCapacityError({
        requests,
        categoryCounts: { 'Electronics and Technology': 3, 'Fashion and Apparel': 5 },
        currentProductCount: 8,
        category: 'Fashion and Apparel',
        maxProducts: 10,
    }), 'shared_slots_full');
});

test('allows use of the remaining slots in the approved category', () => {
    const requests = [grant('Electronics and Technology', 0, 5, 5)];
    assert.equal(productSlotCapacityError({
        requests,
        categoryCounts: { 'Electronics and Technology': 3, 'Fashion and Apparel': 5 },
        currentProductCount: 8,
        category: 'Electronics and Technology',
        maxProducts: 10,
    }), null);
});

test('sequential slot packs reserve disjoint ranges instead of counting old products twice', () => {
    const requests = [
        grant('Electronics and Technology', 0, 5, 5),
        grant('Electronics and Technology', 5, 5, 10),
    ];
    assert.equal(productSlotCapacityError({
        requests,
        categoryCounts: { 'Electronics and Technology': 8, 'Fashion and Apparel': 5 },
        currentProductCount: 13,
        category: 'Electronics and Technology',
        maxProducts: 15,
    }), null);
    assert.equal(productSlotCapacityError({
        requests,
        categoryCounts: { 'Electronics and Technology': 8, 'Fashion and Apparel': 5 },
        currentProductCount: 13,
        category: 'Fashion and Apparel',
        maxProducts: 15,
    }), 'shared_slots_full');
});

test('rejects a product after its category grant is fully used', () => {
    assert.equal(productSlotCapacityError({
        requests: [grant('Electronics and Technology', 0, 5, 5)],
        categoryCounts: { 'Electronics and Technology': 5 },
        currentProductCount: 5,
        category: 'Electronics and Technology',
        maxProducts: 10,
    }), 'category_full');
});
