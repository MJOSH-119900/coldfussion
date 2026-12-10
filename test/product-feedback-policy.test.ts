import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateProductFeedbackReport, getInitialProductFeedbackStatus, type ProductFeedbackReport } from '../lib/product-feedback-policy';

const now = Date.parse('2026-12-10T12:00:00.000Z');
const reporterHash = 'a'.repeat(64);

function report(feedbackId: string, reporter: string, createdAt = new Date(now).toISOString()): ProductFeedbackReport {
    return { feedback_id: feedbackId, reporter_hash: reporter, created_at: createdAt };
}

test('new product feedback waits for approval unless auto-publish is enabled', () => {
    assert.equal(getInitialProductFeedbackStatus(false), 'pending');
    assert.equal(getInitialProductFeedbackStatus(true), 'approved');
});

test('a reporter can report a review only once, and repeated reports do not consume the limit', () => {
    assert.equal(evaluateProductFeedbackReport([report('review-1', reporterHash)], 'review-1', reporterHash, now), 'already-reported');
    assert.equal(evaluateProductFeedbackReport([report('review-1', reporterHash)], 'review-2', reporterHash, now), 'allowed');
});

test('feedback reports are limited per reporter per day and per review', () => {
    const reporterReports = Array.from({ length: 10 }, (_, index) => report(`review-${index}`, reporterHash));
    const reviewReports = Array.from({ length: 100 }, (_, index) => report('review-target', `reporter-${index}`.padEnd(64, 'b')));

    assert.equal(evaluateProductFeedbackReport(reporterReports, 'review-new', reporterHash, now), 'limit-reached');
    assert.equal(evaluateProductFeedbackReport(reviewReports, 'review-target', 'c'.repeat(64), now), 'limit-reached');
});

test('reports older than a day no longer count against a reporter', () => {
    const oldReport = report('review-old', reporterHash, new Date(now - 24 * 60 * 60 * 1000 - 1).toISOString());
    assert.equal(evaluateProductFeedbackReport([oldReport], 'review-new', reporterHash, now), 'allowed');
});
