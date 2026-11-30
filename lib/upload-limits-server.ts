import 'server-only';
import { readJson } from './json-store';
import { DEFAULT_UPLOAD_LIMITS, normalizeUploadLimits } from './upload-limits';

export async function getUploadLimits() {
  const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
  return normalizeUploadLimits(settings.upload_limits || DEFAULT_UPLOAD_LIMITS);
}
