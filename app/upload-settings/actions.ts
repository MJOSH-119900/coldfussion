'use server';

import { requireAdmin } from '../../lib/auth';
import { readJson, updateJson } from '../../lib/json-store';
import { DEFAULT_UPLOAD_LIMITS, normalizeUploadLimits } from '../../lib/upload-limits';

export async function getUploadLimitsAction() {
  const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
  return normalizeUploadLimits(settings.upload_limits || DEFAULT_UPLOAD_LIMITS);
}

export async function saveUploadLimitsAction(input: unknown) {
  await requireAdmin();
  const limits = normalizeUploadLimits(input);
  await updateJson<Record<string, unknown>>('site_settings.json', current => ({ ...current, upload_limits: limits }), {});
  return { success: true as const, limits };
}
