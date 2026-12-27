'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getVendorNotificationsAction } from '../../(admin)/admin/actions';
import { getStorefrontNotificationsAction } from './public-actions';
import type { StoreNotification } from '../../../lib/notification-types';
import { FaBell } from 'react-icons/fa6';

export default function NotificationBell({ audience = 'customers' }: { audience?: 'customers' | 'vendors' }) {
    const [notifications, setNotifications] = useState<StoreNotification[]>([]);
    const [readIds, setReadIds] = useState<string[]>([]);
    const [open, setOpen] = useState(false);
    const [failed, setFailed] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const storageKey = `store-notifications-read-${audience}`;

    const refresh = useCallback(async () => {
        try {
            const rows = audience === 'vendors' ? await getVendorNotificationsAction() : await getStorefrontNotificationsAction();
            setNotifications(rows);
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, [audience]);

    useEffect(() => {
        try {
            const saved = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
        if (Array.isArray(saved)) queueMicrotask(() => setReadIds(saved.filter((id): id is string => typeof id === 'string')));
        } catch { queueMicrotask(() => setReadIds([])); }
        queueMicrotask(() => { void refresh(); });
        const timer = window.setInterval(() => void refresh(), 60_000);
        return () => window.clearInterval(timer);
    }, [refresh, storageKey]);

    useEffect(() => {
        if (!open) return;
        const closeOnOutsidePointer = (event: PointerEvent) => {
            if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsidePointer);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsidePointer);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [open]);

    const markRead = (ids: string[]) => {
        const next = Array.from(new Set([...readIds, ...ids]));
        setReadIds(next);
        try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Notifications remain readable without local storage. */ }
    };
    const unreadCount = notifications.filter(item => !readIds.includes(item.id)).length;

    return <div ref={containerRef} className="relative">
        <button type="button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} title="Notifications" aria-expanded={open} aria-controls="store-notification-panel" onClick={() => setOpen(current => !current)} className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-violet-700 shadow-sm transition hover:border-violet-300 hover:text-violet-900">
            <FaBell aria-hidden="true" className="h-5 w-5"/>
            {unreadCount > 0 && <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
        {open && <section id="store-notification-panel" aria-label="Notifications" className="absolute right-0 top-12 z-50 w-[min(92vw,24rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white text-left text-slate-900 shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><div><h2 className="font-black">Notifications</h2><p className="text-xs text-slate-500">{unreadCount ? `${unreadCount} unread` : 'You are all caught up'}</p></div>{unreadCount > 0 && <button type="button" onClick={() => markRead(notifications.map(item => item.id))} className="text-xs font-bold text-violet-700 hover:underline">Mark all read</button>}</header>
            <div className="max-h-[min(65vh,28rem)] overflow-y-auto">
                {failed && <p role="status" className="p-4 text-sm text-rose-700">Could not load notifications. <button type="button" onClick={() => void refresh()} className="font-bold underline">Try again</button></p>}
                {!failed && notifications.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No announcements yet.</p>}
                {notifications.map(item => <article key={item.id} className={`border-b border-slate-100 px-4 py-3 last:border-0 ${readIds.includes(item.id) ? '' : 'bg-violet-50/60'}`}>
                    <div className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${readIds.includes(item.id) ? 'bg-slate-300' : 'bg-violet-600'}`}/><div className="min-w-0"><h3 className="text-sm font-bold">{item.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600">{item.message}</p><time className="mt-2 block text-[11px] text-slate-400" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div></div>
                    {!readIds.includes(item.id) && <button type="button" onClick={() => markRead([item.id])} className="ml-4 mt-2 text-xs font-bold text-violet-700 hover:underline">Mark as read</button>}
                </article>)}
            </div>
        </section>}
    </div>;
}
