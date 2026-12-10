import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeVendorWhatsAppNumber } from '../lib/vendor-phone-number';

test('formats a Nigerian local WhatsApp number as an international number', () => {
    assert.equal(normalizeVendorWhatsAppNumber('0803 123 4567', 'NG'), '+2348031234567');
});

test('handles a local number without a trunk prefix', () => {
    assert.equal(normalizeVendorWhatsAppNumber('8031234567', 'NG'), '+2348031234567');
});

test('keeps country-specific significant zeroes when parsing international numbers', () => {
    assert.equal(normalizeVendorWhatsAppNumber('0212345678', 'IT'), '+390212345678');
});

test('rejects incomplete or impossible phone numbers', () => {
    assert.equal(normalizeVendorWhatsAppNumber('123', 'NG'), null);
});
