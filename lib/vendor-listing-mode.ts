export type VendorListingMode = 'standard' | 'custom' | 'both';

export function canSaveVendorProductListingType(
    listingMode: string,
    isCustom: boolean,
    existingIsCustom?: boolean,
) {
    if (listingMode === 'both') return true;
    if (listingMode !== 'standard' && listingMode !== 'custom') return false;
    const permittedCustom = listingMode === 'custom';
    return isCustom === permittedCustom || existingIsCustom === isCustom;
}
