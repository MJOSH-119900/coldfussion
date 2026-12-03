import assert from 'node:assert/strict';
import test from 'node:test';
import { ADMIN_RESET_BACKUP_TTL_SECONDS, createAdminResetBackupToken, verifyAdminResetBackupToken } from '../lib/admin-reset-token';

const userId = 'super-admin-id';
const secret = 'test-secret';
const issuedAt = 1_800_000_000_000;

test('factory reset backup proof is bound to the admin and expires', () => {
    const token = createAdminResetBackupToken(userId, secret, issuedAt);

    assert.equal(verifyAdminResetBackupToken(token, userId, secret, issuedAt + 1), true);
    assert.equal(verifyAdminResetBackupToken(token, 'another-admin', secret, issuedAt + 1), false);
    assert.equal(verifyAdminResetBackupToken(token, userId, 'wrong-secret', issuedAt + 1), false);
    assert.equal(verifyAdminResetBackupToken(token, userId, secret, issuedAt + ADMIN_RESET_BACKUP_TTL_SECONDS * 1000 + 1), false);
});

test('factory reset backup proof rejects tampered and malformed tokens', () => {
    const token = createAdminResetBackupToken(userId, secret, issuedAt);
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;

    assert.equal(verifyAdminResetBackupToken(tampered, userId, secret, issuedAt + 1), false);
    assert.equal(verifyAdminResetBackupToken('not-a-token', userId, secret, issuedAt + 1), false);
});
