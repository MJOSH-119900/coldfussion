import assert from 'node:assert/strict';
import test from 'node:test';
import { getLatestProductIds } from '../lib/latest-products';

test('Latest Drops includes the newest recent product from every seller without a global cap', () => {
    const now = Date.parse('2026-12-03T00:00:00.000Z');
    const products = Array.from({ length: 50 }, (_, index) => ({
        id: `new-${index}`,
        vendor_id: `seller-${index}`,
        created_at: new Date(now - index * 60_000).toISOString(),
    }));
    products.push(
        { id: 'older-seller-0', vendor_id: 'seller-0', created_at: new Date(now - 2 * 60 * 60 * 1000).toISOString() },
        { id: 'outside-window', vendor_id: 'seller-51', created_at: new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString() },
    );

    const latestIds = getLatestProductIds(products, now);

    assert.equal(latestIds.size, 50);
    for (let index = 0; index < 50; index++) assert.equal(latestIds.has(`new-${index}`), true);
    assert.equal(latestIds.has('older-seller-0'), false);
    assert.equal(latestIds.has('outside-window'), false);
});
