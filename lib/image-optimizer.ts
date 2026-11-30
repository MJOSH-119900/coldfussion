'use client';
import imageCompression from 'browser-image-compression';
import { getUploadLimitsAction } from '../app/upload-settings/actions';
import { DEFAULT_UPLOAD_LIMITS } from './upload-limits';

const MAX_EDGE = 1200;
const PRODUCT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function compress(file: File, maxEdge: number, limits: Awaited<ReturnType<typeof getUploadLimitsAction>>): Promise<File> {
  const minBytes = limits.minimum_kb * 1024;
  const maxBytes = limits.maximum_kb * 1024;
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a supported image file.`);
  const compressed = await imageCompression(file, {
    maxSizeMB: limits.maximum_kb / 1024,
    maxWidthOrHeight: maxEdge,
    fileType: 'image/webp',
    initialQuality: 0.82,
    useWebWorker: true,
  });
  if (compressed.size < minBytes) throw new Error(`${file.name} is below the ${limits.minimum_kb} KB minimum. Choose a larger, higher-detail image.`);
  if (compressed.size > maxBytes) throw new Error(`${file.name} is still above the ${limits.maximum_kb} KB maximum after compression. Choose a smaller image or crop it.`);
  const basename = file.name.replace(/\.[^.]+$/, '').slice(0, 90) || 'image';
  return new File([compressed], `${basename}.webp`, { type: 'image/webp', lastModified: Date.now() });
}

/** Prepares product photos for the server-authorized Supabase Storage upload. */
export async function optimizeProductImageInput(input: HTMLInputElement): Promise<File[]> {
  const selected = Array.from(input.files ?? []);
  if (!selected.length) return [];
  const limits = await getUploadLimitsAction().catch(() => DEFAULT_UPLOAD_LIMITS);
  const maxFiles = Math.max(1, Number(input.dataset.maxFiles) || 3);
  if (selected.length > maxFiles) throw new Error(`Choose up to ${maxFiles} product photos.`);
  const optimized = await Promise.all(selected.map(file => {
    if (!PRODUCT_IMAGE_TYPES.has(file.type)) throw new Error(`${file.name} must be a JPG, PNG, or WebP image.`);
    return compress(file, 800, limits);
  }));
  const transfer = new DataTransfer();
  optimized.forEach(file => transfer.items.add(file));
  input.files = transfer.files;
  return optimized;
}

/** Replaces selected input files with resized WebP files before form submission. */
export async function optimizeImageInput(input: HTMLInputElement): Promise<File[]> {
  const selected = Array.from(input.files ?? []);
  if (!selected.length) return [];
  const limits = await getUploadLimitsAction().catch(() => DEFAULT_UPLOAD_LIMITS);
  const optimized = await Promise.all(selected.map(file => compress(file, MAX_EDGE, limits)));
  const transfer = new DataTransfer();
  optimized.forEach(file => transfer.items.add(file));
  input.files = transfer.files;
  return optimized;
}
