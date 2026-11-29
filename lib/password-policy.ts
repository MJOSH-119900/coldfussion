/** Keep local password checks aligned with the configured Supabase Auth policy. */
export function getPasswordPolicyError(password: string): string | null {
    if (password.length < 12) return 'Use a password with at least 12 characters.';
    if (!/[a-z]/.test(password)) return 'Add at least one lowercase letter.';
    if (!/[A-Z]/.test(password)) return 'Add at least one uppercase letter.';
    if (!/[0-9]/.test(password)) return 'Add at least one number.';
    if (!/[^A-Za-z0-9]/.test(password)) return 'Add at least one symbol, such as ! or #.';
    return null;
}
