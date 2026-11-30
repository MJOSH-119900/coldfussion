export type UploadLimits = { minimum_kb: number; maximum_kb: number };

export const DEFAULT_UPLOAD_LIMITS: UploadLimits = { minimum_kb: 1, maximum_kb: 70 };

export function normalizeUploadLimits(value: unknown): UploadLimits {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const integer = (input: unknown, fallback: number) => Number.isFinite(Number(input)) ? Math.floor(Number(input)) : fallback;
  const maximum = Math.max(1, Math.min(70, integer(raw.maximum_kb, DEFAULT_UPLOAD_LIMITS.maximum_kb)));
  const minimum = Math.max(1, Math.min(maximum, integer(raw.minimum_kb, DEFAULT_UPLOAD_LIMITS.minimum_kb)));
  return { minimum_kb: minimum, maximum_kb: maximum };
}

export const formatUploadLimit = (kb: number) => kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
