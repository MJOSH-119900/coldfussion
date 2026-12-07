import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProductImageOrder } from '../lib/product-image-order';

test('preserves selected image order while allowing images to be removed', () => {
    const result = parseProductImageOrder(['existing:1', 'upload:0', 'existing:0'], 3, 1, 3);

    assert.deepEqual(result, {
        success: true,
        references: [
            { kind: 'existing', index: 1 },
            { kind: 'upload', index: 0 },
            { kind: 'existing', index: 0 },
        ],
    });
});

test('allows all current photos to be removed', () => {
    assert.deepEqual(parseProductImageOrder([], 1, 0, 3), { success: true, references: [] });
});

test('rejects invalid, duplicate, or unreferenced image entries', () => {
    for (const [order, existingCount, uploadCount] of [
        [['existing:0', 'existing:0'], 1, 0],
        [['existing:1'], 1, 0],
        [['upload:1'], 0, 1],
        [['upload:0'], 0, 2],
        [['unknown:0'], 0, 0],
    ] as const) {
        assert.equal(parseProductImageOrder(order, existingCount, uploadCount, 3).success, false);
    }
});

test('enforces the total gallery image limit', () => {
    const result = parseProductImageOrder(['existing:0', 'upload:0'], 1, 1, 1);

    assert.equal(result.success, false);
});
