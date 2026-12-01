export type NotificationAudience = 'customers' | 'vendors' | 'all';

export type StoreNotification = {
    id: string;
    title: string;
    message: string;
    audience: NotificationAudience;
    created_at: string;
};

export function notificationAppliesTo(notification: StoreNotification, audience: 'customers' | 'vendors') {
    return notification.audience === 'all' || notification.audience === audience;
}
