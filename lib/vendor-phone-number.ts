import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';

export function normalizeVendorWhatsAppNumber(value: string, country: CountryCode): string | null {
    const phoneNumber = parsePhoneNumberFromString(value, country);
    return phoneNumber?.isPossible() ? phoneNumber.number : null;
}
