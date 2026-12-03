import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicProductOwner } from '../lib/vendor-onboarding';

test('admin-owned products are publicly available without a vendor record', () => {
    assert.equal(isPublicProductOwner('admin', []), true);
});

test('vendor products require an active subscription while legacy active vendors remain supported', () => {
    const now = Date.parse('2026-12-03T00:00:00.000Z');
    const vendors = [
        { vendor_id: 'active', status: 'approved', subscription_status: 'active', subscription_expires_at: '2027-01-01T00:00:00.000Z' },
        { vendor_id: 'expired', status: 'approved', subscription_status: 'active', subscription_expires_at: '2026-12-02T00:00:00.000Z' },
        { vendor_id: 'legacy', status: 'active', access_expires_at: '2027-01-01T00:00:00.000Z' },
    ];

    assert.equal(isPublicProductOwner('active', vendors, now), true);
    assert.equal(isPublicProductOwner('expired', vendors, now), false);
    assert.equal(isPublicProductOwner('legacy', vendors, now), true);
    assert.equal(isPublicProductOwner('missing', vendors, now), false);
});
