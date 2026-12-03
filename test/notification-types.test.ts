import assert from 'node:assert/strict';
import test from 'node:test';
import { isNotificationActive, type StoreNotification } from '../lib/notification-types';

const notification: StoreNotification = {
    id: 'notice-1',
    title: 'Store update',
    message: 'A store update.',
    audience: 'all',
    created_at: '2026-01-01T00:00:00.000Z',
};

test('notifications without an expiry remain active', () => {
    assert.equal(isNotificationActive(notification, Date.parse('2026-01-02T00:00:00.000Z')), true);
});

test('notifications become inactive at their expiry time', () => {
    const expiresAt = '2026-01-02T00:00:00.000Z';

    assert.equal(isNotificationActive({ ...notification, expires_at: expiresAt }, Date.parse('2026-01-01T23:59:59.999Z')), true);
    assert.equal(isNotificationActive({ ...notification, expires_at: expiresAt }, Date.parse(expiresAt)), false);
});

test('an invalid legacy expiry does not hide a notification', () => {
    assert.equal(isNotificationActive({ ...notification, expires_at: 'invalid' }), true);
});
