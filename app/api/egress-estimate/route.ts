import { NextResponse, type NextRequest } from 'next/server';
import { aggregateEgressEstimate, isEgressBatch } from '../../../lib/egress-estimate';
import { updateJson } from '../../../lib/json-store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_BODY_BYTES = 4096;

async function readBoundedBody(request: NextRequest) {
    const reader = request.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder().decode(body);
}

export async function POST(request: NextRequest) {
    const origin = request.headers.get('origin');
    if (!origin || origin !== request.nextUrl.origin)
        return NextResponse.json({ error: 'Same-origin telemetry only.' }, { status: 403 });

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES)
        return NextResponse.json({ error: 'Telemetry batch is too large.' }, { status: 413 });

    const body = await readBoundedBody(request);
    if (body === null)
        return NextResponse.json({ error: 'Telemetry batch is too large.' }, { status: 413 });

    let payload: unknown;
    try {
        payload = JSON.parse(body);
    } catch {
        return NextResponse.json({ error: 'Invalid telemetry batch.' }, { status: 400 });
    }
    if (!isEgressBatch(payload))
        return NextResponse.json({ error: 'Invalid telemetry values.' }, { status: 400 });
    const batch = payload;
    if (!batch.bytes && !batch.unreadableResponses)
        return new NextResponse(null, { status: 204 });

    const now = new Date();
    await updateJson<Record<string, unknown>>('site_settings.json', settings => {
        return {
            ...settings,
            supabase_egress_estimate: aggregateEgressEstimate(settings.supabase_egress_estimate, batch, now),
        };
    }, {});

    return new NextResponse(null, { status: 204 });
}
