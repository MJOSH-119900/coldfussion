export type VendorListingMode = 'standard' | 'custom' | 'both';

export function canSaveVendorProductListingType(
    _listingMode: string,
    _isCustom: boolean,
    _existingIsCustom?: boolean,
) {
    void _listingMode;
    void _isCustom;
    void _existingIsCustom;
    return true;
}
