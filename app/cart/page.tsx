'use client';
import Link from 'next/link';
import { useCart } from '../(public)/components/CartProvider';
import QuantityStepper from '../(public)/components/QuantityStepper';
import { useToast } from '../components/ToastProvider';
import { BackToStorefrontLink, ContinueShoppingLink } from '../(public)/components/StorefrontLinks';

export default function CartPage() {
    const { cart, cartTotal, increment, decrement, removeFromCart, isReady } = useCart();
    const { notify, confirm } = useToast();

    const handleRemove = async (id: string, title: string) => {
        const accepted = await confirm({ title: 'Remove item from cart?', message: `${title} will be removed from your cart.`, confirmText: 'Remove item', cancelText: 'Keep item', danger: true });
        if (!accepted) return;
        removeFromCart(id);
        notify('success', `${title} was removed from your cart.`, 'Cart updated');
    };

    if (!isReady) {
        return <main className="mx-auto max-w-5xl px-4 py-20 text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-violet-100 border-t-violet-600"/><p className="mt-4 text-sm font-semibold text-slate-500">Restoring your cart…</p></main>;
    }

    if (!cart.length) {
        return <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12"><BackToStorefrontLink/><section className="mx-auto mt-8 max-w-xl rounded-3xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm sm:px-10"><div aria-hidden="true" className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-violet-50 text-violet-700"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-8 w-8"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l2.2 11.1a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 7H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg></div><p className="mt-5 text-xs font-bold uppercase tracking-[.2em] text-violet-600">Your shopping bag</p><h1 className="mt-2 text-3xl font-black text-slate-950">Your cart is empty</h1><p className="mt-3 text-sm leading-6 text-slate-500">Browse the store and add items you would like to ask sellers about.</p><ContinueShoppingLink className="mt-6"/></section></main>;
    }

    return <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex items-end justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-violet-600">Your cart</p><h1 className="mt-1 text-3xl font-black">Review your items</h1></div>
        <BackToStorefrontLink label="Keep browsing" className="hidden sm:inline-flex"/>
      </div>
      <div className="mt-8 space-y-3">
        {cart.map(item => {
          const itemKey = item.cart_key || item.id;
          const otherSizeQuantity = cart
            .filter(other => other.id === item.id && (other.cart_key || other.id) !== itemKey)
            .reduce((sum, other) => sum + other.quantity, 0);
          const maxForItem = Math.max(1, (item.available_quantity ?? Number.POSITIVE_INFINITY) - otherSizeQuantity);
          return <article key={itemKey} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <img src={item.images?.[0]} alt={item.title} className="h-20 w-20 shrink-0 rounded-xl bg-slate-100 object-cover sm:h-24 sm:w-24"/>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-bold text-slate-950">{item.title}</h2>
                <p className="mt-1 text-sm text-slate-500">{item.selected_size ? `Size: ${item.selected_size} · ` : ''}₦{item.price.toLocaleString()} each</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <QuantityStepper
                    compact
                    value={item.quantity}
                    onDecrease={() => decrement(itemKey)}
                    onIncrease={() => increment(itemKey)}
                    decreaseDisabled={item.quantity <= 1}
                    increaseDisabled={item.quantity >= maxForItem}
                    decreaseLabel={item.quantity <= 1 ? 'Minimum quantity is 1' : 'Decrease quantity'}
                  />
                  <button type="button" onClick={() => void handleRemove(itemKey, item.title)} className="rounded-full px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500">Remove</button>
                </div>
              </div>
            </div>
            <p className="pl-24 text-lg font-black tabular-nums text-slate-950 sm:pl-0 sm:text-right">₦{(item.price * item.quantity).toLocaleString()}</p>
          </article>;
        })}
      </div>
      <div className="mt-6 flex flex-col items-stretch gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <ContinueShoppingLink className="order-2 sm:order-1"/>
        <div className="order-1 flex flex-col gap-3 sm:order-2 sm:items-end">
        <div className="text-xl font-black">Total: ₦{cartTotal.toLocaleString()}</div>
        <Link href="/checkout" className="rounded-xl bg-slate-950 px-6 py-3 font-bold text-white transition hover:bg-violet-700">Proceed to checkout</Link>
        </div>
      </div>
    </main>;
}
