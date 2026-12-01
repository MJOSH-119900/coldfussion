import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { StorefrontTheme } from '../app/(public)/components/types/store';
import { deleteStoreAssetIfUnused, getStoreAssetPathFromUrl, uploadStoreAsset } from '../server/storage';
import { getUploadLimits } from './upload-limits-server';
import { readJson, updateJson } from './json-store';
import { isValidProductImage, productImageContentType } from './product-image-validation';

export const DEFAULT_STOREFRONT_THEME: StorefrontTheme = {
    preset: 'default',
    primary: '#7c3aed',
    accent: '#db2777',
    decorationImage: '',
    mobileBackground: true,
};

export const CHRISTMAS_STOREFRONT_THEME: StorefrontTheme = {
    preset: 'christmas',
    primary: '#b91c1c',
    accent: '#15803d',
    decorationImage: '',
    mobileBackground: true,
};

export function normalizeStorefrontTheme(input: unknown): StorefrontTheme {
    const value = input && typeof input === 'object' ? input as Record<string, unknown> : {};
    const validHex = (color: unknown, fallback: string) => typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : fallback;
    const preset = value.preset === 'christmas' || value.preset === 'custom' ? value.preset : 'default';
    const defaults = preset === 'christmas' ? CHRISTMAS_STOREFRONT_THEME : DEFAULT_STOREFRONT_THEME;
    return {
        preset,
        primary: validHex(value.primary, defaults.primary),
        accent: validHex(value.accent, defaults.accent),
        decorationImage: typeof value.decorationImage === 'string' && /^\/uploads\/branding\/[a-zA-Z0-9._/-]+$/.test(value.decorationImage) && !value.decorationImage.split('/').includes('..') ? value.decorationImage : '',
        mobileBackground: value.mobileBackground !== false,
    };
}

export async function getStorefrontTheme() {
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return normalizeStorefrontTheme(settings.storefront_theme);
}

export async function saveStorefrontTheme(input: unknown, decorationFile?: File, removeDecoration = false) {
    const current = await getStorefrontTheme();
    const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {};
    const theme = normalizeStorefrontTheme({ ...raw, decorationImage: removeDecoration ? '' : current.decorationImage });
    let uploadedImage = '';

    if (decorationFile && decorationFile.size > 0) {
        const limits = await getUploadLimits();
        if (decorationFile.size < limits.minimum_kb * 1024 || decorationFile.size > limits.maximum_kb * 1024)
            throw new Error(`Theme images must be between ${limits.minimum_kb} KB and ${limits.maximum_kb} KB after compression.`);
        const extension = path.extname(decorationFile.name).toLowerCase();
        if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) throw new Error('Use a JPG, PNG, or WEBP festive image.');
        const bytes = Buffer.from(await decorationFile.arrayBuffer());
        if (!isValidProductImage(extension, bytes)) throw new Error('The selected theme image is not a valid JPG, PNG, or WEBP image.');
        uploadedImage = await uploadStoreAsset(`branding/storefront-frame-${randomUUID()}${extension}`, bytes, productImageContentType(extension), limits.maximum_kb * 1024);
        theme.decorationImage = uploadedImage;
    }

    try {
        await updateJson<Record<string, unknown>>('site_settings.json', settings => ({ ...settings, storefront_theme: theme }), {});
    } catch (error) {
        if (uploadedImage) await deleteStoreAssetIfUnused(uploadedImage);
        throw error;
    }

    if (current.decorationImage && current.decorationImage !== theme.decorationImage) {
        const oldPath = getStoreAssetPathFromUrl(current.decorationImage);
        if (oldPath?.startsWith('branding/storefront-frame-')) await deleteStoreAssetIfUnused(oldPath);
    }
    return theme;
}
