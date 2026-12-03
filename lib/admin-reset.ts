import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createSupabaseAdminClient } from '../server/supabase-admin';
import { clearAdminBackupStorage } from './admin-backup';
import { resetStoreData } from './json-store';

const LOCAL_UPLOADS_ROOT = path.resolve('./public/uploads');

async function getAccountsToDelete(currentAdminId: string) {
    const auth = createSupabaseAdminClient().auth.admin;
    const users: Array<{ id: string; role?: string }> = [];
    for (let page = 1; ; page++) {
        const { data, error } = await auth.listUsers({ page, perPage: 1000 });
        if (error)
            throw new Error(`Could not verify Supabase Auth accounts before reset: ${error.message}`);
        users.push(...data.users.map(user => ({ id: user.id, role: user.app_metadata?.role })));
        if (data.users.length < 1000)
            break;
    }

    const currentAdmin = users.find(user => user.id === currentAdminId);
    if (currentAdmin?.role !== 'super_admin')
        throw new Error('The active super-admin account could not be verified. No reset was performed.');
    return users.filter(user => user.id !== currentAdminId).map(user => user.id);
}

export async function resetAdminSite(currentAdminId: string) {
    const accountsToDelete = await getAccountsToDelete(currentAdminId);

    let storageFilesRemoved: number;
    try {
        storageFilesRemoved = await clearAdminBackupStorage();
    }
    catch (error) {
        throw new Error(`Factory reset stopped while clearing uploaded files. Some files may already be gone; restore the downloaded backup before retrying. ${error instanceof Error ? error.message : 'Storage cleanup failed.'}`);
    }

    await fs.rm(LOCAL_UPLOADS_ROOT, { recursive: true, force: true });
    await fs.mkdir(LOCAL_UPLOADS_ROOT, { recursive: true });
    await resetStoreData();

    const auth = createSupabaseAdminClient().auth.admin;
    let deletedAccounts = 0;
    const accountErrors: string[] = [];
    for (const userId of accountsToDelete) {
        const { error } = await auth.deleteUser(userId);
        if (error)
            accountErrors.push(`${userId}: ${error.message}`);
        else
            deletedAccounts++;
    }
    if (accountErrors.length)
        throw new Error(`Store data and uploads were cleared, and ${deletedAccounts} other account(s) were deleted, but ${accountErrors.length} account(s) could not be removed: ${accountErrors.join('; ')}`);

    return { storageFilesRemoved, deletedAccounts };
}
