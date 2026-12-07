'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '../../../components/ToastProvider';

const MAX_BACKUP_SIZE = 100 * 1024 * 1024;

export default function BackupManager({ isSuperAdmin = false }: { isSuperAdmin?: boolean }) {
    const [file, setFile] = useState<File | null>(null);
    const [restoring, setRestoring] = useState(false);
    const [backupDownloading, setBackupDownloading] = useState(false);
    const [backupReady, setBackupReady] = useState(false);
    const [wipeConfirmation, setWipeConfirmation] = useState('');
    const [resetting, setResetting] = useState(false);
    const [restoreWarning, setRestoreWarning] = useState('');
    const { notify, confirm } = useToast();
    const router = useRouter();

    async function downloadBackup() {
        if (isSuperAdmin) {
            setBackupReady(false);
            setWipeConfirmation('');
        }
        setBackupDownloading(true);
        try {
            const response = await fetch('/api/admin/backup', { cache: 'no-store' });
            if (!response.ok) {
                let message = 'Backup could not be created.';
                try {
                    const result = await response.json() as { error?: string };
                    message = result.error || message;
                }
                catch {
                    message = `Backup download failed (${response.status}).`;
                }
                throw new Error(message);
            }

            const blob = await response.blob();
            if (!blob.size)
                throw new Error('The backup file was empty.');
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const disposition = response.headers.get('content-disposition');
            link.href = objectUrl;
            link.download = disposition?.match(/filename="([^"]+)"/)?.[1] || 'fussion-backup.zip';
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
            if (isSuperAdmin) {
                setBackupReady(true);
                setWipeConfirmation('');
            }
            notify('success', 'Keep this full backup private. It includes store records and uploaded files, but not login accounts or deployment secrets.', 'Backup downloaded');
        }
        catch (error) {
            notify('error', error instanceof Error ? error.message : 'Backup could not be downloaded.', 'Backup failed');
        }
        finally {
            setBackupDownloading(false);
        }
    }

    async function restoreBackup() {
        if (!file) {
            notify('error', 'Choose a ZIP backup file first.', 'No backup selected');
            return;
        }
        if (file.size > MAX_BACKUP_SIZE) {
            notify('error', 'Backup files must be smaller than 100 MB.', 'Backup too large');
            return;
        }
        const accepted = await confirm({
            title: 'Restore this backup?',
            message: 'This replaces current store data and uploaded files. Supabase login accounts, passwords, and active sessions are not included in the backup and will not be changed.',
            confirmText: 'Restore backup',
            cancelText: 'Cancel',
            danger: true,
        });
        if (!accepted)
            return;

        setRestoring(true);
        try {
            const response = await fetch('/api/admin/backup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/zip' },
                body: file,
            });
            const result = await response.json() as { success?: boolean; error?: string; dataFiles?: number; uploadFiles?: number; warning?: string };
            if (!response.ok || !result.success)
                throw new Error(result.error || 'Backup restore failed.');
            setFile(null);
            setRestoreWarning(result.warning || '');
            notify('success', `Restored ${result.dataFiles} data files and ${result.uploadFiles} uploads.`, 'Backup restored');
            router.refresh();
        }
        catch (error) {
            notify('error', error instanceof Error ? error.message : 'Backup restore failed.', 'Restore failed');
        }
        finally {
            setRestoring(false);
        }
    }

    async function resetSite() {
        if (!backupReady || wipeConfirmation !== 'WIPE')
            return;
        const accepted = await confirm({
            title: 'Reset the site and clear storefront content?',
            message: 'This removes all store records, settings, storefront content, uploads, and other login accounts. Custom order agreement records and PDFs are preserved, as is your current super-admin login. Download a backup first; login accounts are not in the backup.',
            confirmText: 'Reset site data',
            cancelText: 'Keep current data',
            danger: true,
        });
        if (!accepted)
            return;

        setResetting(true);
        try {
            const response = await fetch('/api/admin/site-reset', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirmation: wipeConfirmation }),
            });
            const result = await response.json() as { success?: boolean; error?: string; storageFilesRemoved?: number; deletedAccounts?: number };
            if (response.status === 428) {
                setBackupReady(false);
                setWipeConfirmation('');
            }
            if (!response.ok || !result.success)
                throw new Error(result.error || 'Factory reset failed.');
            setBackupReady(false);
            setWipeConfirmation('');
            setFile(null);
            notify('success', `Site reset complete. Cleared local uploads and ${result.storageFilesRemoved || 0} cloud files, and deleted ${result.deletedAccounts || 0} other login accounts. Custom agreement records and PDFs were preserved; your super-admin login remains.`, 'Site reset');
            router.refresh();
        }
        catch (error) {
            notify('error', error instanceof Error ? error.message : 'Factory reset failed.', 'Reset failed');
        }
        finally {
            setResetting(false);
        }
    }

    return <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-xl font-black">Backup and restore</h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">Download or restore a ZIP of store records and uploaded files. Backups can include private vendor verification documents; keep them secure. Supabase login accounts and deployment secrets are not included.</p>
      <button type="button" disabled={backupDownloading} onClick={() => void downloadBackup()} className="mt-5 inline-flex rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">{backupDownloading ? 'Preparing backup…' : 'Download full backup'}</button>
      <div className="mt-8 border-t border-slate-200 pt-6">
        <h3 className="font-black">Restore a backup</h3>
        <p className="mt-1 text-sm text-slate-500">Restore replaces store data and uploaded files. Supabase login accounts and deployment secrets are not part of the backup.</p>
        <input type="file" accept=".zip,application/zip" onChange={event => setFile(event.target.files?.[0] || null)} className="mt-4 block w-full rounded-xl border border-slate-200 px-3 py-3 text-sm"/>
        {file && <p className="mt-2 text-xs text-slate-500">{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</p>}
        <button type="button" disabled={!file || restoring} onClick={() => void restoreBackup()} className="mt-4 rounded-xl border border-red-300 bg-red-50 px-5 py-3 text-sm font-bold text-red-700 disabled:opacity-50">{restoring ? 'Restoring…' : 'Restore selected backup'}</button>
        {restoreWarning && <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Backup restored, but cleanup needs attention: {restoreWarning}</p>}
      </div>
      {isSuperAdmin && <div className="mt-8 border-t border-red-200 pt-6">
        <h3 className="font-black text-red-900">Reset site content and accounts</h3>
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">
          <p className="font-bold">This permanently erases:</p>
          <ul className="mt-1 list-disc pl-5">
            <li>Products, vendors, applications, orders, reports, analytics, inbox messages, reviews, announcements, and store settings</li>
            <li>About, branding, banner, and music content, local uploads, shared Supabase Storage files, and private vendor application documents</li>
            <li>All other Supabase login accounts; your current super-admin account is kept</li>
          </ul>
          <p className="mt-2">Custom order agreement records and PDFs, database schema, deployment secrets, and your current super-admin login are kept. Agreement PDFs stay in private storage. Download and securely keep a full backup before continuing; login accounts are not included in backups.</p>
        </div>
        <button type="button" disabled={backupDownloading} onClick={() => void downloadBackup()} className="mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 disabled:opacity-50">{backupDownloading ? 'Preparing backup…' : backupReady ? 'Download another backup' : 'Download backup to unlock reset'}</button>
        {backupReady && <p role="status" className="mt-2 text-sm text-emerald-800">Backup prepared. Type WIPE below within 15 minutes to enable the reset.</p>}
        <label htmlFor="factory-reset-confirmation" className="mt-4 block text-sm font-bold text-slate-800">Type WIPE to confirm</label>
        <input id="factory-reset-confirmation" autoComplete="off" spellCheck={false} value={wipeConfirmation} onChange={event => setWipeConfirmation(event.target.value)} className="mt-2 block w-full rounded-xl border border-red-300 px-3 py-3 text-sm" placeholder="WIPE"/>
        <button type="button" disabled={!backupReady || wipeConfirmation !== 'WIPE' || resetting} onClick={() => void resetSite()} className="mt-4 rounded-xl bg-red-700 px-5 py-3 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">{resetting ? 'Resetting site data…' : 'Permanently reset site data'}</button>
      </div>}
    </section>;
}
