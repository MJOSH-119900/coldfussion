import { NextResponse, type NextRequest } from 'next/server';
import { recordSponsoredEvent, type SponsoredEventType } from '../../../lib/sponsored-analytics';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_BODY_BYTES = 2048;

export async function POST(request: NextRequest) {
    const origin = request.headers.get('origin');
    if (!origin || origin !== request.nextUrl.origin)
        return NextResponse.json({ error: 'Same-origin analytics only.' }, { status: 403 });

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES)
        return NextResponse.json({ error: 'Analytics payload is too large.' }, { status: 413 });

    let payload: unknown;
    try {
        payload = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid analytics payload.' }, { status: 400 });
    }
    if (!payload || typeof payload !== 'object')
        return NextResponse.json({ error: 'Invalid analytics payload.' }, { status: 400 });

    const value = payload as Record<string, unknown>;
    if (!['sponsored_impression', 'sponsored_click'].includes(String(value.type)) ||
        typeof value.productId !== 'string' || typeof value.visitorId !== 'string' ||
        typeof value.featuredUntil !== 'string' || value.productId.length > 100 ||
        value.visitorId.length > 100 || value.featuredUntil.length > 40) {
        return NextResponse.json({ error: 'Invalid analytics values.' }, { status: 400 });
    }

    await recordSponsoredEvent({
        type: value.type as SponsoredEventType,
        productId: value.productId,
        visitorId: value.visitorId,
        featuredUntil: value.featuredUntil,
    });
    return new NextResponse(null, { status: 204 });
}
