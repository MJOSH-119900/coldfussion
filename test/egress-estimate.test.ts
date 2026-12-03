import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateEgressEstimate, isEgressBatch, MAX_EGRESS_BATCH_BYTES } from '../lib/egress-estimate';

test('egress batches reject excessive sizes and response counts', () => {
    assert.equal(isEgressBatch({ bytes: 100, responses: 2, unreadableResponses: 3 }), true);
    assert.equal(isEgressBatch({ bytes: MAX_EGRESS_BATCH_BYTES + 1, responses: 0, unreadableResponses: 0 }), false);
    assert.equal(isEgressBatch({ bytes: 0, responses: 5000, unreadableResponses: 1 }), false);
    assert.equal(isEgressBatch(null), false);
});

test('egress aggregation adds daily counts and prunes data outside the 35-day window', () => {
    const now = new Date('2026-03-10T12:00:00.000Z');
    const aggregated = aggregateEgressEstimate({
        days: {
            '2026-03-10': { bytes: 1000, responses: 2, unreadableResponses: 1 },
            '2026-02-03': { bytes: 500, responses: 1, unreadableResponses: 0 },
            '2026-02-04': { bytes: 500, responses: 1, unreadableResponses: 0 },
            '2026-02-30': { bytes: 500, responses: 1, unreadableResponses: 0 },
        },
    }, { bytes: 250, responses: 1, unreadableResponses: 2 }, now);

    assert.deepEqual(aggregated.days['2026-03-10'], { bytes: 1250, responses: 3, unreadableResponses: 3 });
    assert.equal(aggregated.days['2026-02-03'], undefined);
    assert.deepEqual(aggregated.days['2026-02-04'], { bytes: 500, responses: 1, unreadableResponses: 0 });
    assert.equal(aggregated.days['2026-02-30'], undefined);
    assert.equal(aggregated.updatedAt, now.toISOString());
});
