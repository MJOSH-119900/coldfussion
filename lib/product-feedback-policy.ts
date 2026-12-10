export type ProductFeedbackStatus = 'pending' | 'approved' | 'rejected';

export type ProductFeedbackReport = {
    feedback_id: string;
    reporter_hash: string;
    created_at: string;
};

const REPORTS_PER_ITEM_LIMIT = 100;
const REPORTS_PER_REPORTER_PER_DAY = 10;

export function getInitialProductFeedbackStatus(autoPublish: boolean): ProductFeedbackStatus {
    return autoPublish ? 'approved' : 'pending';
}

export function evaluateProductFeedbackReport(
    reports: ProductFeedbackReport[],
    feedbackId: string,
    reporterHash: string,
    now: number,
): 'already-reported' | 'limit-reached' | 'allowed' {
    if (reports.some(report => report.feedback_id === feedbackId && report.reporter_hash === reporterHash))
        return 'already-reported';

    const recentReporterReports = reports.filter(report =>
        report.reporter_hash === reporterHash &&
        Date.parse(report.created_at) > now - 24 * 60 * 60 * 1000);
    if (recentReporterReports.length >= REPORTS_PER_REPORTER_PER_DAY ||
        reports.filter(report => report.feedback_id === feedbackId).length >= REPORTS_PER_ITEM_LIMIT)
        return 'limit-reached';

    return 'allowed';
}
