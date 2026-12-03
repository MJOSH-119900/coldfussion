import Link from 'next/link';
import { FaArrowLeft, FaArrowRight } from 'react-icons/fa6';

export function BackToStorefrontLink({
  href = '/',
  label = 'Back to store',
  className = '',
}: {
  href?: string;
  label?: string;
  className?: string;
}) {
  return <Link href={href} className={`inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 ${className}`}>
    <FaArrowLeft aria-hidden="true" className="h-4 w-4 text-violet-700"/>
    {label}
  </Link>;
}

export function ContinueShoppingLink({ className = '' }: { className?: string }) {
  return <Link href="/#all-products" className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-violet-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 ${className}`}>
    Continue shopping
    <FaArrowRight aria-hidden="true" className="h-4 w-4 text-violet-100"/>
  </Link>;
}
