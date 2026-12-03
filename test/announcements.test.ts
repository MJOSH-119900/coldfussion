import assert from 'node:assert/strict';
import test from 'node:test';
import { isUpgradeAnnouncementActive, type UpgradeAnnouncement } from '../lib/upgrade-announcement-types';

const announcement: UpgradeAnnouncement = {
    title: 'Upgrade notice',
    message: 'A new upgrade is available.',
    enabled: true,
    updated_at: '2026-01-01T00:00:00.000Z',
};

test('upgrade announcements without an expiry remain active while enabled', () => {
    assert.equal(isUpgradeAnnouncementActive(announcement), true);
    assert.equal(isUpgradeAnnouncementActive({ ...announcement, enabled: false }), false);
});

test('expired upgrade announcements are not active', () => {
    const expiresAt = '2026-01-02T00:00:00.000Z';

    assert.equal(isUpgradeAnnouncementActive({ ...announcement, expires_at: expiresAt }, Date.parse('2026-01-01T23:59:59.999Z')), true);
    assert.equal(isUpgradeAnnouncementActive({ ...announcement, expires_at: expiresAt }, Date.parse(expiresAt)), false);
});
