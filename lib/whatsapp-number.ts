/** Normalize a WhatsApp contact to wa.me digits and reject invalid lengths. */
export function normalizeWhatsAppNumber(value: unknown): string | null {
    const digits = String(value ?? '').replace(/\D/g, '');
    return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}
