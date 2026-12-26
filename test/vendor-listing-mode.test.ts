import assert from 'node:assert/strict';
import test from 'node:test';
import { canSaveVendorProductListingType } from '../lib/vendor-listing-mode';

test('only the both-listing entitlement can create either listing type', () => {
    assert.equal(canSaveVendorProductListingType('standard', false), true);
    assert.equal(canSaveVendorProductListingType('standard', true), false);
    assert.equal(canSaveVendorProductListingType('custom', true), true);
    assert.equal(canSaveVendorProductListingType('custom', false), false);
    assert.equal(canSaveVendorProductListingType('both', false), true);
    assert.equal(canSaveVendorProductListingType('both', true), true);
});

test('a vendor can correct a legacy listing to their permitted mode without granting both modes', () => {
    assert.equal(canSaveVendorProductListingType('standard', false, true), true);
    assert.equal(canSaveVendorProductListingType('custom', true, false), true);
    assert.equal(canSaveVendorProductListingType('standard', true, false), false);
});

test('missing or invalid listing entitlements fail closed', () => {
    assert.equal(canSaveVendorProductListingType('', true), false);
    assert.equal(canSaveVendorProductListingType('unknown', false), false);
});
