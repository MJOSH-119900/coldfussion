import { NextResponse } from 'next/server';
import { getUpgradeAnnouncement } from '../../../lib/announcements';
import { isUpgradeAnnouncementActive } from '../../../lib/upgrade-announcement-types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
    const announcement = await getUpgradeAnnouncement();
    return NextResponse.json(isUpgradeAnnouncementActive(announcement) ? announcement : null, {
        headers: { 'Cache-Control': 'no-store' },
    });
}
