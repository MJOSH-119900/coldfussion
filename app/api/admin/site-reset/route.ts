import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSession } from '../../../../lib/auth';
import { ADMIN_RESET_BACKUP_COOKIE, verifyAdminResetBackupToken } from '../../../../lib/admin-reset-token';
import { resetAdminSite } from '../../../../lib/admin-reset';

function isSameOrigin(request: NextRequest) {
    return request.headers.get('origin') === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
    const session = await getSession();
    if (session?.role !== 'super_admin')
        return NextResponse.json({ error: 'Only a super-admin can reset the site.' }, { status: 403 });
    if (!isSameOrigin(request))
        return NextResponse.json({ error: 'Cross-origin reset requests are not allowed.' }, { status: 403 });
    if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json')
        return NextResponse.json({ error: 'A WIPE confirmation is required.' }, { status: 415 });

    let body: unknown;
    try {
        body = await request.json();
    }
    catch {
        return NextResponse.json({ error: 'The reset confirmation request is invalid.' }, { status: 400 });
    }
    if (typeof body !== 'object' || body === null || !('confirmation' in body) ||
        body.confirmation !== 'WIPE') {
        return NextResponse.json({ error: 'Type WIPE exactly to confirm the reset.' }, { status: 400 });
    }

    const secret = process.env.SUPABASE_SECRET_KEY;
    const backupToken = request.cookies.get(ADMIN_RESET_BACKUP_COOKIE)?.value;
    if (!secret || !backupToken || !verifyAdminResetBackupToken(backupToken, session.uid, secret))
        return NextResponse.json({ error: 'Download a fresh full backup before resetting. The backup confirmation expires after 15 minutes.' }, { status: 428 });

    try {
        const result = await resetAdminSite(session.uid);
        revalidatePath('/', 'layout');
        const response = NextResponse.json({ success: true, ...result });
        response.headers.set('Cache-Control', 'private, no-store');
        response.cookies.set(ADMIN_RESET_BACKUP_COOKIE, '', {
            httpOnly: true,
            maxAge: 0,
            path: '/api/admin/site-reset',
            sameSite: 'strict',
            secure: request.nextUrl.protocol === 'https:',
        });
        return response;
    }
    catch (error) {
        console.error('Admin factory reset failed:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Factory reset failed.' },
            { status: 500 },
        );
    }
}
