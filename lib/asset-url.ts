/** Upgrade legacy storefront image URLs on the former domain to HTTPS. */
export function secureLegacyAssetUrl(value: string): string {
    return value.replace(/^http:\/\/(www\.)?centralfussion\.com\.ng(?=\/|$)/i, (_match, www: string | undefined) =>
        `https://${www ? 'www.' : ''}centralfussion.com.ng`,
    );
}
