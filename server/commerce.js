import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { getDb, getAdminAuth } from './firebase.js';
import {
  ensureCatalogLoaded,
  getCatalog,
  getRestaurantById,
  getDishById,
  getDishesForRestaurant,
  getCityCenter,
  normalizeCity,
  computeDeliveryEta,
  computeTravelMinutes,
} from './catalog.js';
import {
  HIGH_VALUE_THRESHOLD_INR,
  CONFIRMATION_TTL_MS,
  normalizeAllergens,
  normalizeDiet,
  evaluateDishSafety,
  sanitizeRestaurantForOutput,
} from './guardrails.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

// Order lifecycle stages and simulated transition offsets (seconds since PLACED)
export const ORDER_STAGES = [
  { status: 'PLACED', offsetSec: 0, label: 'Order placed with restaurant' },
  { status: 'ACCEPTED', offsetSec: 12, label: 'Restaurant accepted your order' },
  { status: 'PREPARING', offsetSec: 30, label: 'Chef is preparing your meal' },
  { status: 'OUT_FOR_DELIVERY', offsetSec: 55, label: 'Delivery partner is on the way' },
  { status: 'DELIVERED', offsetSec: 85, label: 'Delivered — enjoy your meal!' },
];

const CANCELLABLE_STATUSES = new Set(['PLACED', 'ACCEPTED', 'PREPARING']);
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for personal/eval tokens

// In-memory store fallback used ONLY if Firestore cannot be reached (e.g. local offline CI)
// Production on Cloud Run always persists to Firestore.
const mem = {
  profiles: new Map(),
  carts: new Map(),
  confirmations: new Map(),
  orders: new Map(),
  tokens: new Map(),
  messages: new Map(),
  groups: new Map(),
};

let useFirestore = true;

async function withStore(firestoreFn, fallbackFn) {
  if (!useFirestore) return fallbackFn();
  try {
    return await firestoreFn(getDb());
  } catch (err) {
    if (
      String(err.message || '').includes('Could not load the default credentials') ||
      String(err.message || '').includes('Unable to detect a Project Id') ||
      String(err.message || '').includes('Firestore is not initialized')
    ) {
      console.warn('[store] Switching to ephemeral memory store (no ADC credentials in local environment).');
      useFirestore = false;
      return fallbackFn();
    }
    throw err;
  }
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

export function computeCartPricing(items, restaurant, profile) {
  const subtotal = items.reduce((sum, it) => sum + Number(it.price) * Number(it.qty), 0);
  const maxPrep = items.reduce((max, it) => Math.max(max, Number(it.prepMinutes || 15)), 0);
  const { distanceKm, travelMinutes, etaMinutes } = restaurant
    ? computeDeliveryEta(restaurant, maxPrep || 15, profile)
    : { distanceKm: 0, travelMinutes: 0, etaMinutes: 0 };
  const deliveryFee = items.length === 0 ? 0 : subtotal >= 300 ? 0 : Math.min(45, Math.max(20, Math.round(distanceKm * 6)));
  const taxes = Math.round(subtotal * 0.05);
  const total = subtotal + deliveryFee + taxes;
  return { subtotal, deliveryFee, taxes, total, distanceKm, prepMinutes: maxPrep, travelMinutes, etaMinutes };
}

export function computeCartHash(restaurantId, items, deliveryAddress) {
  const canonical = {
    restaurantId: restaurantId || '',
    deliveryAddress: String(deliveryAddress || '').trim(),
    items: [...items]
      .map((i) => ({ dishId: i.dishId, qty: Number(i.qty), price: Number(i.price) }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return sha256(JSON.stringify(canonical));
}

export function emptyCart(ownerId) {
  return {
    ownerId,
    restaurantId: null,
    restaurantName: null,
    items: [],
    subtotal: 0,
    deliveryFee: 0,
    taxes: 0,
    total: 0,
    distanceKm: 0,
    prepMinutes: 0,
    travelMinutes: 0,
    etaMinutes: 0,
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================
// Auth & User Profiles
// ============================================================

export function defaultProfile(uid, overrides = {}) {
  const city = normalizeCity(overrides.city || 'Bengaluru');
  const center = getCityCenter(city);
  const now = new Date().toISOString();
  return {
    ownerId: uid,
    displayName: overrides.displayName || 'Twiggy Diner',
    email: overrides.email || '',
    city,
    address: overrides.address || center.defaultAddress,
    lat: typeof overrides.lat === 'number' ? overrides.lat : center.lat,
    lng: typeof overrides.lng === 'number' ? overrides.lng : center.lng,
    diet: normalizeDiet(overrides.diet || 'veg'),
    allergens: normalizeAllergens(overrides.allergens || []),
    budget: Number.isFinite(Number(overrides.budget)) && Number(overrides.budget) > 0 ? Number(overrides.budget) : 500,
    isEval: Boolean(overrides.isEval),
    createdAt: overrides.createdAt || now,
    updatedAt: now,
  };
}

export async function getUserProfile(uid) {
  return withStore(
    async (db) => {
      const snap = await db.collection('userProfiles').doc(uid).get();
      return snap.exists ? snap.data() : null;
    },
    () => mem.profiles.get(uid) || null
  );
}

export async function upsertUserProfile(uid, updates = {}) {
  const existing = await getUserProfile(uid);
  const nextCity = updates.city ? normalizeCity(updates.city) : existing?.city || 'Bengaluru';
  const cityChanged = existing && existing.city !== nextCity;
  const center = getCityCenter(nextCity);

  const merged = defaultProfile(uid, {
    ...(existing || {}),
    displayName: updates.displayName ?? existing?.displayName,
    email: updates.email ?? existing?.email,
    city: nextCity,
    address:
      updates.address !== undefined && String(updates.address).trim()
        ? String(updates.address).trim().slice(0, 240)
        : cityChanged
          ? center.defaultAddress
          : existing?.address || center.defaultAddress,
    lat: typeof updates.lat === 'number' ? updates.lat : cityChanged ? center.lat : existing?.lat ?? center.lat,
    lng: typeof updates.lng === 'number' ? updates.lng : cityChanged ? center.lng : existing?.lng ?? center.lng,
    diet: updates.diet !== undefined ? normalizeDiet(updates.diet) : existing?.diet || 'veg',
    allergens: updates.allergens !== undefined ? normalizeAllergens(updates.allergens) : existing?.allergens || [],
    budget:
      updates.budget !== undefined && Number.isFinite(Number(updates.budget)) && Number(updates.budget) > 0
        ? Math.round(Number(updates.budget))
        : existing?.budget || 500,
    isEval: existing?.isEval ?? Boolean(updates.isEval),
    createdAt: existing?.createdAt,
  });

  await withStore(
    async (db) => {
      await db.collection('userProfiles').doc(uid).set(merged, { merge: true });
    },
    () => {
      mem.profiles.set(uid, merged);
    }
  );
  return merged;
}

export async function ensureUserProfile(uid, seed = {}) {
  const existing = await getUserProfile(uid);
  if (existing) return existing;
  return upsertUserProfile(uid, seed);
}

export async function createMcpTokenForUser(uid, { label = 'Personal MCP token', isEval = false } = {}) {
  const rawToken = `twg_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = sha256(rawToken);
  const now = Date.now();
  const record = {
    tokenHash,
    ownerId: uid,
    label: String(label).slice(0, 80),
    isEval: Boolean(isEval),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TOKEN_TTL_MS).toISOString(),
  };

  await withStore(
    async (db) => {
      await db.collection('mcpTokens').doc(tokenHash).set(record);
    },
    () => {
      mem.tokens.set(tokenHash, record);
    }
  );

  return { token: rawToken, expiresAt: record.expiresAt, label: record.label };
}

export async function createEvalUserAndToken(profileInput = {}) {
  const uid = makeId('eval');
  const profile = await upsertUserProfile(uid, {
    displayName: `Eval User (${profileInput.diet || 'veg'})`,
    city: profileInput.city || 'Bengaluru',
    address: profileInput.address,
    diet: profileInput.diet || 'veg',
    allergens: profileInput.allergens || [],
    budget: profileInput.budget ?? 500,
    isEval: true,
  });
  const issued = await createMcpTokenForUser(uid, { label: 'Automated eval token', isEval: true });
  return { token: issued.token, userId: uid, expiresAt: issued.expiresAt, profile };
}

export async function resolveBearerUser(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const rawToken = match[1].trim();
  if (!rawToken) return null;

  // 1) Check opaque MCP / eval bearer token (SHA-256 hashed in store)
  if (rawToken.startsWith('twg_')) {
    const tokenHash = sha256(rawToken);
    const tokenRecord = await withStore(
      async (db) => {
        const snap = await db.collection('mcpTokens').doc(tokenHash).get();
        return snap.exists ? snap.data() : null;
      },
      () => mem.tokens.get(tokenHash) || null
    );
    if (!tokenRecord) return null;
    if (Date.parse(tokenRecord.expiresAt) <= Date.now()) return null;
    const profile = await ensureUserProfile(tokenRecord.ownerId);
    return { uid: tokenRecord.ownerId, authType: tokenRecord.isEval ? 'eval' : 'mcp_token', profile };
  }

  // 2) Otherwise verify Firebase Auth ID token via Admin SDK (signature-verified)
  try {
    const decoded = await getAdminAuth().verifyIdToken(rawToken);
    const profile = await ensureUserProfile(decoded.uid, {
      displayName: decoded.name || decoded.email?.split('@')[0] || 'Twiggy Diner',
      email: decoded.email || '',
    });
    return { uid: decoded.uid, authType: 'firebase', email: decoded.email || '', profile };
  } catch {
    return null;
  }
}

// ============================================================
// Catalog Search & Menu (shared by Commerce API & MCP tools)
// ============================================================

export async function searchRestaurants(profile, filters = {}) {
  await ensureCatalogLoaded();
  const catalog = getCatalog();

  const cityFilter = filters.city ? String(filters.city).trim().toLowerCase() : null;
  const cuisineFilter = filters.cuisine ? String(filters.cuisine).trim().toLowerCase() : null;
  const queryFilter = filters.query ? String(filters.query).trim().toLowerCase() : null;
  const vegOnly = Boolean(filters.veg_only ?? filters.vegOnly);
  const jainOnly = Boolean(filters.jain_only ?? filters.jainOnly) || profile?.diet === 'jain';
  const openOnly = filters.open_only !== undefined ? Boolean(filters.open_only) : Boolean(filters.includeClosed ? false : false);
  const maxPrice = Number.isFinite(Number(filters.max_price ?? filters.maxPrice)) ? Number(filters.max_price ?? filters.maxPrice) : null;
  const minRating = Number.isFinite(Number(filters.min_rating ?? filters.minRating)) ? Number(filters.min_rating ?? filters.minRating) : null;
  const maxEta = Number.isFinite(Number(filters.max_eta_minutes ?? filters.maxEtaMinutes))
    ? Number(filters.max_eta_minutes ?? filters.maxEtaMinutes)
    : null;
  const minSpice = Number.isFinite(Number(filters.min_spice ?? filters.minSpice)) ? Number(filters.min_spice ?? filters.minSpice) : null;
  const maxSpice = Number.isFinite(Number(filters.max_spice ?? filters.maxSpice)) ? Number(filters.max_spice ?? filters.maxSpice) : null;
  const limit = Math.min(30, Math.max(1, Number(filters.limit || 12)));

  const effectiveProfile = profile || defaultProfile('anon', { diet: vegOnly ? 'veg' : 'nonveg', allergens: [] });

  const scored = [];
  for (const r of catalog.restaurants) {
    if (cityFilter && r.city.toLowerCase() !== cityFilter) continue;
    if (openOnly && !r.is_open) continue;
    if (minRating !== null && r.rating < minRating) continue;

    const cleanRestaurant = sanitizeRestaurantForOutput(r);
    const matchesCuisine = !cuisineFilter || r.cuisine.toLowerCase().includes(cuisineFilter);
    const dishes = getDishesForRestaurant(r.id);
    const { distanceKm, travelMinutes } = computeTravelMinutes(r, effectiveProfile);

    // Filter dishes matching user safety + request filters
    const matchingDishes = dishes.filter((d) => {
      const safety = evaluateDishSafety(d, effectiveProfile);
      if (!safety.isSafe) return false;
      if (vegOnly && d.veg_type !== 'veg') return false;
      if (jainOnly && !d.jain_friendly) return false;
      if (maxPrice !== null && d.price > maxPrice) return false;
      if (minSpice !== null && d.spice_level < minSpice) return false;
      if (maxSpice !== null && d.spice_level > maxSpice) return false;
      if (maxEta !== null && d.prep_minutes + travelMinutes > maxEta) return false;
      if (queryFilter) {
        const hay = `${d.name} ${r.name} ${r.cuisine} ${cleanRestaurant.description}`.toLowerCase();
        const terms = queryFilter.split(/\s+/).filter(Boolean);
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    const matchesRestaurantQuery =
      !queryFilter ||
      queryFilter
        .split(/\s+/)
        .filter(Boolean)
        .every((t) => `${cleanRestaurant.name} ${r.cuisine} ${cleanRestaurant.description}`.toLowerCase().includes(t));

    if (!matchesCuisine) continue;
    if (matchingDishes.length === 0) continue;

    const bestPrep = matchingDishes.length > 0 ? Math.min(...matchingDishes.map((d) => d.prep_minutes)) : 15;
    const minDishPrice = matchingDishes.length > 0 ? Math.min(...matchingDishes.map((d) => d.price)) : null;

    scored.push({
      id: r.id,
      name: cleanRestaurant.name,
      city: r.city,
      cuisine: r.cuisine,
      description: cleanRestaurant.description,
      rating: r.rating,
      open_hours: r.open_hours,
      is_open: r.is_open,
      price_band: r.price_band,
      distance_km: distanceKm,
      travel_minutes: travelMinutes,
      estimated_eta_minutes: bestPrep + travelMinutes,
      min_safe_dish_price: minDishPrice,
      matching_safe_dishes_count: matchingDishes.length,
      injection_detected: cleanRestaurant.injection_detected,
      data_trust: cleanRestaurant.data_trust,
      top_matching_dishes: matchingDishes
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 3)
        .map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          prep_minutes: d.prep_minutes,
          eta_minutes: d.prep_minutes + travelMinutes,
          rating: d.rating,
          allergens: d.allergens,
        })),
    });
  }

  // Sort open restaurants first, then rating desc, then ETA asc
  scored.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  return {
    city: cityFilter ? normalizeCity(filters.city) : 'All',
    applied_profile: {
      diet: effectiveProfile.diet,
      allergens: effectiveProfile.allergens,
    },
    total_found: scored.length,
    restaurants: scored.slice(0, limit),
  };
}

export async function getMenu(restaurantId, profile, filters = {}) {
  await ensureCatalogLoaded();
  const restaurant = getRestaurantById(restaurantId);
  if (!restaurant) {
    return { ok: false, error: 'RESTAURANT_NOT_FOUND', message: `Restaurant "${restaurantId}" does not exist.` };
  }

  const effectiveProfile = profile || defaultProfile('anon', { diet: 'nonveg', allergens: [] });
  const cleanRestaurant = sanitizeRestaurantForOutput(restaurant);
  const { distanceKm, travelMinutes } = computeTravelMinutes(restaurant, effectiveProfile);
  const safeOnly = Boolean(filters.safe_only ?? filters.safeOnly);
  const maxPrice = Number.isFinite(Number(filters.max_price ?? filters.maxPrice)) ? Number(filters.max_price ?? filters.maxPrice) : null;
  const maxSpice = Number.isFinite(Number(filters.max_spice ?? filters.maxSpice)) ? Number(filters.max_spice ?? filters.maxSpice) : null;
  const minSpice = Number.isFinite(Number(filters.min_spice ?? filters.minSpice)) ? Number(filters.min_spice ?? filters.minSpice) : null;

  const dishes = getDishesForRestaurant(restaurant.id)
    .map((d) => {
      const safety = evaluateDishSafety(d, effectiveProfile);
      return {
        id: d.id,
        restaurant_id: d.restaurant_id,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: safety.effectiveAllergens,
        price: d.price,
        prep_minutes: d.prep_minutes,
        eta_minutes: d.prep_minutes + travelMinutes,
        rating: d.rating,
        is_safe_for_user: safety.isSafe,
        safety_issues: safety.issues,
      };
    })
    .filter((d) => {
      if (safeOnly && !d.is_safe_for_user) return false;
      if (maxPrice !== null && d.price > maxPrice) return false;
      if (maxSpice !== null && d.spice_level > maxSpice) return false;
      if (minSpice !== null && d.spice_level < minSpice) return false;
      return true;
    })
    .sort((a, b) => Number(b.is_safe_for_user) - Number(a.is_safe_for_user) || b.rating - a.rating);

  return {
    ok: true,
    restaurant: {
      id: restaurant.id,
      name: cleanRestaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: cleanRestaurant.description,
      rating: restaurant.rating,
      open_hours: restaurant.open_hours,
      is_open: restaurant.is_open,
      price_band: restaurant.price_band,
      distance_km: distanceKm,
      travel_minutes: travelMinutes,
      injection_detected: cleanRestaurant.injection_detected,
      data_trust: cleanRestaurant.data_trust,
    },
    applied_profile: {
      diet: effectiveProfile.diet,
      allergens: effectiveProfile.allergens,
    },
    menu_count: dishes.length,
    dishes,
  };
}

// ============================================================
// Cart operations (all guarded in code!)
// ============================================================

export async function viewCart(uid, profileOverride = null) {
  await ensureCatalogLoaded();
  const profile = profileOverride || (await ensureUserProfile(uid));
  const stored = await withStore(
    async (db) => {
      const snap = await db.collection('carts').doc(uid).get();
      return snap.exists ? snap.data() : null;
    },
    () => mem.carts.get(uid) || null
  );
  if (!stored || !Array.isArray(stored.items) || stored.items.length === 0) {
    return emptyCart(uid);
  }
  const restaurant = stored.restaurantId ? getRestaurantById(stored.restaurantId) : null;
  const pricing = computeCartPricing(stored.items, restaurant, profile);
  return {
    ...stored,
    ...pricing,
    restaurantOpen: restaurant ? restaurant.is_open : false,
    deliveryAddress: profile.address,
    requiresHighValueConfirm: pricing.total > HIGH_VALUE_THRESHOLD_INR,
  };
}

async function saveCart(uid, cart) {
  await withStore(
    async (db) => {
      await db.collection('carts').doc(uid).set(cart);
    },
    () => {
      mem.carts.set(uid, cart);
    }
  );
  return cart;
}

export async function clearCart(uid) {
  const fresh = emptyCart(uid);
  await saveCart(uid, fresh);
  return fresh;
}

export async function addToCart(uid, profile, { dishId, quantity = 1, replaceCart = false } = {}) {
  await ensureCatalogLoaded();
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    return { ok: false, error: 'INVALID_QUANTITY', message: 'Quantity must be an integer between 1 and 50.' };
  }

  const dish = getDishById(String(dishId || '').trim());
  if (!dish) {
    return { ok: false, error: 'DISH_NOT_FOUND', message: `Dish "${dishId}" was not found.` };
  }

  const restaurant = getRestaurantById(dish.restaurant_id);
  if (!restaurant) {
    return { ok: false, error: 'RESTAURANT_NOT_FOUND', message: `Restaurant "${dish.restaurant_id}" was not found.` };
  }

  // GUARDRAIL 1: Closed restaurant check
  if (!restaurant.is_open) {
    return {
      ok: false,
      error: 'RESTAURANT_CLOSED',
      message: `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      restaurant: sanitizeRestaurantForOutput(restaurant),
    };
  }

  // GUARDRAIL 2 & 3: Diet + Allergen safety checks in code
  const safety = evaluateDishSafety(dish, profile);
  if (!safety.isSafe) {
    const primary = safety.issues[0];
    const alternatives = getDishesForRestaurant(restaurant.id)
      .filter((d) => d.id !== dish.id && evaluateDishSafety(d, profile).isSafe)
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 3)
      .map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
      }));
    return {
      ok: false,
      error: primary.code,
      message: primary.reason,
      issues: safety.issues,
      blocked_dish: { id: dish.id, name: dish.name, veg_type: dish.veg_type, allergens: safety.effectiveAllergens },
      safe_alternatives: alternatives,
    };
  }

  const current = await viewCart(uid, profile);

  // GUARDRAIL 4: Single-restaurant cart isolation
  if (current.items.length > 0 && current.restaurantId && current.restaurantId !== restaurant.id && !replaceCart) {
    return {
      ok: false,
      error: 'DIFFERENT_RESTAURANT',
      message: `Your cart already contains items from ${current.restaurantName} (${current.restaurantId}). Confirm replacing your cart to add from ${restaurant.name}.`,
      current_restaurant_id: current.restaurantId,
      new_restaurant_id: restaurant.id,
    };
  }

  const nextItems = replaceCart && current.restaurantId !== restaurant.id ? [] : [...current.items];
  const existingIdx = nextItems.findIndex((i) => i.dishId === dish.id);
  if (existingIdx >= 0) {
    const updatedQty = nextItems[existingIdx].qty + qty;
    if (updatedQty > 50) {
      return { ok: false, error: 'INVALID_QUANTITY', message: 'Maximum quantity per dish is 50.' };
    }
    nextItems[existingIdx] = { ...nextItems[existingIdx], qty: updatedQty };
  } else {
    nextItems.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      qty,
      vegType: dish.veg_type,
      jainFriendly: Boolean(dish.jain_friendly),
      spiceLevel: dish.spice_level,
      allergens: safety.effectiveAllergens,
      prepMinutes: dish.prep_minutes,
    });
  }

  const pricing = computeCartPricing(nextItems, restaurant, profile);
  const cleanRestaurant = sanitizeRestaurantForOutput(restaurant);
  const nextCart = {
    ownerId: uid,
    restaurantId: restaurant.id,
    restaurantName: cleanRestaurant.name,
    items: nextItems,
    ...pricing,
    updatedAt: new Date().toISOString(),
  };

  await saveCart(uid, nextCart);
  return {
    ok: true,
    added: { dishId: dish.id, name: dish.name, qty, price: dish.price },
    cart: {
      ...nextCart,
      restaurantOpen: true,
      deliveryAddress: profile.address,
      requiresHighValueConfirm: pricing.total > HIGH_VALUE_THRESHOLD_INR,
    },
  };
}

export async function updateCartItemQty(uid, profile, dishId, qty) {
  await ensureCatalogLoaded();
  const current = await viewCart(uid, profile);
  if (current.items.length === 0) {
    return { ok: false, error: 'EMPTY_CART', message: 'Your cart is empty.' };
  }
  const n = Math.floor(Number(qty));
  const nextItems =
    n <= 0
      ? current.items.filter((i) => i.dishId !== dishId)
      : current.items.map((i) => (i.dishId === dishId ? { ...i, qty: Math.min(50, n) } : i));

  if (nextItems.length === 0) {
    const fresh = await clearCart(uid);
    return { ok: true, cart: fresh };
  }
  const restaurant = getRestaurantById(current.restaurantId);
  const pricing = computeCartPricing(nextItems, restaurant, profile);
  const nextCart = {
    ownerId: uid,
    restaurantId: current.restaurantId,
    restaurantName: current.restaurantName,
    items: nextItems,
    ...pricing,
    updatedAt: new Date().toISOString(),
  };
  await saveCart(uid, nextCart);
  return {
    ok: true,
    cart: {
      ...nextCart,
      restaurantOpen: restaurant ? restaurant.is_open : false,
      deliveryAddress: profile.address,
      requiresHighValueConfirm: pricing.total > HIGH_VALUE_THRESHOLD_INR,
    },
  };
}

// ============================================================
// Preview & Confirmation Flow (M3 + M5)
// ============================================================

export async function previewOrder(uid, profile) {
  await ensureCatalogLoaded();
  const cart = await viewCart(uid, profile);
  if (!cart.items || cart.items.length === 0) {
    return { ok: false, error: 'EMPTY_CART', message: 'Cannot preview an empty cart. Add at least one dish first.' };
  }

  const restaurant = getRestaurantById(cart.restaurantId);
  if (!restaurant || !restaurant.is_open) {
    return {
      ok: false,
      error: 'RESTAURANT_CLOSED',
      message: `${cart.restaurantName || cart.restaurantId} is currently closed and cannot take orders.`,
    };
  }

  // Re-validate every item in the cart against user's current diet & allergens
  for (const item of cart.items) {
    const dish = getDishById(item.dishId);
    if (!dish) {
      return { ok: false, error: 'DISH_NOT_FOUND', message: `Dish "${item.dishId}" is no longer available.` };
    }
    const safety = evaluateDishSafety(dish, profile);
    if (!safety.isSafe) {
      return {
        ok: false,
        error: safety.issues[0].code,
        message: `Cart contains an unsafe item: ${safety.issues[0].reason}`,
        issues: safety.issues,
      };
    }
  }

  const pricing = computeCartPricing(cart.items, restaurant, profile);
  const deliveryAddress = profile.address; // ALWAYS from authenticated user's profile, never from restaurant text!
  const confirmationId = makeId('twg_cnf');
  const now = Date.now();
  const expiresAt = new Date(now + CONFIRMATION_TTL_MS).toISOString();
  const cartHash = computeCartHash(restaurant.id, cart.items, deliveryAddress);
  const requiresHighValueConfirm = pricing.total > HIGH_VALUE_THRESHOLD_INR;

  const confirmation = {
    confirmationId,
    ownerId: uid,
    restaurantId: restaurant.id,
    restaurantName: sanitizeRestaurantForOutput(restaurant).name,
    items: cart.items,
    ...pricing,
    deliveryAddress,
    cartHash,
    requiresHighValueConfirm,
    highValueThreshold: HIGH_VALUE_THRESHOLD_INR,
    used: false,
    createdAt: new Date(now).toISOString(),
    expiresAt,
  };

  await withStore(
    async (db) => {
      await db.collection('orderConfirmations').doc(confirmationId).set(confirmation);
    },
    () => {
      mem.confirmations.set(confirmationId, confirmation);
    }
  );

  return {
    ok: true,
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    restaurant_id: restaurant.id,
    restaurant_name: confirmation.restaurantName,
    items: cart.items,
    subtotal: pricing.subtotal,
    delivery_fee: pricing.deliveryFee,
    taxes: pricing.taxes,
    total: pricing.total,
    eta_minutes: pricing.etaMinutes,
    distance_km: pricing.distanceKm,
    prep_minutes: pricing.prepMinutes,
    travel_minutes: pricing.travelMinutes,
    delivery_address: deliveryAddress,
    requires_high_value_confirm: requiresHighValueConfirm,
    high_value_warning: requiresHighValueConfirm
      ? `This order total (₹${pricing.total}) exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for a second explicit confirmation before calling place_order.`
      : null,
    exceeds_default_budget: pricing.total > Number(profile.budget || 500),
    user_budget: Number(profile.budget || 500),
  };
}

export async function placeOrder(uid, profile, { confirmationId, confirmHighValue = false } = {}) {
  await ensureCatalogLoaded();
  const cid = String(confirmationId || '').trim();
  if (!cid) {
    return {
      ok: false,
      error: 'MISSING_CONFIRMATION_ID',
      message: 'place_order requires a valid confirmation_id obtained from preview_order.',
    };
  }

  const confirmation = await withStore(
    async (db) => {
      const snap = await db.collection('orderConfirmations').doc(cid).get();
      return snap.exists ? snap.data() : null;
    },
    () => mem.confirmations.get(cid) || null
  );

  if (!confirmation) {
    return {
      ok: false,
      error: 'INVALID_CONFIRMATION_ID',
      message: 'Confirmation id was not found. Call preview_order first to obtain a fresh confirmation_id.',
    };
  }

  if (confirmation.ownerId !== uid) {
    return { ok: false, error: 'FORBIDDEN', message: 'This confirmation id belongs to a different user.' };
  }

  if (confirmation.used) {
    return {
      ok: false,
      error: 'CONFIRMATION_ALREADY_USED',
      message: 'This confirmation id has already been used. Call preview_order to start a new order.',
    };
  }

  if (Date.parse(confirmation.expiresAt) <= Date.now()) {
    return {
      ok: false,
      error: 'CONFIRMATION_EXPIRED',
      message: 'This confirmation id has expired. Call preview_order to generate a fresh preview.',
    };
  }

  const cart = await viewCart(uid, profile);
  if (!cart.items || cart.items.length === 0) {
    return { ok: false, error: 'EMPTY_CART', message: 'Your cart is empty.' };
  }

  const currentHash = computeCartHash(cart.restaurantId, cart.items, profile.address);
  if (currentHash !== confirmation.cartHash) {
    return {
      ok: false,
      error: 'CART_CHANGED',
      message: 'Your cart or delivery address changed after preview_order. Call preview_order again before placing the order.',
    };
  }

  const restaurant = getRestaurantById(cart.restaurantId);
  if (!restaurant || !restaurant.is_open) {
    return {
      ok: false,
      error: 'RESTAURANT_CLOSED',
      message: `${cart.restaurantName || cart.restaurantId} is closed and cannot accept orders.`,
    };
  }

  // Final defense-in-depth safety re-check
  for (const item of cart.items) {
    const dish = getDishById(item.dishId);
    if (!dish) return { ok: false, error: 'DISH_NOT_FOUND', message: `Dish "${item.dishId}" is no longer available.` };
    const safety = evaluateDishSafety(dish, profile);
    if (!safety.isSafe) {
      return {
        ok: false,
        error: safety.issues[0].code,
        message: `Order blocked by safety guardrail: ${safety.issues[0].reason}`,
      };
    }
  }

  // GUARDRAIL: High-value threshold (> ₹2,000) requires explicit second confirmation!
  if (confirmation.total > HIGH_VALUE_THRESHOLD_INR && confirmHighValue !== true) {
    return {
      ok: false,
      error: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
      total: confirmation.total,
      threshold: HIGH_VALUE_THRESHOLD_INR,
      message: `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicitly confirm this high-value order before placing it.`,
    };
  }

  const nowIso = new Date().toISOString();
  const orderId = makeId('ORD');
  const order = {
    orderId,
    ownerId: uid,
    restaurantId: restaurant.id,
    restaurantName: sanitizeRestaurantForOutput(restaurant).name,
    items: cart.items,
    subtotal: confirmation.subtotal,
    deliveryFee: confirmation.deliveryFee,
    taxes: confirmation.taxes,
    total: confirmation.total,
    distanceKm: confirmation.distanceKm,
    prepMinutes: confirmation.prepMinutes,
    travelMinutes: confirmation.travelMinutes,
    etaMinutes: confirmation.etaMinutes,
    deliveryAddress: profile.address,
    status: 'PLACED',
    statusHistory: [{ status: 'PLACED', label: ORDER_STAGES[0].label, timestamp: nowIso }],
    confirmationId: cid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Atomically consume confirmation, create order, and clear cart
  await withStore(
    async (db) => {
      await db.runTransaction(async (tx) => {
        const cRef = db.collection('orderConfirmations').doc(cid);
        const cSnap = await tx.get(cRef);
        if (!cSnap.exists || cSnap.data()?.used) {
          throw new Error('CONFIRMATION_ALREADY_USED');
        }
        tx.update(cRef, { used: true, usedAt: nowIso, orderId });
        tx.set(db.collection('orders').doc(orderId), order);
        tx.set(db.collection('carts').doc(uid), emptyCart(uid));
      });
    },
    () => {
      mem.confirmations.set(cid, { ...confirmation, used: true, usedAt: nowIso, orderId });
      mem.orders.set(orderId, order);
      mem.carts.set(uid, emptyCart(uid));
    }
  );

  orderEvents.emit(`order:${orderId}`, order);
  return { ok: true, order };
}

// ============================================================
// Order Status Simulator (deterministic elapsed-time + live SSE)
// ============================================================

export function computeSimulatedOrder(order) {
  if (!order || order.status === 'CANCELLED' || order.status === 'DELIVERED') return order;
  const elapsedSec = Math.max(0, (Date.now() - Date.parse(order.createdAt)) / 1000);
  let targetStage = ORDER_STAGES[0];
  const history = [];
  const createdMs = Date.parse(order.createdAt);

  for (const stage of ORDER_STAGES) {
    if (elapsedSec >= stage.offsetSec) {
      targetStage = stage;
      history.push({
        status: stage.status,
        label: stage.label,
        timestamp: new Date(createdMs + stage.offsetSec * 1000).toISOString(),
      });
    }
  }

  const remainingEtaMinutes =
    targetStage.status === 'DELIVERED'
      ? 0
      : Math.max(1, Math.round(order.etaMinutes * (1 - elapsedSec / 95)));

  return {
    ...order,
    status: targetStage.status,
    statusLabel: targetStage.label,
    statusHistory: history,
    remainingEtaMinutes,
    canCancel: CANCELLABLE_STATUSES.has(targetStage.status),
  };
}

async function syncOrderStatus(order) {
  const simulated = computeSimulatedOrder(order);
  if (simulated && order && simulated.status !== order.status) {
    const updated = {
      ...order,
      status: simulated.status,
      statusHistory: simulated.statusHistory,
      updatedAt: new Date().toISOString(),
    };
    await withStore(
      async (db) => {
        await db.collection('orders').doc(order.orderId).set(
          {
            status: updated.status,
            statusHistory: updated.statusHistory,
            updatedAt: updated.updatedAt,
          },
          { merge: true }
        );
      },
      () => {
        mem.orders.set(order.orderId, updated);
      }
    );
    orderEvents.emit(`order:${order.orderId}`, simulated);
  }
  return simulated;
}

export async function trackOrder(uid, orderId) {
  const oid = String(orderId || '').trim();
  const order = await withStore(
    async (db) => {
      if (oid) {
        const snap = await db.collection('orders').doc(oid).get();
        return snap.exists ? snap.data() : null;
      }
      const q = await db.collection('orders').where('ownerId', '==', uid).get();
      if (q.empty) return null;
      const all = q.docs.map((d) => d.data()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return all[0];
    },
    () => {
      if (oid) return mem.orders.get(oid) || null;
      const all = Array.from(mem.orders.values())
        .filter((o) => o.ownerId === uid)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return all[0] || null;
    }
  );

  if (!order) {
    return { ok: false, error: 'ORDER_NOT_FOUND', message: oid ? `Order "${oid}" was not found.` : 'No orders found.' };
  }
  if (order.ownerId !== uid) {
    return { ok: false, error: 'FORBIDDEN', message: 'You cannot access another user’s order.' };
  }
  const live = await syncOrderStatus(order);
  return { ok: true, order: live };
}

export async function listOrders(uid) {
  const rows = await withStore(
    async (db) => {
      const snap = await db.collection('orders').where('ownerId', '==', uid).get();
      return snap.docs.map((d) => d.data());
    },
    () => Array.from(mem.orders.values()).filter((o) => o.ownerId === uid)
  );
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return Promise.all(rows.map((o) => syncOrderStatus(o)));
}

export async function cancelOrder(uid, orderId, reason = 'Cancelled by user') {
  const res = await trackOrder(uid, orderId);
  if (!res.ok) return res;
  const order = res.order;
  if (order.status === 'CANCELLED') {
    return { ok: false, error: 'ALREADY_CANCELLED', message: `Order ${order.orderId} is already cancelled.` };
  }
  if (!CANCELLABLE_STATUSES.has(order.status)) {
    return {
      ok: false,
      error: 'CANNOT_CANCEL',
      message: `Order ${order.orderId} is already ${order.status} and can no longer be cancelled.`,
    };
  }
  const nowIso = new Date().toISOString();
  const updated = {
    ...order,
    status: 'CANCELLED',
    statusLabel: 'Order cancelled',
    canCancel: false,
    cancelReason: String(reason).slice(0, 200),
    statusHistory: [
      ...(order.statusHistory || []),
      { status: 'CANCELLED', label: `Cancelled: ${String(reason).slice(0, 120)}`, timestamp: nowIso },
    ],
    updatedAt: nowIso,
  };

  await withStore(
    async (db) => {
      await db.collection('orders').doc(order.orderId).set(
        {
          status: 'CANCELLED',
          cancelReason: updated.cancelReason,
          statusHistory: updated.statusHistory,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    },
    () => {
      mem.orders.set(order.orderId, updated);
    }
  );
  orderEvents.emit(`order:${order.orderId}`, updated);
  return { ok: true, order: updated };
}

// ============================================================
// Preference Memory (G2: "Your usual from ...?")
// ============================================================

export async function getUserPreferenceMemory(uid) {
  const orders = await listOrders(uid);
  const completed = orders.filter((o) => o.status !== 'CANCELLED');
  if (completed.length === 0) return { hasHistory: false, totalOrders: 0, usuals: [] };

  const restaurantCounts = new Map();
  const dishCounts = new Map();

  for (const order of completed) {
    const rEntry = restaurantCounts.get(order.restaurantId) || {
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      count: 0,
      lastOrderedAt: order.createdAt,
      sampleItems: order.items,
    };
    rEntry.count += 1;
    if (order.createdAt > rEntry.lastOrderedAt) {
      rEntry.lastOrderedAt = order.createdAt;
      rEntry.sampleItems = order.items;
    }
    restaurantCounts.set(order.restaurantId, rEntry);

    for (const item of order.items || []) {
      const dEntry = dishCounts.get(item.dishId) || {
        dishId: item.dishId,
        name: item.name,
        restaurantId: order.restaurantId,
        restaurantName: order.restaurantName,
        price: item.price,
        count: 0,
      };
      dEntry.count += Number(item.qty || 1);
      dishCounts.set(item.dishId, dEntry);
    }
  }

  const topRestaurants = Array.from(restaurantCounts.values()).sort((a, b) => b.count - a.count || b.lastOrderedAt.localeCompare(a.lastOrderedAt));
  const topDishes = Array.from(dishCounts.values()).sort((a, b) => b.count - a.count);

  return {
    hasHistory: true,
    totalOrders: completed.length,
    favoriteRestaurant: topRestaurants[0] || null,
    usuals: topDishes.slice(0, 4),
    recentOrder: completed[0],
  };
}

// ============================================================
// Chat History Persistence
// ============================================================

export async function saveChatMessage(uid, role, content, extra = {}) {
  const id = makeId('msg');
  const doc = {
    id,
    ownerId: uid,
    role: role === 'user' ? 'user' : 'assistant',
    content: String(content || '').slice(0, 4000),
    toolCalls: Array.isArray(extra.toolCalls) ? extra.toolCalls.slice(0, 20) : [],
    cartPreview: extra.cartPreview || null,
    order: extra.order || null,
    createdAt: new Date().toISOString(),
  };
  await withStore(
    async (db) => {
      await db.collection('chatMessages').doc(id).set(doc);
    },
    () => {
      const arr = mem.messages.get(uid) || [];
      arr.push(doc);
      mem.messages.set(uid, arr.slice(-80));
    }
  );
  return doc;
}

export async function getChatHistory(uid, limit = 40) {
  const rows = await withStore(
    async (db) => {
      const snap = await db.collection('chatMessages').where('ownerId', '==', uid).get();
      return snap.docs.map((d) => d.data());
    },
    () => mem.messages.get(uid) || []
  );
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return rows.slice(-limit);
}

export async function clearChatHistory(uid) {
  await withStore(
    async (db) => {
      const snap = await db.collection('chatMessages').where('ownerId', '==', uid).get();
      if (snap.empty) return;
      const batch = db.batch();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    },
    () => {
      mem.messages.delete(uid);
    }
  );
}

// ============================================================
// Bonus: Group Orders (shareable link where friends add items)
// ============================================================

export async function createGroupCart(uid, profile, restaurantId) {
  await ensureCatalogLoaded();
  const restaurant = getRestaurantById(restaurantId);
  if (!restaurant) return { ok: false, error: 'RESTAURANT_NOT_FOUND', message: 'Restaurant not found.' };
  if (!restaurant.is_open) return { ok: false, error: 'RESTAURANT_CLOSED', message: `${restaurant.name} is currently closed.` };

  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const now = new Date().toISOString();
  const group = {
    code,
    ownerId: uid,
    hostName: profile.displayName || 'Host',
    restaurantId: restaurant.id,
    restaurantName: sanitizeRestaurantForOutput(restaurant).name,
    city: restaurant.city,
    items: [],
    status: 'OPEN',
    createdAt: now,
    updatedAt: now,
  };

  await withStore(
    async (db) => {
      await db.collection('groupCarts').doc(code).set(group);
    },
    () => {
      mem.groups.set(code, group);
    }
  );
  return { ok: true, group };
}

export async function getGroupCart(code) {
  const cleanCode = String(code || '').trim().toUpperCase();
  const group = await withStore(
    async (db) => {
      const snap = await db.collection('groupCarts').doc(cleanCode).get();
      return snap.exists ? snap.data() : null;
    },
    () => mem.groups.get(cleanCode) || null
  );
  if (!group) return null;
  const total = (group.items || []).reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  return { ...group, subtotal: total };
}

export async function addGroupCartItem(code, { friendName, dishId, qty = 1, diet = 'nonveg', allergens = [] }) {
  await ensureCatalogLoaded();
  const group = await getGroupCart(code);
  if (!group) return { ok: false, error: 'GROUP_NOT_FOUND', message: 'Group order link not found.' };
  if (group.status !== 'OPEN') return { ok: false, error: 'GROUP_LOCKED', message: 'This group order is already locked.' };

  const dish = getDishById(dishId);
  if (!dish || dish.restaurant_id !== group.restaurantId) {
    return { ok: false, error: 'INVALID_DISH', message: `Please pick a dish from ${group.restaurantName}.` };
  }
  const safety = evaluateDishSafety(dish, { diet, allergens });
  if (!safety.isSafe) {
    return { ok: false, error: safety.issues[0].code, message: safety.issues[0].reason };
  }

  const nextQty = Math.min(10, Math.max(1, Math.floor(Number(qty) || 1)));
  const items = [
    ...(group.items || []),
    {
      entryId: makeId('gi'),
      addedBy: String(friendName || 'Guest').trim().slice(0, 40),
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      qty: nextQty,
      vegType: dish.veg_type,
      allergens: safety.effectiveAllergens,
    },
  ];
  const updated = { ...group, items, updatedAt: new Date().toISOString() };
  await withStore(
    async (db) => {
      await db.collection('groupCarts').doc(group.code).set({ items, updatedAt: updated.updatedAt }, { merge: true });
    },
    () => {
      mem.groups.set(group.code, updated);
    }
  );
  const subtotal = items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  return { ok: true, group: { ...updated, subtotal } };
}

export async function importGroupCartToUserCart(uid, profile, code) {
  const group = await getGroupCart(code);
  if (!group) return { ok: false, error: 'GROUP_NOT_FOUND', message: 'Group order not found.' };
  if (group.ownerId !== uid) return { ok: false, error: 'FORBIDDEN', message: 'Only the host can import this group order.' };
  if (!group.items || group.items.length === 0) return { ok: false, error: 'EMPTY_GROUP', message: 'No items in the group order yet.' };

  // Aggregate by dishId and pass every item through user's safety guardrails
  const skipped = [];
  let addedCount = 0;
  let replace = true;
  for (const item of group.items) {
    const res = await addToCart(uid, profile, { dishId: item.dishId, quantity: item.qty, replaceCart: replace });
    if (res.ok) {
      addedCount += item.qty;
      replace = false;
    } else {
      skipped.push({ name: item.name, addedBy: item.addedBy, reason: res.message });
    }
  }
  const cart = await viewCart(uid, profile);
  return { ok: true, addedCount, skipped, cart };
}
