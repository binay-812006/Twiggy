import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Star,
  Flame,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Users,
  Sparkles,
  Tag,
  Award,
  SlidersHorizontal,
  Plus,
  Minus,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  CUISINE_LIST,
  getCostForTwo,
  getCuisineImage,
  getDishImage,
  getEtaRangeLabel,
  getLocality,
  getOfferBadge,
  getRatingCountLabel,
  isBestseller,
} from '../utils/media';
import type { Cart, Dish, Restaurant, UserProfile } from '../types';

interface BrowsePanelProps {
  city: string;
  profile: UserProfile | null;
  cart: Cart | null;
  onAddDish: (dish: Dish, restaurant: Restaurant) => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onStartGroupOrder: (restaurantId: string) => void;
  onAskGenie: (prompt: string) => void;
}

function VegMark({ type }: { type: string }) {
  const isVeg = type === 'veg';
  const isEgg = type === 'egg';
  const borderColor = isVeg ? 'border-[#0F8A65]' : isEgg ? 'border-[#D97706]' : 'border-[#E43B4F]';
  const fillColor = isVeg ? 'bg-[#0F8A65]' : isEgg ? 'bg-[#D97706]' : 'bg-[#E43B4F]';
  return (
    <span
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] ${borderColor}`}
      title={type}
    >
      <span className={`h-2 w-2 rounded-full ${fillColor}`} />
    </span>
  );
}

export const BrowsePanel: React.FC<BrowsePanelProps> = ({
  city,
  profile,
  cart,
  onAddDish,
  onUpdateQty,
  onStartGroupOrder,
  onAskGenie,
}) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [fastOnly, setFastOnly] = useState(false);
  const [topRated, setTopRated] = useState(false);
  const [under250, setUnder250] = useState(false);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuVegOnly, setMenuVegOnly] = useState(false);
  const [genieInput, setGenieInput] = useState('');
  const stripRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [selected]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (city) params.set('city', city);
    if (cuisine !== 'All') params.set('cuisine', cuisine);
    if (query.trim()) params.set('query', query.trim());
    if (vegOnly) params.set('veg_only', 'true');
    if (openOnly) params.set('open_only', 'true');
    if (fastOnly) params.set('max_eta_minutes', '30');
    if (topRated) params.set('min_rating', '4.2');
    if (under250) params.set('max_price', '250');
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
  }, [
    city,
    cuisine,
    query,
    vegOnly,
    openOnly,
    fastOnly,
    topRated,
    under250,
    profile?.diet,
    profile?.allergens.join(','),
  ]);

  const openMenu = (r: Restaurant) => {
    setSelected(r);
    setMenuSearch('');
    setMenuVegOnly(false);
    setMenuLoading(true);
    scrollContainerRef.current?.scrollTo({ top: 0 });
    apiFetch<{ restaurant: Restaurant; dishes: Dish[] }>(`/api/restaurants/${r.id}/menu`)
      .then((res) => {
        setSelected(res.restaurant);
        setMenu(res.dishes || []);
      })
      .catch(() => setMenu([]))
      .finally(() => setMenuLoading(false));
  };

  const getCartQty = (dishId: string) => {
    if (!cart || !selected || cart.restaurantId !== selected.id) return 0;
    return cart.items.find((i) => i.dishId === dishId)?.qty || 0;
  };

  // ============================================================
  // Swiggy-style Restaurant Menu View
  // ============================================================
  if (selected) {
    const filteredMenu = menu.filter((d) => {
      if (menuVegOnly && d.veg_type !== 'veg') return false;
      if (menuSearch.trim() && !d.name.toLowerCase().includes(menuSearch.trim().toLowerCase())) {
        return false;
      }
      return true;
    });

    const offerText = getOfferBadge(selected.id);
    const locality = getLocality(selected.id, selected.city);

    return (
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto bg-white">
        <div className="mx-auto max-w-[820px] px-4 py-5 sm:px-6">
          {/* Breadcrumb */}
          <div className="mb-4 flex items-center justify-between">
            <button
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#686B78] transition hover:text-[#FC8019]"
            >
              <ArrowLeft className="h-4 w-4" /> Home / {selected.city} /{' '}
              <span className="text-[#02060C]">{selected.name}</span>
            </button>
            {selected.is_open && (
              <button
                onClick={() => onStartGroupOrder(selected.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#D4D5D9] px-3 py-1.5 text-[11px] font-bold text-[#3D4152] transition hover:border-[#FC8019] hover:text-[#FC8019]"
              >
                <Users className="h-3.5 w-3.5" /> Group Order
              </button>
            )}
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-[#02060C]">
            {selected.name}
          </h1>

          {/* Iconic Swiggy shadowed restaurant info card */}
          <div className="mt-4 rounded-[20px] bg-gradient-to-b from-white to-[#F2F2F7] p-4 shadow-[0_8px_28px_-12px_rgba(0,0,0,0.16)]">
            <div className="rounded-2xl border border-[#E2E2E7] bg-white p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[#02060C]">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1BA672] text-white">
                  <Star className="h-3 w-3 fill-current" />
                </span>
                <span>
                  {selected.rating} ({getRatingCountLabel(selected.id)} ratings)
                </span>
                <span className="text-[#93959F]">•</span>
                <span>₹{getCostForTwo(selected.price_band)} for two</span>
                {!selected.is_open && (
                  <span className="ml-auto rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                    CURRENTLY CLOSED
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-xs font-bold text-[#FC8019] underline decoration-[#FC8019]/40">
                {selected.cuisine}
              </p>

              <div className="mt-3 flex items-center gap-2.5 text-xs">
                <div className="flex flex-col items-center">
                  <span className="h-2 w-2 rounded-full bg-[#C4C4C4]" />
                  <span className="h-5 w-[1.5px] bg-[#C4C4C4]" />
                  <span className="h-2 w-2 rounded-full bg-[#C4C4C4]" />
                </div>
                <div className="space-y-2">
                  <p>
                    <span className="font-bold text-[#02060C]">Outlet</span>{' '}
                    <span className="text-[#686B78]">
                      {locality}, {selected.city}
                    </span>
                  </p>
                  <p className="font-bold text-[#02060C]">
                    {getEtaRangeLabel(
                      (selected.travel_minutes || 12) + 15
                    )}{' '}
                    <span className="font-normal text-[#686B78]">
                      · Open {selected.open_hours}
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-3 border-t border-dashed border-[#E2E2E7] pt-2.5 text-xs text-[#686B78]">
                {selected.description}
                {selected.injection_detected && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <ShieldCheck className="h-3 w-3" /> Sanitized description
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Deals for you strip */}
          <div className="mt-6">
            <h2 className="mb-3 text-lg font-extrabold text-[#02060C]">Deals for you</h2>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {[
                { title: offerText, sub: 'USE TWIGGY50' },
                { title: 'Free Delivery', sub: 'ON ORDERS ABOVE ₹299' },
                { title: 'Flat ₹75 Off', sub: 'USE GENIE75' },
              ].map((deal) => (
                <div
                  key={deal.title}
                  className="flex min-w-[215px] shrink-0 items-center gap-3 rounded-2xl border border-[#E2E2E7] bg-white p-3"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFF2E8] text-[#FC8019]">
                    <Tag className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[#02060C]">{deal.title}</div>
                    <div className="text-[11px] font-bold text-[#93959F]">{deal.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Menu search & toggles */}
          <div className="mt-7 border-b border-[#E2E2E7] pb-4">
            <div className="mb-3 text-center text-[11px] font-bold tracking-[0.22em] text-[#686B78]">
              — MENU —
            </div>
            <div className="relative">
              <Search className="absolute right-3.5 top-3 h-4 w-4 text-[#686B78]" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder={`Search for dishes in ${selected.name}`}
                className="h-10 w-full rounded-xl bg-[#F2F2F7] px-4 pr-10 text-sm text-[#02060C] placeholder:text-[#686B78] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => setMenuVegOnly((v) => !v)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  menuVegOnly
                    ? 'border-[#0F8A65] bg-[#E8F7F2] text-[#0F8A65]'
                    : 'border-[#D4D5D9] bg-white text-[#3D4152]'
                }`}
              >
                Pure Veg
              </button>
              <button
                onClick={() => onAskGenie(`Recommend the best safe dish from ${selected.name}`)}
                className="inline-flex items-center gap-1 rounded-full border border-[#FC8019]/40 bg-[#FFF2E8] px-3.5 py-1.5 text-xs font-bold text-[#FC8019] transition hover:bg-[#FC8019] hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5" /> Ask Genie to pick
              </button>
            </div>
          </div>

          {/* Recommended Dish Rows */}
          <h3 className="mt-5 mb-2 text-base font-extrabold text-[#02060C]">
            Recommended ({filteredMenu.length})
          </h3>

          {menuLoading ? (
            <div className="space-y-4 py-6">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-28 animate-pulse rounded-2xl bg-[#F2F2F7]" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[#E8E8EC]">
              {filteredMenu.map((d) => {
                const blocked = d.is_safe_for_user === false;
                const qty = getCartQty(d.id);
                const best = isBestseller(d.id, d.rating);
                const imgSrc = getDishImage(d.name, selected.cuisine);

                return (
                  <div
                    key={d.id}
                    className={`flex items-start justify-between gap-4 py-6 ${
                      blocked ? 'opacity-80' : ''
                    }`}
                  >
                    {/* Left info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <VegMark type={d.veg_type} />
                        {best && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#FC8019]">
                            <Award className="h-3.5 w-3.5" /> Bestseller
                          </span>
                        )}
                        {d.jain_friendly && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">
                            Jain
                          </span>
                        )}
                      </div>

                      <h4 className="mt-1.5 text-base font-extrabold text-[#282C3F]">
                        {d.name}
                      </h4>
                      <div className="mt-0.5 text-sm font-bold text-[#02060C]">₹{d.price}</div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-bold text-[#1BA672]">
                          <Star className="h-3.5 w-3.5 fill-current" /> {d.rating}
                        </span>
                        <span className="text-[#93959F]">•</span>
                        <span className="inline-flex items-center gap-0.5 font-medium text-[#686B78]">
                          <Flame className="h-3.5 w-3.5 text-[#FC8019]" /> Spice {d.spice_level}/5
                        </span>
                        <span className="text-[#93959F]">•</span>
                        <span className="text-[#686B78]">{d.eta_minutes ?? d.prep_minutes} mins</span>
                      </div>

                      {d.allergens.length > 0 && (
                        <p className="mt-2 text-[11px] text-[#686B78]">
                          Contains:{' '}
                          <span className="font-semibold capitalize">
                            {d.allergens.join(', ').replace(/_/g, ' ')}
                          </span>
                        </p>
                      )}

                      {blocked && d.safety_issues && d.safety_issues.length > 0 && (
                        <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>{d.safety_issues[0].reason}</span>
                        </div>
                      )}
                    </div>

                    {/* Right Swiggy square photo + overlapping ADD button */}
                    <div className="relative h-[118px] w-[132px] shrink-0">
                      <img
                        src={imgSrc}
                        alt={d.name}
                        className={`h-full w-full rounded-2xl object-cover shadow-xs ${
                          blocked || !selected.is_open ? 'grayscale-[65%]' : ''
                        }`}
                        loading="lazy"
                      />
                      <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2">
                        {qty > 0 ? (
                          <div className="flex h-8 w-[96px] items-center justify-between rounded-lg border border-[#D4D5D9] bg-white px-2 text-sm font-extrabold text-[#1BA672] shadow-md">
                            <button
                              onClick={() => onUpdateQty(d.id, qty - 1)}
                              className="px-1 hover:opacity-70"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span>{qty}</span>
                            <button
                              onClick={() => onUpdateQty(d.id, qty + 1)}
                              className="px-1 hover:opacity-70"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => onAddDish(d, selected)}
                            disabled={!selected.is_open}
                            className={`h-8 w-[96px] rounded-lg border bg-white text-xs font-extrabold uppercase tracking-wide shadow-md transition ${
                              blocked
                                ? 'border-red-200 text-red-600 hover:bg-red-50'
                                : selected.is_open
                                  ? 'border-[#D4D5D9] text-[#1BA672] hover:bg-[#F2FBF7]'
                                  : 'cursor-not-allowed border-[#E2E2E7] text-[#93959F]'
                            }`}
                          >
                            {blocked ? 'Blocked' : selected.is_open ? 'ADD' : 'Closed'}
                          </button>
                        )}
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
  }

  // ============================================================
  // Swiggy-style Home / Restaurants Feed
  // ============================================================
  return (
    <div ref={scrollContainerRef} className="flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-[1040px] px-4 py-6 sm:px-8">
        {/* Genie AI Quick-Order Strip */}
        <div className="mb-7 overflow-hidden rounded-2xl bg-gradient-to-r from-[#FC8019] via-[#FF8C2A] to-[#FF6B00] p-4 text-white shadow-[0_12px_28px_-14px_rgba(252,128,25,0.65)] sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                <Sparkles className="h-3 w-3" /> Genie AI Ordering
              </div>
              <h2 className="mt-1.5 text-lg font-extrabold sm:text-xl">
                Tell Genie what you crave — safe for your {profile?.diet || 'diet'} profile
              </h2>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (genieInput.trim()) onAskGenie(genieInput.trim());
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={genieInput}
              onChange={(e) => setGenieInput(e.target.value)}
              placeholder='Try "spicy veg under ₹300 in 30 mins" or "kuch accha jain lunch"'
              className="h-10 flex-1 rounded-xl bg-white px-4 text-xs font-medium text-[#02060C] placeholder:text-[#93959F] focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#02060C] px-4 text-xs font-bold text-white transition hover:bg-[#282C3F] sm:text-sm"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#FC8019]" /> Ask Genie
            </button>
          </form>
        </div>

        {/* "What's on your mind?" Circular Food Photo Strip */}
        <section className="border-b border-[#F0F0F5] pb-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-extrabold tracking-tight text-[#02060C]">
              What&apos;s on your mind?
            </h2>
            <div className="hidden gap-2 sm:flex">
              <button
                onClick={() => stripRef.current?.scrollBy({ left: -260, behavior: 'smooth' })}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F0F0F5] text-[#02060C] hover:bg-[#E2E2E7]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => stripRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F0F0F5] text-[#02060C] hover:bg-[#E2E2E7]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div ref={stripRef} className="no-scrollbar flex gap-5 overflow-x-auto pb-2">
            {CUISINE_LIST.map((item) => {
              const active = cuisine === item.name;
              return (
                <button
                  key={item.name}
                  onClick={() => setCuisine(active ? 'All' : item.name)}
                  className="group flex shrink-0 flex-col items-center gap-2 focus:outline-none"
                >
                  <div
                    className={`h-24 w-24 overflow-hidden rounded-full p-1 transition sm:h-28 sm:w-28 ${
                      active
                        ? 'ring-3 ring-[#FC8019] ring-offset-2'
                        : 'group-hover:scale-105'
                    }`}
                  >
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-full w-full rounded-full object-cover"
                    />
                  </div>
                  <span
                    className={`text-xs font-bold sm:text-sm ${
                      active ? 'text-[#FC8019]' : 'text-[#3D4152]'
                    }`}
                  >
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Filter Chips & Search */}
        <section className="pt-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold tracking-tight text-[#02060C]">
              Restaurants with online food delivery in {city}
            </h2>
            <span className="text-xs font-semibold text-[#686B78]">
              {restaurants.length} places
            </span>
          </div>

          <div className="mb-6 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-[260px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#686B78]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search restaurants or dishes"
                className="h-9 w-full rounded-full border border-[#D4D5D9] bg-white pl-9 pr-4 text-xs font-medium text-[#02060C] focus:border-[#FC8019] focus:outline-none"
              />
            </div>

            {[
              { label: 'Fast Delivery', active: fastOnly, toggle: () => setFastOnly((v) => !v) },
              { label: 'Ratings 4.2+', active: topRated, toggle: () => setTopRated((v) => !v) },
              { label: 'Pure Veg', active: vegOnly, toggle: () => setVegOnly((v) => !v) },
              { label: 'Under ₹250', active: under250, toggle: () => setUnder250((v) => !v) },
              { label: 'Open Now', active: openOnly, toggle: () => setOpenOnly((v) => !v) },
            ].map((chip) => (
              <button
                key={chip.label}
                onClick={chip.toggle}
                className={`inline-flex h-9 items-center gap-1 rounded-full border px-3.5 text-xs font-bold shadow-[0_2px_8px_rgba(2,6,12,0.04)] transition ${
                  chip.active
                    ? 'border-[#02060C] bg-[#F2F2F7] text-[#02060C]'
                    : 'border-[#E2E2E7] bg-white text-[#3D4152] hover:border-[#B4B4B8]'
                }`}
              >
                {chip.label}
              </button>
            ))}

            {(cuisine !== 'All' || vegOnly || openOnly || fastOnly || topRated || under250 || query) && (
              <button
                onClick={() => {
                  setCuisine('All');
                  setVegOnly(false);
                  setOpenOnly(false);
                  setFastOnly(false);
                  setTopRated(false);
                  setUnder250(false);
                  setQuery('');
                }}
                className="inline-flex h-9 items-center gap-1 px-2 text-xs font-bold text-[#FC8019] hover:underline"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>

          {/* Iconic Swiggy Photo Card Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((k) => (
                <div key={k} className="space-y-3">
                  <div className="h-44 animate-pulse rounded-2xl bg-[#F2F2F7]" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-[#F2F2F7]" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-[#F2F2F7]" />
                </div>
              ))}
            </div>
          ) : restaurants.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D4D5D9] py-16 text-center">
              <p className="text-sm font-bold text-[#02060C]">No matching restaurants right now</p>
              <p className="mt-1 text-xs text-[#686B78]">
                Try removing a filter or ask Genie for safe alternatives.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 md:grid-cols-3">
              {restaurants.map((r) => {
                const img = getCuisineImage(r.cuisine);
                const offer = getOfferBadge(r.id);
                const locality = getLocality(r.id, r.city);

                return (
                  <button
                    key={r.id}
                    onClick={() => openMenu(r)}
                    className="group flex flex-col text-left transition duration-200 hover:scale-[0.97] focus:outline-none"
                  >
                    <div className="relative h-44 w-full overflow-hidden rounded-2xl bg-[#F2F2F7] shadow-xs">
                      <img
                        src={img}
                        alt={r.name}
                        className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                          !r.is_open ? 'grayscale' : ''
                        }`}
                        loading="lazy"
                      />
                      <div className="offer-scrim absolute inset-0" />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between">
                        <span className="font-display text-lg font-extrabold tracking-tight text-white drop-shadow">
                          {r.is_open ? offer : 'CURRENTLY CLOSED'}
                        </span>
                      </div>
                      {r.injection_detected && (
                        <span
                          title="Untrusted description sanitized automatically"
                          className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shadow-sm"
                        >
                          <ShieldCheck className="h-3 w-3" /> Safe
                        </span>
                      )}
                    </div>

                    <div className="mt-3 px-1">
                      <h3 className="truncate text-base font-extrabold text-[#02060C]">
                        {r.name}
                      </h3>
                      <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-[#02060C]">
                        <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#1BA672] text-white">
                          <Star className="h-2.5 w-2.5 fill-current" />
                        </span>
                        <span>{r.rating}</span>
                        <span>•</span>
                        <span>{getEtaRangeLabel(r.estimated_eta_minutes)}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#686B78]">
                        {r.cuisine}
                      </p>
                      <div className="mt-0.5 flex items-center justify-between text-xs text-[#686B78]">
                        <span className="truncate">{locality} · {r.distance_km} km</span>
                        <span className="shrink-0 font-bold text-[#1BA672]">
                          {r.matching_safe_dishes_count ?? 0} safe
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
