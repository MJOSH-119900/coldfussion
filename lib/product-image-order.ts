export type ProductImageReference =
    | { kind: 'existing'; index: number }
    | { kind: 'upload'; index: number };

type ProductImageOrderResult =
    | { success: true; references: ProductImageReference[] }
    | { success: false; error: string };

export function parseProductImageOrder(
    value: unknown,
    existingImageCount: number,
    uploadedImageCount: number,
    imageLimit: number,
): ProductImageOrderResult {
    if (!Array.isArray(value)) return { success: false, error: 'The product photo order is invalid. Refresh and try again.' };
    if (value.length > imageLimit) return { success: false, error: `Your plan allows ${imageLimit} product image(s). Request extra image views to add more.` };

    const references: ProductImageReference[] = [];
    const existingIndexes = new Set<number>();
    const uploadedIndexes = new Set<number>();

    for (const entry of value) {
        if (typeof entry !== 'string') return { success: false, error: 'The product photo order is invalid. Refresh and try again.' };
        const match = /^(existing|upload):(0|[1-9]\d*)$/.exec(entry);
        const index = match ? Number(match[2]) : NaN;
        if (!match || !Number.isSafeInteger(index)) return { success: false, error: 'The product photo order is invalid. Refresh and try again.' };

        if (match[1] === 'existing') {
            if (index >= existingImageCount || existingIndexes.has(index))
                return { success: false, error: 'The selected product photos are invalid. Refresh and try again.' };
            existingIndexes.add(index);
            references.push({ kind: 'existing', index });
        } else {
            if (index >= uploadedImageCount || uploadedIndexes.has(index))
                return { success: false, error: 'The selected product photos are invalid. Refresh and try again.' };
            uploadedIndexes.add(index);
            references.push({ kind: 'upload', index });
        }
    }

    if (uploadedIndexes.size !== uploadedImageCount)
        return { success: false, error: 'The selected product photos are incomplete. Select the photos again and try saving.' };

    return { success: true, references };
}
