'use client';

import { useEffect } from 'react';
import { MAX_EGRESS_BATCH_BYTES, MAX_EGRESS_BATCH_RESPONSES } from '../../../lib/egress-estimate';

type EgressBatch = {
    bytes: number;
    responses: number;
    unreadableResponses: number;
};

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;

export default function SupabaseEgressTracker() {
    useEffect(() => {
        if (!SUPABASE_URL || typeof PerformanceObserver === 'undefined') return;

        let supabaseOrigin: string;
        try {
            supabaseOrigin = new URL(SUPABASE_URL).origin;
        } catch {
            return;
        }

        const batch: EgressBatch = { bytes: 0, responses: 0, unreadableResponses: 0 };
        const observed = new Set<string>();

        function flush() {
            if (!batch.bytes && !batch.unreadableResponses) return;
            const payload = JSON.stringify(batch);
            batch.bytes = 0;
            batch.responses = 0;
            batch.unreadableResponses = 0;

            const sent = typeof navigator.sendBeacon === 'function' &&
                navigator.sendBeacon('/api/egress-estimate', new Blob([payload], { type: 'application/json' }));
            if (!sent) {
                void fetch('/api/egress-estimate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: payload,
                    keepalive: true,
                }).catch(error => console.warn('Could not send the Supabase egress estimate batch.', error));
            }
        }

        function collect(entries: PerformanceEntryList) {
            for (const entry of entries) {
                const resource = entry as PerformanceResourceTiming;
                let url: URL;
                try {
                    url = new URL(resource.name);
                } catch {
                    continue;
                }
                if (url.origin !== supabaseOrigin) continue;

                const key = `${resource.name}:${resource.startTime}`;
                if (observed.has(key)) continue;
                observed.add(key);
                if (observed.size > 5000) observed.clear();

                if (resource.transferSize > 0 && resource.encodedBodySize > 0) {
                    batch.bytes = Math.min(MAX_EGRESS_BATCH_BYTES, batch.bytes + resource.encodedBodySize);
                    batch.responses++;
                } else if (resource.transferSize > 0 || resource.encodedBodySize === 0) {
                    batch.unreadableResponses++;
                }

                if (batch.responses + batch.unreadableResponses >= MAX_EGRESS_BATCH_RESPONSES ||
                    batch.bytes >= MAX_EGRESS_BATCH_BYTES) flush();
            }
        }

        const observer = new PerformanceObserver(list => collect(list.getEntries()));
        try {
            observer.observe({ type: 'resource', buffered: true });
        } catch {
            observer.observe({ entryTypes: ['resource'] });
        }
        const interval = window.setInterval(flush, 20000);
        window.addEventListener('pagehide', flush);

        return () => {
            observer.disconnect();
            window.clearInterval(interval);
            window.removeEventListener('pagehide', flush);
            flush();
        };
    }, []);

    return null;
}
