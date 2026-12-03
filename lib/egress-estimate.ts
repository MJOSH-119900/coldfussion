export const MAX_EGRESS_BATCH_BYTES = 50 * 1024 * 1024;
export const MAX_EGRESS_BATCH_RESPONSES = 5000;

export type EgressBatch = {
    bytes: number;
    responses: number;
    unreadableResponses: number;
};

type EgressDay = EgressBatch;

export type EgressEstimate = {
    days: Record<string, EgressDay>;
    updatedAt: string;
};

function isCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_EGRESS_BATCH_RESPONSES;
}

export function isEgressBatch(value: unknown): value is EgressBatch {
    if (!value || typeof value !== 'object') return false;
    const batch = value as Record<string, unknown>;
    return typeof batch.bytes === 'number' && Number.isSafeInteger(batch.bytes) &&
        batch.bytes >= 0 && batch.bytes <= MAX_EGRESS_BATCH_BYTES &&
        isCount(batch.responses) && isCount(batch.unreadableResponses) &&
        batch.responses + batch.unreadableResponses <= MAX_EGRESS_BATCH_RESPONSES;
}

function isDateKey(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function aggregateEgressEstimate(
    stored: unknown,
    batch: EgressBatch,
    now: Date,
): EgressEstimate {
    const retainFrom = new Date(now.getTime() - 34 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    const storedDays = stored && typeof stored === 'object' && 'days' in stored &&
        stored.days && typeof stored.days === 'object'
        ? stored.days as Record<string, unknown>
        : {};
    const days: Record<string, EgressDay> = {};

    for (const [date, value] of Object.entries(storedDays)) {
        if (date < retainFrom || !isDateKey(date) || !value || typeof value !== 'object') continue;
        const day = value as Record<string, unknown>;
        days[date] = {
            bytes: Number.isSafeInteger(day.bytes) && Number(day.bytes) >= 0 ? Number(day.bytes) : 0,
            responses: Number.isSafeInteger(day.responses) && Number(day.responses) >= 0 ? Number(day.responses) : 0,
            unreadableResponses: Number.isSafeInteger(day.unreadableResponses) && Number(day.unreadableResponses) >= 0
                ? Number(day.unreadableResponses)
                : 0,
        };
    }

    const current = days[today] || { bytes: 0, responses: 0, unreadableResponses: 0 };
    days[today] = {
        bytes: Math.min(Number.MAX_SAFE_INTEGER, current.bytes + batch.bytes),
        responses: Math.min(Number.MAX_SAFE_INTEGER, current.responses + batch.responses),
        unreadableResponses: Math.min(Number.MAX_SAFE_INTEGER, current.unreadableResponses + batch.unreadableResponses),
    };
    return { days, updatedAt: now.toISOString() };
}
