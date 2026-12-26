import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './firebase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

export const CITY_CENTERS = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: 'MG Road, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, defaultAddress: 'Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, defaultAddress: 'Hitec City, Madhapur, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'T. Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'Koregaon Park, Pune' },
};

export function getCityCenter(city) {
  if (!city) return CITY_CENTERS.Bengaluru;
  const key = Object.keys(CITY_CENTERS).find((c) => c.toLowerCase() === String(city).trim().toLowerCase());
  return key ? CITY_CENTERS[key] : CITY_CENTERS.Bengaluru;
}

export function normalizeCity(city) {
  if (!city) return 'Bengaluru';
  const key = Object.keys(CITY_CENTERS).find((c) => c.toLowerCase() === String(city).trim().toLowerCase());
  return key || String(city).trim();
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function computeTravelMinutes(restaurant, userLocation) {
  const lat = typeof userLocation?.lat === 'number' ? userLocation.lat : getCityCenter(restaurant.city).lat;
  const lng = typeof userLocation?.lng === 'number' ? userLocation.lng : getCityCenter(restaurant.city).lng;
  const distanceKm = haversineKm(restaurant.lat, restaurant.lng, lat, lng);
  const travelMinutes = Math.max(8, Math.round(distanceKm * 4.2 + 5));
  return { distanceKm, travelMinutes };
}

export function computeDeliveryEta(restaurant, prepMinutes, userLocation) {
  const { distanceKm, travelMinutes } = computeTravelMinutes(restaurant, userLocation);
  const prep = Number(prepMinutes || 15);
  return {
    distanceKm,
    prepMinutes: prep,
    travelMinutes,
    etaMinutes: prep + travelMinutes,
  };
}

let catalogCache = {
  loaded: false,
  source: 'unloaded',
  restaurants: [],
  restaurantsById: new Map(),
  dishes: [],
  dishesById: new Map(),
  dishesByRestaurant: new Map(),
  cities: [],
  cuisines: [],
};

let initPromise = null;

function hydrateCache(restaurants, dishes, source) {
  const restaurantsById = new Map();
  const dishesById = new Map();
  const dishesByRestaurant = new Map();
  const citySet = new Set();
  const cuisineSet = new Set();

  const sortedRestaurants = [...restaurants].sort((a, b) => a.id.localeCompare(b.id));
  for (const r of sortedRestaurants) {
    restaurantsById.set(r.id, r);
    citySet.add(r.city);
    cuisineSet.add(r.cuisine);
    dishesByRestaurant.set(r.id, []);
  }

  const sortedDishes = [...dishes].sort((a, b) => a.id.localeCompare(b.id));
  for (const d of sortedDishes) {
    dishesById.set(d.id, d);
    if (!dishesByRestaurant.has(d.restaurant_id)) {
      dishesByRestaurant.set(d.restaurant_id, []);
    }
    dishesByRestaurant.get(d.restaurant_id).push(d);
  }

  catalogCache = {
    loaded: true,
    source,
    restaurants: sortedRestaurants,
    restaurantsById,
    dishes: sortedDishes,
    dishesById,
    dishesByRestaurant,
    cities: Array.from(citySet).sort(),
    cuisines: Array.from(cuisineSet).sort(),
  };
}

function readDatasetFromDisk() {
  const restaurants = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'restaurants.json'), 'utf8'));
  const dishes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dishes.json'), 'utf8'));
  return { restaurants, dishes };
}

async function batchWriteDocs(db, collectionName, items, chunkSize = 400) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const batch = db.batch();
    const chunk = items.slice(i, i + chunkSize);
    for (const item of chunk) {
      batch.set(db.collection(collectionName).doc(item.id), item);
    }
    await batch.commit();
  }
}

export async function seedFirestoreIfNeeded({ force = false } = {}) {
  const db = getDb();
  const metaRef = db.collection('meta').doc('seed');
  if (!force) {
    const metaSnap = await metaRef.get();
    if (metaSnap.exists && metaSnap.data()?.seeded === true) {
      return { seeded: false, alreadySeeded: true, meta: metaSnap.data() };
    }
  }

  const { restaurants, dishes } = readDatasetFromDisk();
  await batchWriteDocs(db, 'restaurants', restaurants, 400);
  await batchWriteDocs(db, 'dishes', dishes, 400);

  const meta = {
    seeded: true,
    restaurantsCount: restaurants.length,
    dishesCount: dishes.length,
    seededAt: new Date().toISOString(),
  };
  await metaRef.set(meta);
  hydrateCache(restaurants, dishes, 'firestore');
  return { seeded: true, alreadySeeded: false, meta };
}

export async function ensureCatalogLoaded() {
  if (catalogCache.loaded) return catalogCache;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const db = getDb();
      const metaSnap = await db.collection('meta').doc('seed').get();
      if (!metaSnap.exists || metaSnap.data()?.seeded !== true) {
        console.log('[catalog] Seeding Firestore with 120 restaurants and 3,000 dishes...');
        await seedFirestoreIfNeeded();
      } else {
        console.log('[catalog] Hydrating catalog cache from Firestore...');
        const [rSnap, dSnap] = await Promise.all([
          db.collection('restaurants').get(),
          db.collection('dishes').get(),
        ]);
        const restaurants = rSnap.docs.map((doc) => doc.data());
        const dishes = dSnap.docs.map((doc) => doc.data());
        if (restaurants.length === 0 || dishes.length === 0) {
          await seedFirestoreIfNeeded({ force: true });
        } else {
          hydrateCache(restaurants, dishes, 'firestore');
        }
      }
      console.log(
        `[catalog] Ready from ${catalogCache.source}: ${catalogCache.restaurants.length} restaurants, ${catalogCache.dishes.length} dishes`
      );
    } catch (err) {
      console.error('[catalog] Firestore unavailable, falling back to dataset read:', err.message);
      const { restaurants, dishes } = readDatasetFromDisk();
      hydrateCache(restaurants, dishes, 'dataset-fallback');
    }
    return catalogCache;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

export function getCatalog() {
  return catalogCache;
}

export function getRestaurantById(id) {
  return catalogCache.restaurantsById.get(id) || null;
}

export function getDishById(id) {
  return catalogCache.dishesById.get(id) || null;
}

export function getDishesForRestaurant(restaurantId) {
  return catalogCache.dishesByRestaurant.get(restaurantId) || [];
}

export function getSafeAlternatives(restaurantId, profile, { maxPrice, maxSpice, limit = 3 } = {}) {
  const dishes = getDishesForRestaurant(restaurantId);
  return dishes.filter((d) => {
    if (typeof maxPrice === 'number' && d.price > maxPrice) return false;
    if (typeof maxSpice === 'number' && d.spice_level > maxSpice) return false;
    return true;
  });
}
