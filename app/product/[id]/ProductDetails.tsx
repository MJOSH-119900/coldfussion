'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import ProductCard from '../../(public)/components/ProductCard';
import { useCart } from '../../(public)/components/CartProvider';
import { Product } from '../../(public)/components/types/store';
import { useBranding } from '../../(public)/components/BrandingProvider';
import { normalizeProductMainCategory } from '../../../lib/product-categories';
import { FaArrowLeft, FaCartShopping, FaHeart, FaMinus, FaPlus, FaThumbsUp } from 'react-icons/fa6';

export default function ProductDetails({ product, relatedProducts = [] }: { product?: Product; relatedProducts?: Product[] }) {
  const [activeImage, setActiveImage] = useState(0);
  const [liked, setLiked] = useState(false);
  const [inWishlist, setInWishlist] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const router = useRouter();
  const { addToCart } = useCart();
  const { brand } = useBranding();

  useEffect(() => {
    if (!product) return;
    try {
      const likes: string[] = JSON.parse(localStorage.getItem('user_likes') || '[]');
      const wishlist: string[] = JSON.parse(localStorage.getItem('user_wishlist') || '[]');
      queueMicrotask(() => {
        setLiked(likes.includes(product.id));
        setInWishlist(wishlist.includes(product.id));
      });
    } catch { /* ignore invalid legacy storage */ }
  }, [product]);

  if (!product) return <main className="py-24 text-center"><p className="font-semibold">Product not found.</p><Link href="/" className="mt-4 inline-block text-violet-700">Back to {brand.companyName}</Link></main>;

  const gallery = (product.images || []).slice(0, 3);
  const related = relatedProducts.filter(p => p.id !== product.id).slice(0, 4);

  const toggleLike = () => {
    const likes: string[] = JSON.parse(localStorage.getItem('user_likes') || '[]');
    const updated = liked ? likes.filter(value => value !== product.id) : [...likes, product.id];
    localStorage.setItem('user_likes', JSON.stringify(updated));
    setLiked(!liked);
  };

  const toggleWishlist = () => {
    const wishlist: string[] = JSON.parse(localStorage.getItem('user_wishlist') || '[]');
    const updated = inWishlist ? wishlist.filter(value => value !== product.id) : [...wishlist, product.id];
    localStorage.setItem('user_wishlist', JSON.stringify(updated));
    setInWishlist(!inWishlist);
  };

  const addCurrentToCart = () => addToCart(product, quantity);
  const buyNow = () => {
    addToCart(product, quantity);
    router.push('/checkout?buyNow=' + encodeURIComponent(product.id) + '&qty=' + quantity);
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <Link href="/" className="mb-7 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-violet-700"><FaArrowLeft aria-hidden="true" className="h-3 w-3 text-violet-700"/> Back to {brand.companyName}</Link>
      <div className="grid gap-10 md:grid-cols-2">
        <div>
          <div className="overflow-hidden rounded-3xl bg-slate-100">
            {gallery[activeImage] ? <img src={gallery[activeImage]} alt={product.title} className="h-[420px] w-full object-cover sm:h-[520px]" /> : <div className="grid h-[420px] place-items-center text-slate-400">No image available</div>}
          </div>
          {gallery.length > 1 && <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-7">{gallery.map((src, index) => <button key={`${src}-${index}`} onClick={() => setActiveImage(index)} aria-label={`View product image ${index + 1}`} className={`overflow-hidden rounded-xl border-2 ${activeImage === index ? 'border-violet-600' : 'border-transparent'}`}><img src={src} alt="" className="h-16 w-full object-cover sm:h-20" /></button>)}</div>}
        </div>
        <div className="py-2">
          <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-violet-700">{normalizeProductMainCategory(product.category)}{product.subcategory ? ` · ${product.subcategory}` : ''}</span>
          <h1 className="mt-5 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">{product.title}</h1>
          <p className="mt-4 text-3xl font-black text-violet-700">₦{product.price.toLocaleString()}</p>
          <p className="mt-6 leading-7 text-slate-600">{product.description}</p>

          <div className="mt-7 flex items-center gap-3">
            <label htmlFor="quantity" className="text-sm font-semibold text-slate-600">Quantity</label>
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-200">
              <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity(q => Math.max(1, q - 1))} className="grid h-10 w-10 place-items-center text-violet-700"><FaMinus aria-hidden="true" className="h-3.5 w-3.5"/></button>
              <span className="min-w-10 text-center font-bold">{quantity}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQuantity(q => q + 1)} className="grid h-10 w-10 place-items-center text-violet-700"><FaPlus aria-hidden="true" className="h-3.5 w-3.5"/></button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={addCurrentToCart} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-4 font-bold text-white transition hover:bg-violet-700"><FaCartShopping aria-hidden="true" className="h-4 w-4 text-violet-200"/> Add to cart</button>
            <button type="button" onClick={buyNow} className="rounded-xl bg-violet-600 px-5 py-4 font-bold text-white transition hover:bg-violet-700">Buy now</button>
          </div>
          <Link href="/cart" className="mt-3 block text-center text-sm font-semibold text-slate-500 hover:text-violet-700">View cart</Link>

          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={toggleLike} aria-pressed={liked} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold"><FaThumbsUp aria-hidden="true" className={`h-4 w-4 ${liked ? 'text-rose-600' : 'text-slate-400'}`}/>{liked ? 'Liked' : 'Like'}</button>
            <button onClick={toggleWishlist} aria-pressed={inWishlist} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold"><FaHeart aria-hidden="true" className={`h-4 w-4 ${inWishlist ? 'text-rose-600' : 'text-slate-400'}`}/>{inWishlist ? 'Saved' : 'Wishlist'}</button>
          </div>
          <p className="mt-4 text-xs text-slate-400">WhatsApp checkout remains available from the checkout page.</p>
        </div>
      </div>
      {related.length > 0 && <section className="mt-20 border-t border-slate-200 pt-10"><h2 className="mb-6 text-2xl font-black text-slate-950">You may also like</h2><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{related.map(p => <ProductCard key={p.id} product={p} />)}</div></section>}
    </main>
  );
}
