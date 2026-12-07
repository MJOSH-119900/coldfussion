const CUSTOM_ORDER_TAG = '__centrafuse_custom_made_to_order__';

export function decodeProductTags(value: unknown): { tags: string[]; isCustom: boolean } {
    const storedTags = Array.isArray(value) ? value.map(String) : [];
    const isCustom = storedTags.includes(CUSTOM_ORDER_TAG);
    return { tags: storedTags.filter(tag => tag !== CUSTOM_ORDER_TAG), isCustom };
}

export function encodeProductTags(value: unknown, isCustom: boolean): string[] {
    const { tags } = decodeProductTags(value);
    return isCustom ? [...tags, CUSTOM_ORDER_TAG] : tags;
}
