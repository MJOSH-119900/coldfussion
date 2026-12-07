'use client';
import { useEffect, useRef, useState } from 'react';
import { Product } from '../../../(public)/components/types/store';
import type { VendorProductAccess } from '../../../(public)/components/types/store';
import { saveProductAction } from '../actions';
import { useToast } from '../../../components/ToastProvider';
import { optimizeProductImageInput } from '../../../../lib/image-optimizer';
import { getProductSubcategories, isProductMainCategory, PRODUCT_MAIN_CATEGORIES } from '../../../../lib/product-categories';
import { getUploadLimitsAction } from '../../../upload-settings/actions';
import { DEFAULT_UPLOAD_LIMITS, formatUploadLimit, type UploadLimits } from '../../../../lib/upload-limits';
import { FaArrowUpFromBracket, FaXmark } from 'react-icons/fa6';
interface FormProps {
    currentVendorId: string;
    editProduct?: Product;
    products: Product[];
    onSuccess: (product: Product) => void | Promise<void>;
    onCancel?: () => void;
    isAdmin?: boolean;
    vendorProductAccess?: VendorProductAccess;
    preferredRequestId?: string;
}
function requiresSizePricing(category: string, subcategory: string, editProduct?: Product) {
    return (category === 'Fashion and Apparel' &&
        (['Men', 'Women', 'Kids', 'Shoes', 'Traditional Wear', 'Sportswear'].includes(subcategory) || subcategory.startsWith('Shoes - '))) ||
        Boolean(editProduct?.size_prices?.length && category === editProduct.category && subcategory === (editProduct.subcategory || ''));
}
export default function ProductForm({ currentVendorId, editProduct, products, onSuccess, onCancel, isAdmin = false, vendorProductAccess, preferredRequestId }: FormProps) {
    const [loading, setLoading] = useState(false);
    const [selectedCount, setSelectedCount] = useState(0);
    const [selectedCategory, setSelectedCategory] = useState(editProduct?.category || vendorProductAccess?.allowed_categories?.[0] || '');
    const [selectedSubcategory, setSelectedSubcategory] = useState(editProduct?.subcategory || vendorProductAccess?.subcategory || '');
    const [price, setPrice] = useState(() => String(editProduct?.size_prices?.[0]?.price ?? editProduct?.price ?? ''));
    const [sizeVariants, setSizeVariants] = useState(() => {
        const existing = (editProduct?.size_prices || []).map(item => ({ size: item.size, price: String(item.price), conventional_size: item.conventional_size || '', compare_at_price: item.compare_at_price == null ? '' : String(item.compare_at_price) }));
        return existing.length || !requiresSizePricing(selectedCategory, selectedSubcategory, editProduct)
            ? existing
            : [{ size: '', price: String(editProduct?.price ?? ''), conventional_size: '', compare_at_price: '' }];
    });
    const [uploadLimits, setUploadLimits] = useState<UploadLimits>(DEFAULT_UPLOAD_LIMITS);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const [customSubcategory, setCustomSubcategory] = useState('');
    const [permissionId, setPermissionId] = useState(
        preferredRequestId && vendorProductAccess?.approved_requests.some(request => request.request_id === preferredRequestId)
            ? preferredRequestId
            : vendorProductAccess?.initial_permission_available
                ? 'initial'
                : vendorProductAccess?.approved_requests[0]?.request_id || '',
    );
    const initialRequest = vendorProductAccess?.approved_requests.find(request => request.request_id === permissionId);
    const [title, setTitle] = useState(editProduct?.title || initialRequest?.product_name || '');
    const [description, setDescription] = useState(editProduct?.description || initialRequest?.product_description || '');
    const selectedListingMode = isAdmin ? 'both' : vendorProductAccess?.listing_mode || 'both';
    const [isCustom, setIsCustom] = useState(editProduct ? Boolean(editProduct.is_custom) : selectedListingMode === 'custom');
    const { notify } = useToast();
    useEffect(() => { void getUploadLimitsAction().then(setUploadLimits).catch(() => undefined); }, []);
    const planEnabled = Boolean(vendorProductAccess?.plan_enabled);
    const imageLimit = Math.max(1, vendorProductAccess?.max_product_images ?? editProduct?.vendor_max_product_images ?? 3);
    const planCategories = [...new Set([...(vendorProductAccess?.allowed_categories || []), ...Object.keys(vendorProductAccess?.category_product_limits || {})])];
    const selectedCategoryLimit = vendorProductAccess?.category_product_limits?.[selectedCategory];
    const selectedCategoryUsage = vendorProductAccess?.category_product_usage?.[selectedCategory] || 0;
    const sizesRequired = !isCustom && requiresSizePricing(selectedCategory, selectedSubcategory, editProduct);
    useEffect(() => {
        if (sizesRequired && !sizeVariants.length) {
            setSizeVariants([{ size: '', price, conventional_size: '', compare_at_price: '' }]);
        }
    }, [sizesRequired, sizeVariants.length, price]);
    const updateBasePrice = (value: string) => {
        setPrice(value);
        if (sizesRequired) {
            setSizeVariants(items => items.length
                ? items.map((item, index) => index === 0 ? { ...item, price: value } : item)
                : [{ size: '', price: value, conventional_size: '', compare_at_price: '' }]);
        }
    };
    const suggestedBrandsForCategory = vendorProductAccess?.category_brands?.[selectedCategory] || vendorProductAccess?.allowed_brands || [];
    const prepareImages = async (input: HTMLInputElement) => {
        setSelectedCount(-1);
        input.disabled = true;
        try { const files = await optimizeProductImageInput(input); setSelectedCount(files.length); }
        catch (error) { input.value = ''; setSelectedCount(0); notify('error', error instanceof Error ? error.message : 'Could not optimize the selected images.', 'Image preparation failed'); }
        finally { input.disabled = false; }
    };
    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const formElement = e.currentTarget;
        setLoading(true);
        try {
            const formData = new FormData(formElement);
            const result = await saveProductAction(formData, currentVendorId, editProduct?.id);
            if (!result.success)
                throw new Error(result.error || 'Could not save product');
            formElement.reset();
            setSelectedCount(0);
            if (!vendorProductAccess) {
                setSelectedCategory('');
                setSelectedSubcategory('');
                setTitle('');
                setDescription('');
            }
            if (!editProduct) {
                setPrice('');
                setSizeVariants(sizesRequired ? [{ size: '', price: '', conventional_size: '', compare_at_price: '' }] : []);
            }
            await onSuccess(result.product as Product);
            notify('success', editProduct ? 'Your product changes have been saved.' : 'Your product is now in the catalog.', editProduct ? 'Product updated' : 'Product published');
        }
        catch (error) {
            notify('error', error instanceof Error ? error.message : 'Could not save product', 'Save failed');
        }
        finally {
            setLoading(false);
        }
    };
    const selectedRequest = vendorProductAccess?.approved_requests.find(request => request.request_id === permissionId);
    const permissionCategory = selectedRequest?.main_category || vendorProductAccess?.main_category || '';
    const permissionSubcategory = selectedRequest?.subcategory || vendorProductAccess?.subcategory || '';
    const legacySubcategory = editProduct?.subcategory &&
        selectedCategory === editProduct.category &&
        !getProductSubcategories(selectedCategory).includes(editProduct.subcategory)
        ? editProduct.subcategory
        : undefined;
    const handlePermissionChange = (nextId: string) => {
        const request = vendorProductAccess?.approved_requests.find(item => item.request_id === nextId);
        setPermissionId(nextId);
        setSelectedCategory(request?.main_category || vendorProductAccess?.main_category || '');
        setSelectedSubcategory(request?.subcategory || vendorProductAccess?.subcategory || '');
        setTitle(request?.product_name || '');
        setDescription(request?.product_description || '');
    };
    return <form onSubmit={handleSubmit} encType="multipart/form-data" className="admin-product-form max-h-[calc(100dvh-7rem)] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <div className="min-w-0 space-y-5">
    <div><h2 className="text-xl font-bold text-slate-800">{editProduct ? 'Edit product' : 'Add a product'}</h2><p className="mt-1 text-xs text-slate-500">Manage pricing, availability, gallery placement and storefront announcements.</p></div>
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
      {selectedListingMode === 'both' || isAdmin ? <label className="flex cursor-pointer items-start gap-3 text-sm font-bold text-slate-800"><input type="checkbox" name="is_custom" value="true" checked={isCustom} onChange={event => setIsCustom(event.target.checked)} className="mt-0.5 h-4 w-4 accent-violet-700"/><span>List as a Custom made-to-order item</span></label> : <><input type="hidden" name="is_custom" value={selectedListingMode === 'custom' ? 'true' : 'false'}/><p className="text-sm font-bold text-slate-800">{selectedListingMode === 'custom' ? 'Custom made-to-order listing' : 'Ready-to-buy product listing'}</p></>}
      <p className="mt-2 pl-7 text-xs leading-5 text-slate-600">Use custom listings for design examples or handmade work that is not in stock. Shoppers contact you to agree on details; custom listings have no price, stock count, cart button, or checkout.</p>
    </div>
    {!editProduct && vendorProductAccess && !planEnabled && <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
      <label className="mb-1 block text-sm font-bold text-slate-800">Upload permission</label>
      <select required value={permissionId} onChange={event => handlePermissionChange(event.target.value)} className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2">
        {vendorProductAccess.initial_permission_available && <option value="initial">First product — {vendorProductAccess.main_category} / {vendorProductAccess.subcategory}</option>}
        {vendorProductAccess.approved_requests.map(request => <option key={request.request_id} value={request.request_id}>{request.product_name} — approved request {request.request_id}</option>)}
      </select>
      {selectedRequest && <p className="mt-2 text-xs leading-5 text-violet-900">This approval is for the exact proposed product. Its name, description, category, and subcategory are locked to the request.</p>}
      <input type="hidden" name="product_permission_request_id" value={selectedRequest?.request_id || ''}/>
    </div>}
    <div><label className="mb-1 block text-sm font-semibold text-slate-700">Product title</label><input required maxLength={150} name="title" value={title} onChange={event => setTitle(event.target.value)} readOnly={Boolean(selectedRequest)} className="w-full rounded-lg border px-3 py-2 read-only:bg-slate-50"/></div>
    {!isCustom && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div><label className="mb-1 block text-sm font-semibold text-slate-700">Selling price (₦)</label><input required min="0" step="0.01" type="number" name="price" value={price} onChange={event => updateBasePrice(event.target.value)} placeholder="Enter current selling price" className="w-full rounded-lg border px-3 py-2"/>{sizesRequired && <p className="mt-1 text-xs text-slate-500">This is the first size’s price. Match it to a size in the options below before saving.</p>}</div>
      <div><label className="mb-1 block text-sm font-semibold text-slate-700">Previous price for all sizes (₦)</label><input min="0" step="0.01" type="number" name="compare_at_price" defaultValue={editProduct?.compare_at_price ?? ''} placeholder="Optional — applies to all sizes" className="w-full rounded-lg border px-3 py-2"/><p className="mt-1 text-xs text-slate-500">This is the default slash price for every size. A previous price after a semicolon below overrides it for that size only.</p></div>
    </div>}
    {sizesRequired && <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-800">Size and price options</h3><p className="mt-1 text-xs leading-5 text-slate-600">The first price is paired with the first size automatically. Add other available sizes and prices below; shoppers choose a size before adding this product to their cart.</p></div><button type="button" onClick={() => setSizeVariants(items => items.length < 20 ? [...items, { size: '', price: '', conventional_size: '', compare_at_price: '' }] : items)} disabled={sizeVariants.length >= 20} className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs font-bold text-violet-800 disabled:opacity-50">+ Add size</button></div>
      <input type="hidden" name="size_prices_text" value={sizeVariants.filter(item => item.size.trim() && item.price.trim()).map(item => `${item.size.trim()} = ${item.price}${item.conventional_size ? ` | ${item.conventional_size}` : ''}${item.compare_at_price ? `; ${item.compare_at_price}` : ''}`).join('\n')}/>
      {sizeVariants.map((item, index) => <div key={index} className="mt-3 grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"><label className="text-xs font-semibold text-slate-600">Size<input required={index === 0} aria-label={`Size ${index + 1}`} maxLength={50} value={item.size} onChange={event => setSizeVariants(items => items.map((variant, i) => i === index ? { ...variant, size: event.target.value } : variant))} placeholder="e.g. M or 42" className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"/></label><label className="text-xs font-semibold text-slate-600">Price (₦)<input required={index === 0} aria-label={`Price for size ${item.size || index + 1}`} type="number" min="0" step="0.01" value={item.price} onChange={event => { const value = event.target.value; setSizeVariants(items => items.map((variant, i) => i === index ? { ...variant, price: value } : variant)); if (index === 0) setPrice(value); }} placeholder="Selling price" className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"/></label><label className="text-xs font-semibold text-slate-600">Previous price<input aria-label={`Previous price for size ${item.size || index + 1}`} type="number" min="0" step="0.01" value={item.compare_at_price} onChange={event => setSizeVariants(items => items.map((variant, i) => i === index ? { ...variant, compare_at_price: event.target.value } : variant))} placeholder="Optional" className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"/></label><button type="button" aria-label={`Remove size ${item.size || index + 1}`} onClick={() => { const next = sizeVariants.filter((_, i) => i !== index); if (index === 0) setPrice(next[0]?.price || ''); setSizeVariants(next); }} className="rounded-lg px-3 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50">Remove</button></div>)}
      {!sizeVariants.length && <p className="mt-3 rounded-lg border border-dashed bg-white p-3 text-xs text-slate-500">No size options yet. Add one row for each available size.</p>}
    </div>}

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {vendorProductAccess && !planEnabled
        ? <div className="sm:col-span-2">
            <p className="mb-1 text-sm font-semibold text-slate-700">Main category</p>
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{editProduct?.category || permissionCategory || 'Select an upload permission'}</p>
            <input type="hidden" name="category" value={editProduct?.category || permissionCategory}/>
            <input type="hidden" name="subcategory" value={editProduct?.subcategory || (editProduct ? '' : permissionSubcategory)}/>
            <p className="mt-1 text-xs text-slate-500">Subcategory: {editProduct?.subcategory || (editProduct ? 'Legacy / not set' : permissionSubcategory)}</p>
          </div>
        : <>
            <div><label className="mb-1 block text-sm font-semibold text-slate-700">Main category</label><select required name="category" value={selectedCategory} onChange={event => { setSelectedCategory(event.target.value); setSelectedSubcategory(''); setCustomSubcategory(''); }} className="w-full rounded-lg border bg-white px-3 py-2"><option value="" disabled>Select a main category</option>{(planEnabled ? planCategories : PRODUCT_MAIN_CATEGORIES).map(value => { const limit = vendorProductAccess?.category_product_limits?.[value]; const used = vendorProductAccess?.category_product_usage?.[value] || 0; return <option key={value} value={value}>{value}{limit ? ` · ${used}/${limit} slots used` : ''}</option>; })}{editProduct && !isProductMainCategory(editProduct.category) && <option value={editProduct.category}>{editProduct.category} (existing category)</option>}</select>{selectedCategoryLimit && <p className="mt-1 text-xs text-slate-500">{selectedCategoryUsage} of {selectedCategoryLimit} slots used in this category.</p>}</div>
            <div><label className="mb-1 block text-sm font-semibold text-slate-700">Subcategory</label><select name="subcategory" value={selectedSubcategory} onChange={event => { setSelectedSubcategory(event.target.value); setCustomSubcategory(''); }} required={!editProduct || selectedCategory !== editProduct.category || Boolean(editProduct.subcategory)} className="w-full rounded-lg border bg-white px-3 py-2"><option value="" disabled={!editProduct || selectedCategory !== editProduct.category || Boolean(editProduct.subcategory)}>{selectedCategory ? 'Select a subcategory' : 'Select a main category first'}</option>{getProductSubcategories(selectedCategory).map(value => <option key={value} value={value}>{value}</option>)}{legacySubcategory && <option value={legacySubcategory}>{legacySubcategory} (existing subcategory)</option>}</select></div>
            {selectedSubcategory === 'Other' && <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Specify the product or subcategory<input required maxLength={100} name="subcategory_custom" value={customSubcategory} onChange={event => setCustomSubcategory(event.target.value)} placeholder="For example, handmade baskets" className="mt-1 w-full rounded-lg border px-3 py-2"/></label>}
          </>}
      <div><label className="mb-1 block text-sm font-semibold text-slate-700">Brand</label><input maxLength={80} name="brand" list={`product-brand-options-${currentVendorId}`} defaultValue={editProduct?.brand || ''} placeholder="Brand name (optional; leave blank if unbranded)" className="w-full rounded-lg border px-3 py-2"/><datalist id={`product-brand-options-${currentVendorId}`}>{suggestedBrandsForCategory.map(value => <option key={value} value={value}/>)}</datalist></div>
      {isCustom
        ? <div className="sm:col-span-2"><input type="hidden" name="available_quantity" value="0"/><p className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs text-violet-900">Custom made-to-order listings do not reserve or advertise ready stock.</p></div>
        : <div><label className="mb-1 block text-sm font-semibold text-slate-700">Available quantity</label><input min="0" type="number" name="available_quantity" defaultValue={editProduct?.available_quantity ?? 0} className="w-full rounded-lg border px-3 py-2"/></div>}
      {vendorProductAccess && <div className="sm:col-span-2"><p className="mt-1 text-xs text-slate-500">Product category and subcategory are fixed by the selected upload permission.</p></div>}
    </div>

    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
      <label className="mb-1 block text-sm font-bold text-slate-800">Product photos (up to {imageLimit} total, including the main image)</label>
      <p className="mb-3 text-xs text-slate-500">The first image is the main listing image and counts toward this limit. Your current cap is {imageLimit} total photo(s){imageLimit > 1 ? `: 1 main image + up to ${imageLimit - 1} additional images` : ''}. Supported files: JPG, JPEG, PNG, WEBP, GIF or AVIF. Use the original picture file, not a web-page link, PDF, HEIC or SVG.</p>
      {!isAdmin && <p className="mb-3 rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs leading-5 text-violet-900">Photo tip: Use sharp, well-lit pictures of the actual item, with a clean background and a few helpful angles. Quality photos can build trust and attract more buyers.</p>}
      {selectedRequest?.product_image && <div className="mb-3"><p className="mb-2 text-xs font-semibold text-violet-800">The approved request image will be used for this product.</p><img src={selectedRequest.product_image} alt={`Approved image for ${selectedRequest.product_name}`} className="h-24 w-24 rounded-lg border object-cover"/></div>}
      <div onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const input = imageInputRef.current; if (!input || selectedRequest?.product_image) return; const transfer = new DataTransfer(); Array.from(event.dataTransfer.files).forEach(file => transfer.items.add(file)); input.files = transfer.files; void prepareImages(input); }} className="rounded-xl border-2 border-dashed border-violet-300 bg-white p-5 text-center transition hover:border-violet-500 hover:bg-violet-50/50">
        <span aria-hidden="true" className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-violet-800"><FaArrowUpFromBracket className="h-5 w-5"/></span>
        <p className="text-sm font-bold text-slate-800">Drop product photos here</p><p className="mt-1 text-xs text-slate-500">or choose images from your device</p>
        <input ref={imageInputRef} type="file" name="image_files" data-max-files={imageLimit} disabled={Boolean(selectedRequest?.product_image)} accept="image/jpeg,image/png,image/webp" multiple onChange={event => void prepareImages(event.currentTarget)} className="mx-auto mt-3 block max-w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-violet-700 file:px-4 file:py-2 file:font-bold file:text-white hover:file:bg-violet-800"/>
      </div>
      <p className="mt-2 text-xs text-slate-600">{selectedRequest?.product_image ? 'The approved request image is fixed to this product permission.' : selectedCount < 0 ? 'Compressing and checking image sizes…' : selectedCount ? `${selectedCount} WebP image(s) ready to upload.` : editProduct ? `${editProduct.images?.length || 0} current image(s). New images replace the gallery.` : 'JPG, PNG or WebP · maximum 800 px · '}{!selectedRequest?.product_image && <>Allowed per image: {formatUploadLimit(uploadLimits.minimum_kb)}–{formatUploadLimit(uploadLimits.maximum_kb)}. Images are compressed before upload.</>}</p>
      {editProduct?.images?.length ? <div className="mt-3 flex flex-wrap gap-2">{editProduct.images.slice(0, imageLimit).map((src, i) => <img key={`${src}-${i}`} src={src} alt={`Current product image ${i + 1}`} className="h-14 w-14 rounded-lg border object-cover"/>)}</div> : null}
    </div>

    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-bold text-slate-800">You may also like</p>
      <p className="text-xs text-slate-500">Choose how related products are selected on this product's detail page. Category is the recommended default.</p>
      <select name="related_products_mode" defaultValue={editProduct?.related_products_mode || 'category'} className="w-full rounded-lg border px-3 py-2">
        <option value="category">Same category</option>
        <option value="random">Random products</option>
        <option value="manual">Choose products manually</option>
      </select>
      <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
        {products.filter(p => p.id !== editProduct?.id).map(p => (<label key={p.id} className="flex min-w-0 items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs">
            <input type="checkbox" name="related_product_ids" value={p.id} defaultChecked={editProduct?.related_product_ids?.includes(p.id)}/>
            <span className="min-w-0"><span className="block truncate font-semibold text-slate-800">{p.title}</span><span className="block truncate text-slate-500">{p.category}</span></span>
          </label>))}
      </div>
      <p className="text-[11px] text-slate-500">Manual mode uses the checked items (up to 4). Category/random mode ignores these selections.</p>
    </div>

    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm font-bold text-slate-800">Availability & storefront</p>
      <p className="text-xs leading-5 text-slate-500">These storefront features update automatically: products are available when stock is above zero, photo galleries appear when multiple photos are added (up to 3), and each seller’s newest product from the last 30 days appears in Latest Drops.</p>
      {isAdmin && editProduct && <label className="flex items-center gap-3 text-sm font-semibold text-blue-700"><input type="checkbox" name="relist_as_latest" value="true"/> Relist this product in Latest Drops</label>}
      {isAdmin && <label className="flex items-center gap-3 text-sm text-slate-700"><input type="checkbox" name="is_top_selling" value="true" defaultChecked={editProduct?.is_top_selling ?? false}/> Feature in Top Sellers (admin only)</label>}
      <label className="flex items-center gap-3 text-sm font-semibold text-emerald-700"><input type="checkbox" name="giveaway" value="true" defaultChecked={editProduct?.giveaway ?? false}/> Announce this item as a giveaway</label>
      <input name="giveaway_announcement" defaultValue={editProduct?.giveaway_announcement || ''} placeholder="Optional giveaway announcement" className="w-full rounded-lg border px-3 py-2"/>
      <p className="text-xs leading-5 text-slate-500">Giveaways appear as clickable storefront announcements and in the shopper giveaway pop-up. This setting is available to admins and vendors.</p>
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div><label className="mb-1 block text-sm font-semibold text-slate-700">Product location</label><input name="location" defaultValue={editProduct?.location || ''} placeholder="e.g. Ikeja, Lagos" className="w-full rounded-lg border px-3 py-2"/><p className="mt-1 text-xs text-slate-500">Where the item is available for pickup or dispatch.</p></div>
      <div><label className="mb-1 block text-sm font-semibold text-slate-700">Item condition</label><select name="condition" defaultValue={editProduct?.condition || 'new'} className="w-full rounded-lg border px-3 py-2"><option value="new">New</option><option value="used">Used</option><option value="spare-part">Spare part</option></select></div>
    </div>
    <div><label className="mb-1 block text-sm font-semibold text-slate-700">Product WhatsApp fallback (optional)</label><input name="vendor_whatsapp" defaultValue={editProduct?.vendor_whatsapp || ''} placeholder="Leave blank to use your vendor profile WhatsApp" className="w-full rounded-lg border px-3 py-2"/><p className="mt-1 text-xs text-slate-500">Customers are directed to your vendor profile WhatsApp number at checkout.</p></div>
    <div><label className="mb-1 block text-sm font-semibold text-slate-700">Search keywords / tags</label><input name="tags" defaultValue={editProduct?.tags?.join(', ')} placeholder="wireless, audio, everyday" className="w-full rounded-lg border px-3 py-2"/></div>
    <div><label className="mb-1 block text-sm font-semibold text-slate-700">Description</label><textarea required maxLength={5000} name="description" rows={4} value={description} onChange={event => setDescription(event.target.value)} readOnly={Boolean(selectedRequest)} className="w-full rounded-lg border px-3 py-2 read-only:bg-slate-50"/></div>
    <div className={`grid gap-3 ${editProduct && onCancel ? 'sm:grid-cols-[auto_1fr]' : ''}`}>
      {editProduct && onCancel && <button type="button" disabled={loading} onClick={onCancel} className="group inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 font-semibold text-slate-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-100 disabled:cursor-not-allowed disabled:opacity-50">
        <FaXmark aria-hidden="true" className="h-4 w-4 text-rose-600 transition-transform group-hover:rotate-90"/>
        <span>Cancel edit</span>
      </button>}
      <button type="submit" disabled={loading || selectedCount < 0} className="w-full rounded-xl bg-slate-950 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-50">{selectedCount < 0 ? 'Optimizing photos...' : loading ? 'Saving product...' : editProduct ? 'Save product changes' : 'Publish product'}</button>
    </div>
    </div>
  </form>;
}
