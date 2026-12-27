'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../../components/ToastProvider';
import { isNotificationActive, type NotificationAudience, type StoreNotification } from '../../../../lib/notification-types';
import { createStoreNotificationAction, deleteStoreNotificationAction, getAdminNotificationsAction } from '../actions';

const audienceLabels: Record<NotificationAudience, string> = { customers: 'Customers / storefront users', vendors: 'Vendors', all: 'Everyone' };

export default function NotificationManager() {
    const [notifications, setNotifications] = useState<StoreNotification[]>([]);
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [audience, setAudience] = useState<NotificationAudience>('all');
    const [expiresAt, setExpiresAt] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const { notify, confirm } = useToast();

    const reload = useCallback(async () => {
        setError('');
        try { setNotifications(await getAdminNotificationsAction()); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load notifications.'); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { queueMicrotask(() => { void reload(); }); }, [reload]);

    const publish = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const result = await createStoreNotificationAction({
                title,
                message,
                audience,
                expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
            });
            if (!result.success) throw new Error(result.error);
            setTitle(''); setMessage(''); setExpiresAt('');
            await reload();
            notify('success', 'Your announcement is now visible to the selected audience.', 'Notification published');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not publish notification.');
        } finally { setSaving(false); }
    };

    const remove = async (item: StoreNotification) => {
        if (!await confirm({ title: 'Delete notification?', message: `Remove “${item.title}” from recipients’ notification lists?`, confirmText: 'Delete notification', danger: true })) return;
        try {
            const result = await deleteStoreNotificationAction(item.id);
            if (!result.success) throw new Error('Could not delete notification.');
            setNotifications(current => current.filter(row => row.id !== item.id));
            notify('success', 'The notification was deleted.', 'Notification deleted');
        } catch (cause) { notify('error', cause instanceof Error ? cause.message : 'Could not delete notification.', 'Delete failed'); }
    };

    return <div className="space-y-5">
        <div><h2 className="text-2xl font-black">Notifications</h2><p className="mt-1 text-sm text-slate-500">Publish announcements to storefront users, vendors, or everyone. Recipients see them from the bell icon.</p></div>
        <form onSubmit={publish} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-black">Create announcement</h3>
            <label className="mt-4 block text-sm font-semibold">Title<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3" placeholder="For example: Holiday delivery update"/></label>
            <label className="mt-4 block text-sm font-semibold">Message<textarea required rows={4} maxLength={2000} value={message} onChange={event => setMessage(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3" placeholder="Write the announcement…"/></label>
            <label className="mt-4 block text-sm font-semibold">Remove from recipients’ notifications at (optional)<input type="datetime-local" value={expiresAt} onChange={event => setExpiresAt(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 px-4 py-3"/><span className="mt-1 block text-xs font-normal text-slate-500">Leave blank to keep it visible until you delete it.</span></label>
            <fieldset className="mt-4"><legend className="text-sm font-bold">Send to</legend><div className="mt-2 flex flex-wrap gap-2">{(Object.keys(audienceLabels) as NotificationAudience[]).map(option => <label key={option} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${audience === option ? 'border-violet-400 bg-violet-50 text-violet-900' : 'border-slate-200 text-slate-700'}`}><input type="radio" name="notification-audience" value={option} checked={audience === option} onChange={() => setAudience(option)} className="accent-violet-700"/>{audienceLabels[option]}</label>)}</div></fieldset>
            {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            <button type="submit" disabled={saving} className="mt-4 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{saving ? 'Publishing…' : 'Publish notification'}</button>
        </form>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-black">Published notifications</h3><span className="text-xs text-slate-500">Up to 100 are kept</span></div>
            {loading ? <p className="mt-4 text-sm text-slate-500">Loading announcements…</p> : notifications.length ? <div className="mt-4 space-y-3">{notifications.map(item => {
                const expiry = item.expires_at ? new Date(item.expires_at) : null;
                const validExpiry = expiry && Number.isFinite(expiry.getTime());
                const expired = validExpiry && !isNotificationActive(item);
                return <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h4 className="font-bold">{item.title}</h4><span className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-800">{audienceLabels[item.audience]}</span>{expired && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">Expired</span>}</div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{item.message}</p><time className="mt-2 block text-xs text-slate-400" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>{validExpiry && <p className="mt-1 text-xs text-slate-500">Removes from recipients’ notifications: {expiry.toLocaleString()}</p>}</div><button type="button" onClick={() => void remove(item)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50">Delete</button></article>;
            })}</div> : <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No announcements have been published.</p>}
        </section>
    </div>;
}
