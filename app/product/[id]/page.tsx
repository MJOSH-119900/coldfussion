import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import ProductDetailsClient from './ProductDetailsClient';
import { readJson } from '../../../lib/json-store';
import { Product } from '../../(public)/components/types/store';
import { getBrandSettings } from '../../../lib/branding';
import { ADMIN_STORE_VENDOR_ID } from '../../../lib/latest-products';
import { normalizeWhatsAppNumber } from '../../../lib/whatsapp-number';
import { getProductFeedbackAutoPublish, getPublishedProductFeedback } from '../../../lib/customer-content';
import { isPublicProductOwner } from '../../../lib/vendor-onboarding';

type ProductVendor = { vendor_id: string; business_name?: string; whatsapp_number?: string; status?: string; access_expires_at?: string | null; subscription_status?: string | null; subscription_expires_at?: string | null; subscription_started_at?: string | null };

export default async function ProductDetailsPage({ params }: { params: Promise<{ id: string }> }) {
    return <Suspense fallback={<main className="min-h-screen p-8 text-center"><p className="font-semibold">Loading product...</p></main>}><Content params={params}/></Suspense>;
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const [products, vendors, brand, feedback, autoPublishFeedback] = await Promise.all([
        readJson<Product[]>('products.json', []),
        readJson<ProductVendor[]>('vendors.json', []),
        getBrandSettings(),
        getPublishedProductFeedback(id),
        getProductFeedbackAutoPublish(),
    ]);
    const product = products.find(item => item.id === id);
    if (!product) notFound();
    const vendor = vendors.find(item => item.vendor_id === product.vendor_id);
    const isPublicProduct = (candidate: Product) => isPublicProductOwner(candidate.vendor_id, vendors);
    if (!isPublicProduct(product)) notFound();
    const related = product.related_products_mode === 'manual'
        ? products.filter(item => item.vendor_id === product.vendor_id && product.related_product_ids?.includes(item.id))
        : product.related_products_mode === 'random'
            ? products.filter(item => item.id !== id && isPublicProduct(item)).sort((a, b) => stableProductRank(a.id) - stableProductRank(b.id)).slice(0, 4)
            : products.filter(item => item.id !== id && item.category === product.category && isPublicProduct(item)).slice(0, 4);
    const whatsapp = normalizeWhatsAppNumber(vendor?.whatsapp_number) || (product.vendor_id === ADMIN_STORE_VENDOR_ID ? normalizeWhatsAppNumber(product.vendor_whatsapp) : null);
    return <ProductDetailsClient key={product.id} product={{ ...product, vendor_business_name: vendor?.business_name || `${brand.companyName} seller`, vendor_whatsapp: whatsapp || '' }} related={related} feedback={feedback} autoPublishFeedback={autoPublishFeedback}/>;
}

function stableProductRank(value: string) {
    let hash = 0;
    for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) | 0;
    return hash >>> 0;
}
