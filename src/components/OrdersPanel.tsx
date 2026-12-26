import React from 'react';
import { Clock, MapPin, XCircle, RotateCcw, Receipt } from 'lucide-react';
import type { Order } from '../types';

interface OrdersPanelProps {
  orders: Order[];
  loading: boolean;
  onCancel: (orderId: string) => void;
  onReorder: (order: Order) => void;
  onRefresh: () => void;
}

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export const OrdersPanel: React.FC<OrdersPanelProps> = ({
  orders,
  loading,
  onCancel,
  onReorder,
  onRefresh,
}) => {
  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-[#1C1917]">Your Orders</h2>
            <p className="text-xs text-[#78716C]">Live simulated lifecycle updates in real time</p>
          </div>
          <button
            onClick={onRefresh}
            className="rounded-lg border border-[#E8E1D7] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#E8590C] hover:text-[#E8590C]"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="py-12 text-center text-sm text-[#78716C]">Loading orders…</p>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E8E1D7] bg-white py-16 text-center">
            <Receipt className="mb-3 h-10 w-10 text-[#D6CEC3]" />
            <p className="text-sm font-semibold text-[#44403C]">No orders yet</p>
            <p className="mt-1 text-xs text-[#78716C]">Place your first order via Genie or Browse.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => {
              const idx = STEPS.indexOf(ord.status);
              const isCancelled = ord.status === 'CANCELLED';
              const isDelivered = ord.status === 'DELIVERED';
              return (
                <div
                  key={ord.orderId}
                  className="rounded-2xl border border-[#E8E1D7] bg-white p-5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-[#1C1917]">{ord.restaurantName}</h3>
                        <code className="rounded bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] text-[#78716C]">
                          {ord.orderId}
                        </code>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[#78716C]">
                        <MapPin className="h-3 w-3" /> {ord.deliveryAddress}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                        isCancelled
                          ? 'bg-red-50 text-red-700'
                          : isDelivered
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-[#FFF4ED] text-[#E8590C]'
                      }`}
                    >
                      {ord.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Stepper */}
                  {!isCancelled && (
                    <div className="mt-4">
                      <div className="flex gap-1.5">
                        {STEPS.map((st, i) => (
                          <div key={st} className="flex-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                i <= idx ? 'bg-emerald-600' : 'bg-[#EFEAE2]'
                              }`}
                            />
                            <p
                              className={`mt-1 text-[9px] font-semibold uppercase tracking-wide ${
                                i <= idx ? 'text-emerald-800' : 'text-[#A8A29E]'
                              }`}
                            >
                              {st.replace(/_/g, ' ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Items */}
                  <div className="mt-4 space-y-1 border-t border-[#F1ECE4] pt-3 text-xs text-[#44403C]">
                    {ord.items.map((it) => (
                      <div key={it.dishId} className="flex justify-between">
                        <span>
                          {it.qty}× {it.name}
                        </span>
                        <span className="font-medium">₹{it.price * it.qty}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1ECE4] pt-3">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-bold text-[#1C1917]">Total ₹{ord.total}</span>
                      {!isCancelled && !isDelivered && ord.remainingEtaMinutes !== undefined && (
                        <span className="inline-flex items-center gap-1 text-[#E8590C]">
                          <Clock className="h-3.5 w-3.5" /> ~{ord.remainingEtaMinutes} min left
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ord.canCancel && (
                        <button
                          onClick={() => onCancel(ord.orderId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                      <button
                        onClick={() => onReorder(ord)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E8590C]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reorder
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
