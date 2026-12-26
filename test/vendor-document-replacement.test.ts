import assert from 'node:assert/strict';
import test from 'node:test';
import {
    approveVendorVerificationReplacement,
    requestAnotherVendorVerificationUpload,
    requestVendorVerificationReplacement,
    submitVendorVerificationReplacement,
    type VendorVerificationReplacementState,
} from '../lib/vendor-document-replacement';

function state(overrides: Partial<VendorVerificationReplacementState> = {}): VendorVerificationReplacementState {
    return {
        verificationDocPath: 'vendor/applications/original.pdf',
        verificationDocType: 'NIN',
        verificationReplacementStatus: 'none',
        verificationReplacementReason: '',
        verificationReplacementPath: '',
        verificationReplacementDocType: '',
        verificationReplacementRequestedAt: null,
        verificationReplacementRequestedBy: '',
        verificationReplacementSubmittedAt: null,
        verificationReplacementReviewedAt: null,
        verificationReplacementAdminNote: '',
        ...overrides,
    };
}

test('a replacement request keeps the active document and prevents duplicate in-flight requests', () => {
    const requested = requestVendorVerificationReplacement(state(), 'Upload the correct document.', '2026-12-10T12:00:00Z', 'admin@example.com');
    assert.equal(requested.success, true);
    if (!requested.success) return;
    assert.equal(requested.update.verificationReplacementStatus, 'required');
    assert.equal(requested.update.verificationDocPath, undefined);
    assert.equal(requestVendorVerificationReplacement(state({ verificationReplacementStatus: 'required' }), 'Reason', 'now', 'admin').success, false);
});

test('only a requested replacement can be submitted and approved; approval switches the active file', () => {
    const submitted = submitVendorVerificationReplacement(
        state({ verificationReplacementStatus: 'required' }),
        'vendor/replacements/new.pdf',
        'CAC',
        '2026-12-10T12:01:00Z',
    );
    assert.equal(submitted.success, true);
    if (!submitted.success) return;
    const approved = approveVendorVerificationReplacement(state({
        verificationReplacementStatus: 'submitted',
        verificationReplacementPath: 'vendor/replacements/new.pdf',
        verificationReplacementDocType: 'CAC',
    }), '2026-12-10T12:02:00Z');
    assert.equal(approved.success, true);
    if (!approved.success) return;
    assert.equal(approved.update.verificationDocPath, 'vendor/replacements/new.pdf');
    assert.equal(approved.update.verificationDocType, 'CAC');
    assert.equal(approved.update.verificationReplacementPath, 'vendor/applications/original.pdf');
});

test('a returned replacement preserves the active document and requires another upload', () => {
    const returned = requestAnotherVendorVerificationUpload(state({
        verificationReplacementStatus: 'submitted',
        verificationReplacementPath: 'vendor/replacements/bad.pdf',
    }), 'Please upload a readable document.', '2026-12-10T12:03:00Z');
    assert.equal(returned.success, true);
    if (!returned.success) return;
    assert.equal(returned.update.verificationReplacementStatus, 'required');
    assert.equal(returned.update.verificationDocPath, undefined);
    assert.equal(returned.update.verificationReplacementAdminNote, 'Please upload a readable document.');
});
