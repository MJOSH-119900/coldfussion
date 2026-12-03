export type UpgradeAnnouncement = {
    title: string;
    message: string;
    enabled: boolean;
    updated_at: string;
    expires_at?: string | null;
};

export function isUpgradeAnnouncementActive(announcement: UpgradeAnnouncement, now = Date.now()) {
    if (!announcement.enabled) return false;
    if (!announcement.expires_at) return true;
    const expiresAt = Date.parse(announcement.expires_at);
    return !Number.isFinite(expiresAt) || expiresAt > now;
}
