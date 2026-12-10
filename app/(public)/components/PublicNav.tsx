'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCart } from './CartProvider';
import { useBranding } from './BrandingProvider';
import NotificationBell from './NotificationBell';
import { FaBars, FaCartShopping, FaHeart, FaXmark } from 'react-icons/fa6';
export default function PublicNav() {
    const pathname = usePathname();
    const { cartCount, wishlist, isReady } = useCart();
    const { brand } = useBranding();
    const [menuOpen, setMenuOpen] = useState(false);
    const isProductsPage = pathname === '/' || pathname.startsWith('/product/') || pathname.startsWith('/search');
    const linkStyle = (active: boolean) => active ? { backgroundColor: 'var(--store-primary)', color: '#fff' } : undefined;
    const linkClass = (active: boolean) => `rounded-xl px-3 py-2 text-sm font-bold transition ${active ? 'shadow-sm' : 'text-slate-600 hover:bg-violet-50 hover:text-violet-800'}`;
    return (
    <nav className="sticky top-0 z-30 border-b  border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center lg:px-6 gap-2 sm:gap-3">
        <Link href="/" aria-label={`${brand.companyName} home`} className="mr-auto flex min-w-0 flex-1 items-center font-black tracking-tight text-slate-950 sm:flex-initial">{brand.logo && <img src={brand.logo} alt="" className="h-9 w-auto max-w-16 shrink-0 object-contain sm:h-10 sm:max-w-28" style={{ transform: `rotate(${brand.logoRotation ?? 0}deg)`, marginRight: `${brand.logoGap ?? 4}px` }}/>}<span className="min-w-0 truncate text-lg leading-tight sm:text-xl">{brand.companyName}<span style={{ color: 'var(--store-accent)' }}>.</span></span></Link>
        <Link href="/#all-products" aria-current={isProductsPage ? 'page' : undefined} style={linkStyle(isProductsPage)} className={`hidden ${linkClass(isProductsPage)} sm:block`}>Products</Link>
        <Link href="/about" aria-current={pathname === '/about' ? 'page' : undefined} style={linkStyle(pathname === '/about')} className={`hidden ${linkClass(pathname === '/about')} md:block`}>About</Link>
        <Link href="/faq" aria-current={pathname === '/faq' ? 'page' : undefined} style={linkStyle(pathname === '/faq')} className={`hidden ${linkClass(pathname === '/faq')} lg:block`}>Help &amp; safety</Link>
        <Link href="/support" aria-current={pathname === '/support' ? 'page' : undefined} style={linkStyle(pathname === '/support')} className={`hidden ${linkClass(pathname === '/support')} lg:block`}>Support</Link>
        <Link href="/vendor/sell" aria-current={pathname === '/vendor/register' || pathname === '/vendor/sell' ? 'page' : undefined} style={linkStyle(pathname === '/vendor/register' || pathname === '/vendor/sell')} className={`hidden ${linkClass(pathname === '/vendor/register' || pathname === '/vendor/sell')} md:block`}>Sell on {brand.companyName}</Link>
        <NotificationBell/>
        <button type="button" onClick={() => setMenuOpen(open => !open)} aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="storefront-mobile-menu" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 md:hidden">
          {menuOpen
            ? <FaXmark aria-hidden="true" className="h-5 w-5 text-rose-600"/>
            : <FaBars aria-hidden="true" className="h-5 w-5 text-violet-700"/>}
        </button>
        <Link href="/wishlist" aria-current={pathname === '/wishlist' ? 'page' : undefined} aria-label={`Wishlist (${isReady ? wishlist.length : 'loading'})`} style={linkStyle(pathname === '/wishlist')} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 sm:px-3">
          <FaHeart aria-hidden="true" className="h-4 w-4 text-rose-500"/>
          <span className="hidden sm:inline">Wishlist</span><span>{isReady ? wishlist.length : '…'}</span>
        </Link>
        <Link href="/cart" aria-current={pathname === '/cart' ? 'page' : undefined} aria-label={`Cart (${isReady ? cartCount : 'loading'})`} style={{ backgroundColor: pathname === '/cart' ? 'var(--store-accent)' : 'var(--store-primary)' }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 sm:px-3">
          <FaCartShopping aria-hidden="true" className="h-4 w-4 text-white"/>
          <span className="hidden sm:inline">Cart</span><span>{isReady ? cartCount : '…'}</span>
        </Link>
      </div>
      {menuOpen && <div id="storefront-mobile-menu" className="mx-auto mt-3 max-w-7xl space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg md:hidden">
        <Link href="/#all-products" aria-current={isProductsPage ? 'page' : undefined} onClick={() => setMenuOpen(false)} style={linkStyle(isProductsPage)} className={`block rounded-xl px-4 py-3 text-sm font-bold ${isProductsPage ? 'text-white' : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'}`}>Browse products</Link>
        <Link href="/about" aria-current={pathname === '/about' ? 'page' : undefined} onClick={() => setMenuOpen(false)} style={linkStyle(pathname === '/about')} className={`block rounded-xl px-4 py-3 text-sm font-bold ${pathname === '/about' ? 'text-white' : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'}`}>About {brand.companyName}</Link>
        <Link href="/faq" aria-current={pathname === '/faq' ? 'page' : undefined} onClick={() => setMenuOpen(false)} style={linkStyle(pathname === '/faq')} className={`block rounded-xl px-4 py-3 text-sm font-bold ${pathname === '/faq' ? 'text-white' : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'}`}>Help &amp; safety</Link>
        <Link href="/support" aria-current={pathname === '/support' ? 'page' : undefined} onClick={() => setMenuOpen(false)} style={linkStyle(pathname === '/support')} className={`block rounded-xl px-4 py-3 text-sm font-bold ${pathname === '/support' ? 'text-white' : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'}`}>Contact support</Link>
        <Link href="/vendor/sell" aria-current={pathname === '/vendor/register' || pathname === '/vendor/sell' ? 'page' : undefined} onClick={() => setMenuOpen(false)} style={linkStyle(pathname === '/vendor/register' || pathname === '/vendor/sell')} className={`block rounded-xl px-4 py-3 text-sm font-bold ${pathname === '/vendor/register' || pathname === '/vendor/sell' ? 'text-white' : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'}`}>Sell on {brand.companyName}</Link>
      </div>}
    </nav>
  );
}
