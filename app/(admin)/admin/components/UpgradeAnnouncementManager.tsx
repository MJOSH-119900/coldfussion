'use client';
import { useEffect, useState } from 'react';
import { deleteUpgradeAnnouncementAction, getUpgradeAnnouncementAction, saveUpgradeAnnouncementAction } from '../actions';
import { useToast } from '../../../components/ToastProvider';
import { isUpgradeAnnouncementActive, type UpgradeAnnouncement } from '../../../../lib/upgrade-announcement-types';

const EMPTY_ANNOUNCEMENT: UpgradeAnnouncement = {
    title: '',
    message: '',
    enabled: false,
    updated_at: '',
    expires_at: null,
};

function toLocalDateTime(value?: string | null) {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function UpgradeAnnouncementManager() {
    const [announcement, setAnnouncement] = useState(EMPTY_ANNOUNCEMENT);
    const [savedAnnouncement, setSavedAnnouncement] = useState(EMPTY_ANNOUNCEMENT);
    const [expiresAt, setExpiresAt] = useState('');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const { notify, confirm } = useToast();

    useEffect(() => {
        let active = true;
        const load = async () => {
            setLoading(true);
            setLoadError('');
            try {
                const value = await getUpgradeAnnouncementAction();
                if (active) {
                    setAnnouncement(value);
                    setSavedAnnouncement(value);
                    setExpiresAt(toLocalDateTime(value.expires_at));
                }
            } catch (error) {
                if (active) {
                    const message = error instanceof Error ? error.message : 'Could not load the announcement.';
                    setLoadError(message);
                    notify('error', message, 'Announcement loading failed');
                }
            } finally {
                if (active) setLoading(false);
            }
        };
        void load();
        return () => { active = false; };
    }, [notify]);

    async function save(enabled: boolean, source = announcement, expiryInput = expiresAt) {
        setSaving(true);
        try {
            const expiresAtValue = expiryInput ? new Date(expiryInput).toISOString() : null;
            const result = await saveUpgradeAnnouncementAction(source.title, source.message, enabled, expiresAtValue);
            if (!result.success || !result.announcement) {
                notify('error', result.error || 'Could not save the announcement.', 'Announcement not saved');
                return;
            }
            setAnnouncement(result.announcement);
            setSavedAnnouncement(result.announcement);
            setExpiresAt(toLocalDateTime(result.announcement.expires_at));
            notify('success', enabled ? 'The upgrade message is now visible to shoppers and vendors.' : 'The upgrade message has been unpublished.', 'Announcement saved');
        }
        catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not save the announcement.', 'Announcement not saved');
        }
        finally {
            setSaving(false);
        }
    }

    async function remove() {
        if (!await confirm({ title: 'Delete upgrade announcement?', message: `Permanently remove “${savedAnnouncement.title}” and its expiry setting?`, confirmText: 'Delete announcement', danger: true })) return;
        setDeleting(true);
        try {
            const result = await deleteUpgradeAnnouncementAction();
            if (!result.success || !result.announcement) {
                notify('error', result.error || 'Could not delete the announcement.', 'Announcement not deleted');
                return;
            }
            setAnnouncement(result.announcement);
            setSavedAnnouncement(result.announcement);
            setExpiresAt('');
            notify('success', 'The upgrade announcement was deleted.', 'Announcement deleted');
        } catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not delete the announcement.', 'Announcement not deleted');
        } finally {
            setDeleting(false);
        }
    }

    const currentActive = isUpgradeAnnouncementActive(savedAnnouncement);
    const currentExpired = Boolean(savedAnnouncement.enabled && savedAnnouncement.expires_at && !currentActive);
    const hasSavedAnnouncement = Boolean(savedAnnouncement.title || savedAnnouncement.message);

    return <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-xl font-black">Upgrade announcement</h2>
      <p className="mt-1 text-sm text-slate-500">Publish an in-app notice shown on the storefront and vendor dashboard. This does not send email or SMS.</p>
      {loading ? <p role="status" className="mt-5 text-sm text-slate-500">Loading announcement…</p> : loadError ? <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><p>Could not load announcement settings: {loadError}</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold">Reload page</button></div> : <>
        <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-slate-900">Current announcement</h3>
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${currentActive ? 'bg-emerald-100 text-emerald-800' : currentExpired ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800'}`}>{currentActive ? 'Published' : currentExpired ? 'Expired' : 'Unpublished'}</span>
          </div>
          {hasSavedAnnouncement
            ? <><h4 className="mt-3 font-bold text-slate-900">{savedAnnouncement.title || 'Untitled announcement'}</h4><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{savedAnnouncement.message || 'No message.'}</p>{savedAnnouncement.expires_at && <p className="mt-2 text-xs text-slate-500">Expires {new Date(savedAnnouncement.expires_at).toLocaleString()}</p>}</>
            : <p className="mt-2 text-sm text-slate-500">There is no saved upgrade announcement.</p>}
          {hasSavedAnnouncement && <div className="mt-4 flex flex-wrap gap-2">
            {savedAnnouncement.enabled && <button type="button" disabled={saving || deleting} onClick={() => void save(false, savedAnnouncement, toLocalDateTime(savedAnnouncement.expires_at))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Unpublish</button>}
            <button type="button" disabled={saving || deleting} onClick={() => void remove()} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">{deleting ? 'Deleting…' : 'Delete announcement'}</button>
          </div>}
        </section>
        <label className="mt-5 block text-sm font-semibold">Title<input maxLength={100} value={announcement.title} onChange={event => setAnnouncement(current => ({ ...current, title: event.target.value }))} placeholder="Store upgrade notice" className="mt-1 w-full rounded-xl border px-3 py-3"/></label>
        <label className="mt-4 block text-sm font-semibold">Message<textarea maxLength={2000} rows={5} value={announcement.message} onChange={event => setAnnouncement(current => ({ ...current, message: event.target.value }))} placeholder="Let shoppers and vendors know what is changing…" className="mt-1 w-full rounded-xl border px-3 py-3"/></label>
        <p className="mt-1 text-xs text-slate-500">{announcement.message.length}/2,000 characters</p>
        <label className="mt-4 block text-sm font-semibold">Remove from storefront and vendor dashboard at (optional)<input type="datetime-local" value={expiresAt} min={toLocalDateTime(new Date().toISOString())} onChange={event => setExpiresAt(event.target.value)} className="mt-1 block w-full rounded-xl border px-3 py-3"/><span className="mt-1 block text-xs font-normal text-slate-500">Leave blank for no expiry. Expired announcements stay here until deleted, but are no longer shown to users.</span></label>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" disabled={saving || deleting} onClick={() => void save(true)} className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : currentActive ? 'Save and publish changes' : 'Publish announcement'}</button>
        </div>
      </>}
    </section>;
}
