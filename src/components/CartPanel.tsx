import React from 'react';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Clock,
  ShieldCheck,
  AlertTriangle,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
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

function VegDot({ type }: { type: string }) {
  const color =
    type === 'veg' ? 'border-emerald-700 bg-emerald-700' : type === 'egg' ? 'border-amber-600 bg-amber-600' : 'border-red-700 bg-red-700';
  const ring =
    type === 'veg' ? 'border-emerald-700' : type === 'egg' ? 'border-amber-600' : 'border-red-700';
  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${ring}`}
      title={type}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${color}`} />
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
  const items = cart?.items || [];
  const isEmpty = items.length === 0;
  const isHighValue = Boolean(preview?.requires_high_value_confirm || (cart && cart.total > 2000));

  return (
    <aside className="flex h-full w-full flex-col bg-white lg:w-[340px] lg:border-l lg:border-[#E8E1D7]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#EFEAE2] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF4ED] text-[#E8590C]">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#1C1917]">Your Cart</h2>
            <p className="text-[11px] text-[#78716C]">
              {isEmpty ? 'Empty' : `${items.reduce((s, i) => s + i.qty, 0)} item(s) · ${cart?.restaurantName}`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            onClick={onClearCart}
            title="Clear cart"
            className="rounded-lg p-1.5 text-[#A8A29E] transition hover:bg-[#FAF8F5] hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Safety badge strip */}
      {profile && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EFEAE2] bg-[#F6FBF7] px-5 py-2.5 text-[11px] text-[#14532D]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span className="font-semibold capitalize">{profile.diet}</span>
          {profile.allergens.length > 0 ? (
            <span className="text-[#166534]">· No {profile.allergens.join(', ')}</span>
          ) : (
            <span className="text-[#166534]">· No allergens blocked</span>
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {isEmpty ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-[#D6CEC3]">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <p className="text-sm font-semibold text-[#44403C]">Your basket is waiting</p>
            <p className="mt-1 max-w-[220px] text-xs text-[#78716C]">
              Ask Genie for something spicy under ₹300, or browse menus to add safe dishes.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Delivery ETA & address */}
            <div className="rounded-xl border border-[#EFEAE2] bg-[#FAF8F5] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1C1917]">{cart?.restaurantName}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#E8590C] shadow-xs">
                  <Clock className="h-3 w-3" /> {cart?.etaMinutes} min
                </span>
              </div>
              <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-[#78716C]">
                <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                <span>
                  {cart?.deliveryAddress || profile?.address || 'City center'} ({cart?.distanceKm} km · {cart?.prepMinutes}m prep + {cart?.travelMinutes}m ride)
                </span>
              </div>
            </div>

            {/* Line items */}
            <div className="divide-y divide-[#F1ECE4]">
              {items.map((item) => (
                <div key={item.dishId} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <VegDot type={item.vegType} />
                      <span className="truncate text-sm font-medium text-[#1C1917]">{item.name}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#78716C]">
                      <span>₹{item.price}</span>
                      {item.jainFriendly && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 font-medium text-teal-700">Jain</span>
                      )}
                      {item.spiceLevel >= 4 && (
                        <span className="rounded bg-orange-50 px-1.5 py-0.5 font-medium text-orange-700">
                          Spicy {item.spiceLevel}/5
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center rounded-lg border border-[#E8E1D7] bg-white">
                      <button
                        onClick={() => onUpdateQty(item.dishId, item.qty - 1)}
                        className="px-2 py-1 text-[#57534E] hover:text-[#E8590C]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold text-[#1C1917]">{item.qty}</span>
                      <button
                        onClick={() => onUpdateQty(item.dishId, item.qty + 1)}
                        className="px-2 py-1 text-[#57534E] hover:text-[#E8590C]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-semibold text-[#1C1917]">₹{item.price * item.qty}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Group order button */}
            <button
              onClick={onStartGroupOrder}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D6CEC3] px-3 py-2 text-xs font-medium text-[#57534E] transition hover:border-[#E8590C] hover:bg-[#FFF4ED] hover:text-[#E8590C]"
            >
              <Users className="h-3.5 w-3.5" /> Start Group Order Link
            </button>

            {/* Bill breakdown */}
            <div className="space-y-1.5 rounded-xl border border-[#EFEAE2] bg-[#FAF8F5] p-3.5 text-xs">
              <div className="flex justify-between text-[#57534E]">
                <span>Item subtotal</span>
                <span>₹{cart?.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>Delivery fee</span>
                <span>{cart?.deliveryFee === 0 ? <span className="font-medium text-emerald-700">FREE</span> : `₹${cart?.deliveryFee}`}</span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>GST (5%)</span>
                <span>₹{cart?.taxes}</span>
              </div>
              <div className="flex justify-between border-t border-[#E8E1D7] pt-2 text-sm font-bold text-[#1C1917]">
                <span>Total</span>
                <span>₹{cart?.total}</span>
              </div>
            </div>

            {/* High-value warning */}
            {isHighValue && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">High-value safety check (&gt; ₹2,000)</p>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Orders above ₹2,000 require a second confirmation before placing.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer CTAs */}
      {!isEmpty && (
        <div className="border-t border-[#EFEAE2] bg-white p-4">
          {!preview ? (
            <button
              onClick={onPreviewOrder}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E8590C] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#D9480F] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Preparing preview…' : `Preview Order · ₹${cart?.total}`}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#78716C]">
                <span>Preview ID</span>
                <code className="rounded bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] text-[#44403C]">
                  {preview.confirmation_id.slice(0, 18)}…
                </code>
              </div>
              {preview.requires_high_value_confirm && !highValueAcknowledged ? (
                <button
                  onClick={onAcknowledgeHighValue}
                  className="w-full rounded-xl bg-amber-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-700"
                >
                  I understand this is ₹{preview.total} (Step 1/2)
                </button>
              ) : (
                <button
                  onClick={() => onConfirmPlace(preview.confirmation_id, Boolean(preview.requires_high_value_confirm && highValueAcknowledged))}
                  disabled={loading}
                  className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  {loading ? 'Placing order…' : `Confirm & Place Order · ₹${preview.total}`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
