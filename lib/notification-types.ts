export type NotificationAudience = 'customers' | 'vendors' | 'all';

export type StoreNotification = {
    id: string;
    title: string;
    message: string;
    audience: NotificationAudience;
    created_at: string;
    expires_at?: string | null;
};

export function notificationAppliesTo(notification: StoreNotification, audience: 'customers' | 'vendors') {
    return notification.audience === 'all' || notification.audience === audience;
}

export function isNotificationActive(notification: StoreNotification, now = Date.now()) {
    if (!notification.expires_at) return true;
    const expiresAt = Date.parse(notification.expires_at);
    return !Number.isFinite(expiresAt) || expiresAt > now;
}
