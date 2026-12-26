import React, { useState } from 'react';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  Tag,
  Users,
  Sparkles,
} from 'lucide-react';
import { getDishImage } from '../utils/media';
import type { Cart, OrderPreview, UserProfile } from '../types';

interface CartPanelProps {
  cart: Cart | null;
  profile: UserProfile | null;
  preview: OrderPreview | null;
  loading: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onConfirmPlace: (confirmationId: string, confirmHighValue: boolean) => void;
  onStartGroupOrder: () => void;
  highValueAcknowledged: boolean;
  onAcknowledgeHighValue: () => void;
}

function VegMark({ type }: { type: string }) {
  const isVeg = type === 'veg';
  const isEgg = type === 'egg';
  const ring = isVeg ? 'border-[#0F8A65]' : isEgg ? 'border-[#D97706]' : 'border-[#E43B4F]';
  const dot = isVeg ? 'bg-[#0F8A65]' : isEgg ? 'bg-[#D97706]' : 'bg-[#E43B4F]';
  return (
    <span className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${ring}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
    </span>
  );
}

export const CartPanel: React.FC<CartPanelProps> = ({
  cart,
  profile,
  preview,
  loading,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onConfirmPlace,
  onStartGroupOrder,
  highValueAcknowledged,
  onAcknowledgeHighValue,
}) => {
  const [note, setNote] = useState('');
  const items = cart?.items || [];
  const isEmpty = items.length === 0;
  const isHighValue = Boolean(preview?.requires_high_value_confirm || (cart && cart.total > 2000));
  const thumb = items[0] ? getDishImage(items[0].name) : '/images/biryani.jpg';

  return (
    <aside className="flex h-full w-full flex-col bg-[#F0F0F5] lg:w-[348px] lg:border-l lg:border-[#E2E2E7]">
      {/* Restaurant mini header */}
      <div className="flex items-center justify-between border-b border-[#E2E2E7] bg-white px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          {!isEmpty ? (
            <img
              src={thumb}
              alt={cart?.restaurantName || 'Cart'}
              className="h-11 w-11 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF2E8] text-[#FC8019]">
              <ShoppingBag className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-[#02060C]">
              {isEmpty ? 'Cart Empty' : cart?.restaurantName}
            </h2>
            <p className="truncate text-[11px] font-medium text-[#686B78]">
              {isEmpty
                ? 'Good food is always cooking'
                : `${cart?.etaMinutes} mins · ${cart?.distanceKm} km`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            onClick={onClearCart}
            title="Clear cart"
            className="rounded-lg p-1.5 text-[#93959F] transition hover:bg-[#F2F2F7] hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Safety badge strip */}
      {profile && (
        <div className="flex items-center gap-1.5 bg-[#E8F7F2] px-4 py-2 text-[11px] font-semibold text-[#0F5132]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0F8A65]" />
          <span className="capitalize">{profile.diet}</span>
          <span className="truncate text-[#146C43]">
            · {profile.allergens.length > 0 ? `No ${profile.allergens.join(', ')}` : 'Allergen guard on'}
          </span>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {isEmpty ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl bg-white px-6 py-12 text-center shadow-2xs">
            <img
              src="/images/street-food.jpg"
              alt="Delicious Indian food"
              className="mb-4 h-28 w-28 rounded-full object-cover opacity-90 shadow-sm"
            />
            <p className="text-sm font-extrabold text-[#02060C]">Your cart is empty</p>
            <p className="mt-1 text-xs text-[#686B78]">
              You can go to the menu to add dishes, or ask Genie to build your meal.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Items box */}
            <div className="rounded-2xl bg-white p-3.5 shadow-2xs">
              <div className="divide-y divide-[#F0F0F5]">
                {items.map((item) => (
                  <div key={item.dishId} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <div className="mt-1">
                        <VegMark type={item.vegType} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#282C3F]">{item.name}</p>
                        {item.jainFriendly && (
                          <span className="text-[10px] font-semibold text-teal-700">Jain</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-[68px] items-center justify-between rounded border border-[#D4D5D9] bg-white px-1.5 text-xs font-extrabold text-[#1BA672]">
                        <button onClick={() => onUpdateQty(item.dishId, item.qty - 1)}>
                          <Minus className="h-3 w-3" />
                        </button>
                        <span>{item.qty}</span>
                        <button onClick={() => onUpdateQty(item.dishId, item.qty + 1)}>
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="w-11 text-right text-xs font-bold text-[#3D4152]">
                        ₹{item.price * item.qty}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Cooking request */}
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="“Any suggestions? We will pass it on...”"
                className="mt-3 h-9 w-full rounded-lg bg-[#F9F9F9] px-3 text-[11px] text-[#3D4152] placeholder:text-[#93959F] focus:outline-none focus:ring-1 focus:ring-[#FC8019]"
              />
            </div>

            {/* Coupon / Savings Strip */}
            <div className="flex items-center justify-between rounded-2xl border border-dashed border-[#A9ABB2] bg-white px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#3D4152]">
                <Tag className="h-4 w-4 text-[#FC8019]" />
                <span>
                  {cart && cart.deliveryFee === 0 ? 'Free Delivery applied!' : 'Add items up to ₹300 for free delivery'}
                </span>
              </div>
              {cart && cart.deliveryFee === 0 && (
                <span className="text-[10px] font-extrabold text-[#1BA672]">APPLIED</span>
              )}
            </div>

            {/* Group Order */}
            <button
              onClick={onStartGroupOrder}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white py-2.5 text-xs font-bold text-[#3D4152] shadow-2xs transition hover:text-[#FC8019]"
            >
              <Users className="h-3.5 w-3.5 text-[#FC8019]" /> Order together · Share group link
            </button>

            {/* Bill Details */}
            <div className="rounded-2xl bg-white p-3.5 text-xs shadow-2xs">
              <h3 className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wide text-[#02060C]">
                Bill Details
              </h3>
              <div className="space-y-2 text-[#686B78]">
                <div className="flex justify-between">
                  <span>Item Total</span>
                  <span className="font-semibold text-[#3D4152]">₹{cart?.subtotal}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Fee | {cart?.distanceKm} kms</span>
                  <span>
                    {cart?.deliveryFee === 0 ? (
                      <>
                        <span className="mr-1 line-through">₹35</span>
                        <span className="font-bold text-[#1BA672]">FREE</span>
                      </>
                    ) : (
                      <span className="font-semibold text-[#3D4152]">₹{cart?.deliveryFee}</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>GST &amp; Restaurant Charges (5%)</span>
                  <span className="font-semibold text-[#3D4152]">₹{cart?.taxes}</span>
                </div>
              </div>
              <div className="mt-3 flex justify-between border-t-2 border-[#02060C] pt-2.5 text-sm font-extrabold text-[#02060C]">
                <span>TO PAY</span>
                <span>₹{cart?.total}</span>
              </div>
            </div>

            {/* Address mini bar */}
            <div className="flex items-start gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-[11px] text-[#686B78] shadow-2xs">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FC8019]" />
              <span>
                Delivering to{' '}
                <strong className="text-[#02060C]">
                  {cart?.deliveryAddress || profile?.address || 'Home'}
                </strong>
              </span>
            </div>

            {isHighValue && (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">Safety Check: Order &gt; ₹2,000</p>
                  <p className="mt-0.5 text-[11px]">
                    Double confirmation required before placing high-value orders.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Swiggy Green CTA */}
      {!isEmpty && (
        <div className="border-t border-[#E2E2E7] bg-white p-3.5">
          {!preview ? (
            <button
              onClick={onPreviewOrder}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FC8019] px-4 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#E66D09] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Preparing…' : `Preview Order · ₹${cart?.total}`}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#686B78]">
                <span>CONFIRMATION ID</span>
                <code className="rounded bg-[#F2F2F7] px-1.5 py-0.5 font-mono text-[#02060C]">
                  {preview.confirmation_id.slice(0, 18)}…
                </code>
              </div>
              {preview.requires_high_value_confirm && !highValueAcknowledged ? (
                <button
                  onClick={onAcknowledgeHighValue}
                  className="w-full rounded-xl bg-amber-600 px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-white transition hover:bg-amber-700"
                >
                  Confirm ₹{preview.total} High Value (1/2)
                </button>
              ) : (
                <button
                  onClick={() =>
                    onConfirmPlace(
                      preview.confirmation_id,
                      Boolean(preview.requires_high_value_confirm && highValueAcknowledged)
                    )
                  }
                  disabled={loading}
                  className="w-full rounded-xl bg-[#60B246] px-4 py-3 text-sm font-extrabold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#529B3B] disabled:opacity-50"
                >
                  {loading ? 'Placing order…' : `Pay & Place Order · ₹${preview.total}`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
