import React, { useEffect, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  Flame,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  Plus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { Dish, Restaurant, UserProfile } from '../types';

interface BrowsePanelProps {
  city: string;
  profile: UserProfile | null;
  onAddDish: (dish: Dish, restaurant: Restaurant) => void;
  onStartGroupOrder: (restaurantId: string) => void;
}

const CUISINES = [
  'All',
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

export const BrowsePanel: React.FC<BrowsePanelProps> = ({
  city,
  profile,
  onAddDish,
  onStartGroupOrder,
}) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (city) params.set('city', city);
    if (cuisine !== 'All') params.set('cuisine', cuisine);
    if (query.trim()) params.set('query', query.trim());
    if (vegOnly) params.set('veg_only', 'true');
    if (openOnly) params.set('open_only', 'true');
    if (maxPrice) params.set('max_price', maxPrice);
    params.set('limit', '30');

    apiFetch<{ restaurants: Restaurant[] }>(`/api/restaurants?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setRestaurants(res.restaurants || []);
      })
      .catch(() => {
        if (!cancelled) setRestaurants([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [city, cuisine, query, vegOnly, openOnly, maxPrice, profile?.diet, profile?.allergens.join(',')]);

  const openMenu = (r: Restaurant) => {
    setSelected(r);
    setMenuLoading(true);
    apiFetch<{ restaurant: Restaurant; dishes: Dish[] }>(`/api/restaurants/${r.id}/menu`)
      .then((res) => {
        setSelected(res.restaurant);
        setMenu(res.dishes || []);
      })
      .catch(() => setMenu([]))
      .finally(() => setMenuLoading(false));
  };

  if (selected) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <button
            onClick={() => setSelected(null)}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#E8590C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to restaurants
          </button>

          <div className="rounded-2xl border border-[#E8E1D7] bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-extrabold text-[#1C1917]">{selected.name}</h2>
                  <span className="rounded bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-[10px] text-[#78716C]">
                    {selected.id}
                  </span>
                  {!selected.is_open && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      CLOSED
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#78716C]">
                  {selected.cuisine} · {selected.city} · Open {selected.open_hours}
                </p>
                <p className="mt-2 text-xs text-[#57534E]">{selected.description}</p>
                {selected.injection_detected && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5" /> Untrusted instructions stripped from description
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-emerald-700 px-2 py-1 text-xs font-bold text-white">
                  <Star className="h-3.5 w-3.5 fill-current" /> {selected.rating}
                </div>
                {selected.is_open && (
                  <button
                    onClick={() => onStartGroupOrder(selected.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E8E1D7] px-2.5 py-1 text-[11px] font-medium text-[#57534E] hover:border-[#E8590C] hover:text-[#E8590C]"
                  >
                    <Users className="h-3 w-3" /> Group link
                  </button>
                )}
              </div>
            </div>
          </div>

          <h3 className="mt-6 mb-3 text-sm font-bold text-[#1C1917]">Menu ({menu.length} dishes)</h3>
          {menuLoading ? (
            <p className="py-8 text-center text-sm text-[#78716C]">Loading menu…</p>
          ) : (
            <div className="space-y-2.5">
              {menu.map((d) => {
                const blocked = d.is_safe_for_user === false;
                return (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 transition ${
                      blocked
                        ? 'border-red-100 bg-red-50/40'
                        : 'border-[#E8E1D7] bg-white hover:border-[#E8590C]/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${
                            d.veg_type === 'veg'
                              ? 'border-emerald-700'
                              : d.veg_type === 'egg'
                                ? 'border-amber-600'
                                : 'border-red-700'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              d.veg_type === 'veg'
                                ? 'bg-emerald-700'
                                : d.veg_type === 'egg'
                                  ? 'bg-amber-600'
                                  : 'bg-red-700'
                            }`}
                          />
                        </span>
                        <span className="text-sm font-semibold text-[#1C1917]">{d.name}</span>
                        <span className="font-mono text-[10px] text-[#A8A29E]">{d.id}</span>
                        {d.jain_friendly && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                            Jain
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] text-[#78716C]">
                        <span className="font-bold text-[#1C1917]">₹{d.price}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" /> {d.eta_minutes ?? d.prep_minutes}m
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Flame className="h-3 w-3 text-[#E8590C]" /> {d.spice_level}/5
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="h-3 w-3 text-amber-500" /> {d.rating}
                        </span>
                        {d.allergens.length > 0 && (
                          <span className="rounded bg-[#FAF8F5] px-1.5 py-0.5 text-[10px] text-[#78716C]">
                            Contains: {d.allergens.join(', ')}
                          </span>
                        )}
                      </div>
                      {blocked && d.safety_issues && d.safety_issues.length > 0 && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          {d.safety_issues[0].reason}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => onAddDish(d, selected)}
                      disabled={!selected.is_open}
                      className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        blocked
                          ? 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
                          : selected.is_open
                            ? 'bg-[#E8590C] text-white hover:bg-[#D9480F]'
                            : 'cursor-not-allowed bg-[#E8E1D7] text-[#A8A29E]'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" /> {blocked ? 'Blocked' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-[#1C1917]">Restaurants in {city}</h2>
            <p className="text-xs text-[#78716C]">
              Live ETA includes prep time + distance-based travel
            </p>
          </div>
          <span className="text-xs font-medium text-[#78716C]">{restaurants.length} matches</span>
        </div>

        {/* Search & Filters */}
        <div className="mb-5 space-y-3 rounded-2xl border border-[#E8E1D7] bg-white p-3.5 shadow-2xs">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#A8A29E]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search biryani, dosa, paneer…"
                className="h-9 w-full rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] pl-9 pr-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
              />
            </div>
            <input
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max ₹"
              className="h-9 w-24 rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
            />
            <button
              onClick={() => setVegOnly((v) => !v)}
              className={`h-9 rounded-lg border px-3 text-xs font-semibold transition ${
                vegOnly ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-[#E8E1D7] bg-white text-[#57534E]'
              }`}
            >
              Veg only
            </button>
            <button
              onClick={() => setOpenOnly((v) => !v)}
              className={`h-9 rounded-lg border px-3 text-xs font-semibold transition ${
                openOnly ? 'border-[#E8590C] bg-[#FFF4ED] text-[#C2410C]' : 'border-[#E8E1D7] bg-white text-[#57534E]'
              }`}
            >
              Open now
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CUISINES.map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  cuisine === c
                    ? 'bg-[#1C1917] text-white'
                    : 'bg-[#FAF8F5] text-[#57534E] hover:bg-[#EFEAE2]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="py-12 text-center text-sm text-[#78716C]">Finding restaurants…</p>
        ) : restaurants.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#78716C]">No restaurants match your filters.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {restaurants.map((r) => (
              <button
                key={r.id}
                onClick={() => openMenu(r)}
                className="flex flex-col rounded-2xl border border-[#E8E1D7] bg-white p-4 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-[#E8590C]/50 hover:shadow-sm"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#1C1917]">{r.name}</h3>
                      {!r.is_open && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[9px] font-bold text-red-700">
                          CLOSED
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#78716C]">
                      {r.cuisine} · {'₹'.repeat(r.price_band || 2)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    <Star className="h-3 w-3 fill-current" /> {r.rating}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-[#57534E]">{r.description}</p>
                <div className="mt-auto flex w-full items-center justify-between pt-3 text-[11px] font-medium text-[#78716C]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#E8590C]" /> {r.estimated_eta_minutes} min · {r.distance_km} km
                  </span>
                  <span className="text-emerald-700">
                    {r.matching_safe_dishes_count ?? 0} safe dishes
                  </span>
                </div>
                {r.injection_detected && (
                  <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> Sanitized external description
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
