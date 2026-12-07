import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createSupabaseAdminClient } from '../server/supabase-admin';
import { clearAdminResetStorage } from './admin-backup';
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
        storageFilesRemoved = await clearAdminResetStorage();
    }
    catch (error) {
        throw new Error(`Site reset stopped while clearing shared uploads. Custom agreement PDFs are preserved. Restore the downloaded backup before retrying. ${error instanceof Error ? error.message : 'Storage cleanup failed.'}`);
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
        throw new Error(`Store data and shared uploads were cleared, custom agreement records and PDFs were preserved, and ${deletedAccounts} other login account(s) were deleted, but ${accountErrors.length} account(s) could not be removed: ${accountErrors.join('; ')}`);

    return { storageFilesRemoved, deletedAccounts };
}
