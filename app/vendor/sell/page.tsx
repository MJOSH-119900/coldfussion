import { redirect } from 'next/navigation';
import { getSession } from '../../../lib/auth';

export default async function VendorSellPage() {
    const session = await getSession();

    if (session?.role === 'vendor' && session.vendorId) {
        redirect('/vendor/dashboard');
    }

    redirect('/vendor/register');
}
