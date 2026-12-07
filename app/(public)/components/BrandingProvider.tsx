'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import type { BrandSettings } from './types/store';

const DEFAULT_BRAND: BrandSettings = { companyName: 'Fussion', logo: '', logoGap: 4 };
const BrandingContext = createContext<{
    brand: BrandSettings;
    setBrand: (brand: BrandSettings) => void;
}>({
    brand: DEFAULT_BRAND,
    setBrand: () => undefined,
});

export function BrandingProvider({ children, initialBrand }: { children: ReactNode; initialBrand: BrandSettings }) {
    const pathname = usePathname();
    const [brand, setBrand] = useState(initialBrand);

    useEffect(() => {
        let active = true;
        const refreshBrand = async () => {
            try {
                const response = await fetch('/api/branding', { cache: 'no-store' });
                if (!response.ok) throw new Error('Could not refresh company branding.');
                const updated = await response.json() as BrandSettings;
                if (active && typeof updated.companyName === 'string' && typeof updated.logo === 'string') {
                    setBrand(current => current.companyName === updated.companyName && current.logo === updated.logo && current.logoRotation === updated.logoRotation && current.logoGap === updated.logoGap ? current : updated);
                }
            } catch (error) {
                console.error('Branding refresh failed', error);
            }
        };
        void refreshBrand();
        const interval = setInterval(() => { void refreshBrand(); }, 10000);
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, []);

    const theme = brand.theme || { preset: 'default' as const, primary: '#7c3aed', accent: '#db2777', decorationImage: '', mobileBackground: true };
    const themeStyle = {
        '--store-primary': theme.primary,
        '--store-accent': theme.accent,
    } as CSSProperties;
    const showStorefrontDecoration = !pathname.startsWith('/admin') &&
        !pathname.startsWith('/vendor/dashboard') &&
        !pathname.startsWith('/vendor/login') &&
        !pathname.startsWith('/vendor/password-reset') &&
        !pathname.startsWith('/vendor/setup');

    const decorationStyle: CSSProperties = { backgroundImage: `url("${theme.decorationImage}")`, backgroundSize: 'cover', backgroundRepeat: 'repeat-y' };
    return <BrandingContext.Provider value={{ brand, setBrand }}><div className="contents" data-store-theme={theme.preset} style={themeStyle}>
        {showStorefrontDecoration && theme.decorationImage && <>
            <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 left-0 z-[40] hidden xl:block" style={{ ...decorationStyle, width: 'max(0px, calc((100vw - 1280px) / 2))', backgroundPosition: 'left top', opacity: 0.62 }}/>
            <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 right-0 z-[40] hidden xl:block" style={{ ...decorationStyle, width: 'max(0px, calc((100vw - 1280px) / 2))', backgroundPosition: 'right top', opacity: 0.62 }}/>
            {theme.mobileBackground && <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 bg-white lg:hidden" style={{ ...decorationStyle, backgroundPosition: 'center', opacity: 0.055, mixBlendMode: 'multiply' }}/>} 
        </>}
        {children}
    </div></BrandingContext.Provider>;
}

export function useBranding() {
    return useContext(BrandingContext);
}
