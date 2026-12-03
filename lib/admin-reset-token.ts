import { createHmac, timingSafeEqual } from 'node:crypto';

export const ADMIN_RESET_BACKUP_COOKIE = 'admin_reset_backup';
export const ADMIN_RESET_BACKUP_TTL_SECONDS = 15 * 60;

export function createAdminResetBackupToken(userId: string, secret: string, now = Date.now()) {
    const payload = `${userId}:${now}`;
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}:${signature}`).toString('base64url');
}

export function verifyAdminResetBackupToken(
    token: string,
    userId: string,
    secret: string,
    now = Date.now(),
) {
    let decoded: string;
    try {
        decoded = Buffer.from(token, 'base64url').toString('utf8');
    }
    catch {
        return false;
    }

    const [tokenUserId, issuedAtValue, signature, ...extra] = decoded.split(':');
    const issuedAt = Number(issuedAtValue);
    if (extra.length || tokenUserId !== userId || !Number.isSafeInteger(issuedAt) ||
        issuedAt > now || now - issuedAt > ADMIN_RESET_BACKUP_TTL_SECONDS * 1000 ||
        !/^[a-f0-9]{64}$/.test(signature || '')) {
        return false;
    }

    const payload = `${tokenUserId}:${issuedAtValue}`;
    const expected = createHmac('sha256', secret).update(payload).digest();
    const received = Buffer.from(signature, 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
}
