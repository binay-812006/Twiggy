import React from 'react';
import { Clock, MapPin, XCircle, RotateCcw, Receipt, CheckCircle2 } from 'lucide-react';
import { getDishImage } from '../utils/media';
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
    <div className="flex-1 overflow-y-auto bg-[#F0F0F5] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-extrabold text-[#02060C]">Past Orders</h2>
            <p className="text-xs text-[#686B78]">Live simulated updates pushed in real time</p>
          </div>
          <button
            onClick={onRefresh}
            className="rounded-lg border border-[#D4D5D9] bg-white px-3.5 py-2 text-xs font-bold text-[#3D4152] hover:border-[#FC8019] hover:text-[#FC8019]"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="h-44 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-white py-16 text-center shadow-2xs">
            <Receipt className="mb-3 h-10 w-10 text-[#D4D5D9]" />
            <p className="text-sm font-extrabold text-[#02060C]">No orders yet</p>
            <p className="mt-1 text-xs text-[#686B78]">Place your first order via Menus or Genie AI.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => {
              const idx = STEPS.indexOf(ord.status);
              const isCancelled = ord.status === 'CANCELLED';
              const isDelivered = ord.status === 'DELIVERED';
              const thumb = ord.items[0] ? getDishImage(ord.items[0].name) : '/images/biryani.jpg';
              return (
                <div key={ord.orderId} className="rounded-2xl bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <img
                        src={thumb}
                        alt={ord.restaurantName}
                        className="h-16 w-16 shrink-0 rounded-xl object-cover"
                      />
                      <div>
                        <h3 className="text-base font-extrabold text-[#02060C]">
                          {ord.restaurantName}
                        </h3>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-[#686B78]">
                          <MapPin className="h-3 w-3 text-[#FC8019]" /> {ord.deliveryAddress}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-[#93959F]">
                          ORDER #{ord.orderId}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      {isDelivered ? (
                        <span className="inline-flex items-center gap-1 text-[#1BA672]">
                          Delivered <CheckCircle2 className="h-4 w-4" />
                        </span>
                      ) : isCancelled ? (
                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] text-red-700">
                          Cancelled
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#FFF2E8] px-2.5 py-1 text-[11px] text-[#FC8019]">
                          {ord.status.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {!isCancelled && (
                    <div className="mt-4 flex gap-1.5">
                      {STEPS.map((st, i) => (
                        <div key={st} className="flex-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              i <= idx ? 'bg-[#1BA672]' : 'bg-[#F0F0F5]'
                            }`}
                          />
                          <p
                            className={`mt-1 text-[9px] font-bold uppercase tracking-wide ${
                              i <= idx ? 'text-[#1BA672]' : 'text-[#93959F]'
                            }`}
                          >
                            {st.replace(/_/g, ' ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 border-t border-dashed border-[#E2E2E7] pt-3 text-xs font-medium text-[#3D4152]">
                    {ord.items.map((it) => `${it.name} × ${it.qty}`).join(', ')}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-extrabold text-[#02060C]">Total Paid: ₹{ord.total}</span>
                      {!isCancelled && !isDelivered && ord.remainingEtaMinutes !== undefined && (
                        <span className="inline-flex items-center gap-1 font-bold text-[#FC8019]">
                          <Clock className="h-3.5 w-3.5" /> ~{ord.remainingEtaMinutes} mins left
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ord.canCancel && (
                        <button
                          onClick={() => onCancel(ord.orderId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-extrabold uppercase text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                      <button
                        onClick={() => onReorder(ord)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FC8019] px-4 py-2 text-xs font-extrabold uppercase text-white transition hover:bg-[#E66D09]"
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
