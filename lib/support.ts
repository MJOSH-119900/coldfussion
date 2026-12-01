import 'server-only';
import { readJson } from './json-store';
import type { SupportSettings } from './support-types';

export const DEFAULT_SUPPORT_SETTINGS: SupportSettings = {
    email: '',
    phone: '',
    whatsapp: '',
    hours: '',
    instructions: 'Contact our support team for help with orders, payments, accounts, or using the store.',
};

export async function getSupportSettings(): Promise<SupportSettings> {
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const support = settings.support && typeof settings.support === 'object' ? settings.support as Record<string, unknown> : {};
    return {
        email: String(support.email || ''),
        phone: String(support.phone || ''),
        whatsapp: String(support.whatsapp || ''),
        hours: String(support.hours || ''),
        instructions: String(support.instructions || DEFAULT_SUPPORT_SETTINGS.instructions),
    };
}
