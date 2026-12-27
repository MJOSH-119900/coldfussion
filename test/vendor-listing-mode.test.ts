import assert from 'node:assert/strict';
import test from 'node:test';
import { canSaveVendorProductListingType } from '../lib/vendor-listing-mode';

test('every vendor can create ready-to-buy and custom listings regardless of legacy entitlement', () => {
    assert.equal(canSaveVendorProductListingType('standard', false), true);
    assert.equal(canSaveVendorProductListingType('standard', true), true);
    assert.equal(canSaveVendorProductListingType('custom', true), true);
    assert.equal(canSaveVendorProductListingType('custom', false), true);
    assert.equal(canSaveVendorProductListingType('both', false), true);
    assert.equal(canSaveVendorProductListingType('both', true), true);
});

test('legacy products can change between listing types', () => {
    assert.equal(canSaveVendorProductListingType('standard', false, true), true);
    assert.equal(canSaveVendorProductListingType('custom', true, false), true);
    assert.equal(canSaveVendorProductListingType('unknown', false), true);
});
