import React, { useEffect, useState } from 'react';
import { X, Users, Copy, Check, Plus, ShoppingBag } from 'lucide-react';
import { apiFetch } from '../api';
import type { Dish, GroupCart } from '../types';

interface GroupOrderModalProps {
  code: string;
  isHost: boolean;
  onClose: () => void;
  onImport: (code: string) => Promise<void>;
}

export const GroupOrderModal: React.FC<GroupOrderModalProps> = ({
  code,
  isHost,
  onClose,
  onImport,
}) => {
  const [group, setGroup] = useState<GroupCart | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [friendName, setFriendName] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const shareUrl = `${window.location.origin}/?group=${code}`;

  const loadGroup = () => {
    setLoading(true);
    apiFetch<{ ok: boolean; group: GroupCart; dishes: Dish[] }>(`/api/groups/${code}`)
      .then((res) => {
        setGroup(res.group);
        setDishes(res.dishes || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadGroup();
  }, [code]);

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddFriendItem = async (dishId: string) => {
    setError('');
    try {
      const res = await apiFetch<{ group: GroupCart }>(`/api/groups/${code}/items`, {
        method: 'POST',
        body: JSON.stringify({
          friendName: friendName.trim() || 'Friend',
          dishId,
          qty: 1,
        }),
      });
      setGroup(res.group);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E8E1D7] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFEAE2] px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#E8590C]" />
            <div>
              <h2 className="text-base font-extrabold text-[#1C1917]">Group Order · {code}</h2>
              <p className="text-xs text-[#78716C]">
                {group ? `${group.restaurantName} · Hosted by ${group.hostName}` : 'Loading shared basket…'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF8F5]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {loading ? (
            <p className="py-8 text-center text-sm text-[#78716C]">Loading group basket…</p>
          ) : !group ? (
            <p className="py-8 text-center text-sm text-red-600">{error || 'Group order not found.'}</p>
          ) : (
            <>
              {/* Share link */}
              <div className="flex items-center gap-2 rounded-xl border border-[#E8E1D7] bg-[#FAF8F5] px-3 py-2">
                <span className="flex-1 truncate font-mono text-[11px] text-[#44403C]">{shareUrl}</span>
                <button
                  onClick={handleCopy}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#E8590C]"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              {/* Current group items */}
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#78716C]">
                  Group Basket ({group.items.length} item{group.items.length === 1 ? '' : 's'} · ₹{group.subtotal})
                </h3>
                {group.items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#E8E1D7] py-4 text-center text-xs text-[#78716C]">
                    No items added yet. Friends can add dishes below!
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1ECE4] rounded-xl border border-[#E8E1D7] bg-white px-3">
                    {group.items.map((it) => (
                      <div key={it.entryId} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-semibold text-[#1C1917]">{it.name}</span>
                          <span className="ml-2 rounded bg-[#FFF4ED] px-1.5 py-0.5 text-[10px] font-medium text-[#C2410C]">
                            {it.addedBy}
                          </span>
                        </div>
                        <span className="font-bold text-[#1C1917]">₹{it.price * it.qty}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add your pick */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#44403C]">Your Name</label>
                <input
                  type="text"
                  value={friendName}
                  onChange={(e) => setFriendName(e.target.value)}
                  placeholder="e.g. Aarav"
                  className="mb-2.5 h-9 w-full rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
                />
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {dishes.slice(0, 12).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded-lg border border-[#EFEAE2] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-[#1C1917]">{d.name}</span>
                        <span className="ml-2 text-[#78716C]">₹{d.price}</span>
                      </div>
                      <button
                        onClick={() => handleAddFriendItem(d.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#E8590C] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#D9480F]"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {isHost && group.items.length > 0 && (
                <button
                  onClick={() => onImport(code)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  <ShoppingBag className="h-4 w-4" /> Pull Group Items into My Cart (₹{group.subtotal})
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
