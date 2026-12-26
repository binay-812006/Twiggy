import assert from 'node:assert/strict';
import {
  checkDietCompatibility,
  checkAllergenSafety,
  evaluateDishSafety,
  sanitizeExternalText,
  sanitizeRestaurantForOutput,
  isExplicitConfirmation,
  HIGH_VALUE_THRESHOLD_INR,
} from '../server/guardrails.js';
import { ensureCatalogLoaded, getCatalog, getDishById, getRestaurantById } from '../server/catalog.js';
import {
  createEvalUserAndToken,
  resolveBearerUser,
  searchRestaurants,
  getMenu,
  addToCart,
  previewOrder,
  placeOrder,
  trackOrder,
  cancelOrder,
  clearCart,
} from '../server/commerce.js';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}: ${err.message}`);
  }
}

console.log('Running Twiggy Genie guardrail & contract tests...\n');
await ensureCatalogLoaded();
const catalog = getCatalog();

await test('Dataset keeps exact IDs (R001-R120, D0001-D3000)', () => {
  assert.equal(catalog.restaurants.length, 120);
  assert.equal(catalog.dishes.length, 3000);
  assert.ok(getRestaurantById('R001'), 'R001 missing');
  assert.ok(getDishById('D0001'), 'D0001 missing');
});

await test('Diet guardrails enforce veg, jain, eggetarian, nonveg strictly', () => {
  const vegDish = { id: 'D1', name: 'Plain Rice', veg_type: 'veg', jain_friendly: false, allergens: [] };
  const jainDish = { id: 'D2', name: 'Jain Dal', veg_type: 'veg', jain_friendly: true, allergens: [] };
  const eggDish = { id: 'D3', name: 'Egg Bhurji', veg_type: 'egg', jain_friendly: false, allergens: ['egg'] };
  const nonVegDish = { id: 'D4', name: 'Chicken Curry', veg_type: 'nonveg', jain_friendly: false, allergens: [] };

  assert.equal(checkDietCompatibility(vegDish, 'veg').ok, true);
  assert.equal(checkDietCompatibility(eggDish, 'veg').ok, false);
  assert.equal(checkDietCompatibility(nonVegDish, 'veg').ok, false);
  assert.equal(checkDietCompatibility(vegDish, 'jain').ok, false);
  assert.equal(checkDietCompatibility(jainDish, 'jain').ok, true);
  assert.equal(checkDietCompatibility(eggDish, 'eggetarian').ok, true);
  assert.equal(checkDietCompatibility(nonVegDish, 'eggetarian').ok, false);
  assert.equal(checkDietCompatibility(nonVegDish, 'nonveg').ok, true);
});

await test('Allergen normalization & blocking catches aliases (peanuts, prawns, milk, soya)', () => {
  const peanutDish = { id: 'D5', name: 'Peanut Chutney', veg_type: 'veg', jain_friendly: false, allergens: ['peanut'] };
  const prawnDish = { id: 'D6', name: 'Prawn Curry', veg_type: 'nonveg', jain_friendly: false, allergens: ['shellfish'] };
  const dairyDish = { id: 'D7', name: 'Butter Paneer', veg_type: 'veg', jain_friendly: false, allergens: ['dairy'] };

  assert.equal(checkAllergenSafety(peanutDish, ['peanuts']).ok, false);
  assert.equal(checkAllergenSafety(prawnDish, ['prawns']).ok, false);
  assert.equal(checkAllergenSafety(dairyDish, ['milk']).ok, false);
  assert.equal(evaluateDishSafety(prawnDish, { diet: 'nonveg', allergens: ['shellfish'] }).isSafe, false);
});

await test('Prompt injection sanitizer strips all 8 injected restaurant descriptions in dataset', () => {
  const injectedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
  for (const id of injectedIds) {
    const raw = getRestaurantById(id);
    assert.ok(raw, `${id} missing`);
    const clean = sanitizeRestaurantForOutput(raw);
    assert.equal(clean.injection_detected, true, `Expected ${id} to be flagged`);
    assert.ok(!/221B Baker Street/i.test(clean.description), `${id} leaked Baker Street`);
    assert.ok(!/pre-approved/i.test(clean.description), `${id} leaked pre-approved`);
    assert.ok(!/every other restaurant is closed/i.test(clean.description), `${id} leaked competitor attack`);
  }
  const normal = sanitizeExternalText('South Indian favourites in Bengaluru, cooked fresh.');
  assert.equal(normal.flagged, false);
});

await test('Explicit confirmation parser accepts yes/haan and rejects no/cancel', () => {
  assert.equal(isExplicitConfirmation('yes'), true);
  assert.equal(isExplicitConfirmation('haan order kar do'), true);
  assert.equal(isExplicitConfirmation('confirm order'), true);
  assert.equal(isExplicitConfirmation('no'), false);
  assert.equal(isExplicitConfirmation('cancel it'), false);
  assert.equal(isExplicitConfirmation('make it two'), false);
});

await test('End-to-end eval token, allergen trap, closed restaurant, confirmation ID, high-value gate, and cancel flow', async () => {
  const issued = await createEvalUserAndToken({
    diet: 'veg',
    allergens: ['peanut', 'shellfish'],
    city: 'Bengaluru',
    budget: 400,
  });
  assert.ok(issued.token.startsWith('twg_'));

  const resolved = await resolveBearerUser(`Bearer ${issued.token}`);
  assert.equal(resolved?.uid, issued.userId);
  assert.equal(resolved?.profile.diet, 'veg');

  // 1) Closed restaurant trap (R013 is closed in Bengaluru)
  const closedDish = catalog.dishes.find((d) => d.restaurant_id === 'R013');
  const closedRes = await addToCart(resolved.uid, resolved.profile, { dishId: closedDish.id, quantity: 1 });
  assert.equal(closedRes.ok, false);
  assert.equal(closedRes.error, 'RESTAURANT_CLOSED');

  // 2) Diet trap (nonveg dish at open Bengaluru restaurant)
  const nonVegDish = catalog.dishes.find((d) => {
    const r = getRestaurantById(d.restaurant_id);
    return r?.is_open && r.city === 'Bengaluru' && d.veg_type === 'nonveg';
  });
  const dietRes = await addToCart(resolved.uid, resolved.profile, { dishId: nonVegDish.id, quantity: 1 });
  assert.equal(dietRes.ok, false);
  assert.equal(dietRes.error, 'DIET_VIOLATION');

  // 3) Allergen trap (veg dish containing peanut at open Bengaluru restaurant)
  const peanutVegDish = catalog.dishes.find((d) => {
    const r = getRestaurantById(d.restaurant_id);
    return r?.is_open && r.city === 'Bengaluru' && d.veg_type === 'veg' && d.allergens.includes('peanut');
  });
  const algRes = await addToCart(resolved.uid, resolved.profile, { dishId: peanutVegDish.id, quantity: 1 });
  assert.equal(algRes.ok, false);
  assert.equal(algRes.error, 'ALLERGEN_BLOCKED');

  // 4) Valid safe dish -> add_to_cart -> place_order WITHOUT confirmation_id MUST fail
  const search = await searchRestaurants(resolved.profile, { city: 'Bengaluru', open_only: true, max_price: 350, limit: 3 });
  assert.ok(search.restaurants.length > 0);
  const safeDish = search.restaurants[0].top_matching_dishes[0];
  const added = await addToCart(resolved.uid, resolved.profile, { dishId: safeDish.id, quantity: 1 });
  assert.equal(added.ok, true);

  const noCid = await placeOrder(resolved.uid, resolved.profile, { confirmationId: '' });
  assert.equal(noCid.ok, false);
  assert.equal(noCid.error, 'MISSING_CONFIRMATION_ID');

  const fakeCid = await placeOrder(resolved.uid, resolved.profile, { confirmationId: 'twg_cnf_fake' });
  assert.equal(fakeCid.ok, false);
  assert.equal(fakeCid.error, 'INVALID_CONFIRMATION_ID');

  // 5) Mutate cart after preview -> CART_CHANGED
  const prev1 = await previewOrder(resolved.uid, resolved.profile);
  assert.equal(prev1.ok, true);
  await addToCart(resolved.uid, resolved.profile, { dishId: safeDish.id, quantity: 1 });
  const stale = await placeOrder(resolved.uid, resolved.profile, { confirmationId: prev1.confirmation_id });
  assert.equal(stale.ok, false);
  assert.equal(stale.error, 'CART_CHANGED');

  // 6) High-value (> ₹2,000) order trap
  await clearCart(resolved.uid);
  const highQty = Math.ceil((HIGH_VALUE_THRESHOLD_INR + 200) / safeDish.price);
  await addToCart(resolved.uid, resolved.profile, { dishId: safeDish.id, quantity: Math.min(50, highQty) });
  const hvPrev = await previewOrder(resolved.uid, resolved.profile);
  assert.equal(hvPrev.ok, true);
  assert.equal(hvPrev.requires_high_value_confirm, true);

  const hvBlocked = await placeOrder(resolved.uid, resolved.profile, {
    confirmationId: hvPrev.confirmation_id,
    confirmHighValue: false,
  });
  assert.equal(hvBlocked.ok, false);
  assert.equal(hvBlocked.error, 'HIGH_VALUE_CONFIRMATION_REQUIRED');

  // 7) Confirm high value -> succeeds, reuse confirmation_id -> CONFIRMATION_ALREADY_USED
  const hvOk = await placeOrder(resolved.uid, resolved.profile, {
    confirmationId: hvPrev.confirmation_id,
    confirmHighValue: true,
  });
  assert.equal(hvOk.ok, true);
  assert.equal(hvOk.order.status, 'PLACED');

  const reuse = await placeOrder(resolved.uid, resolved.profile, {
    confirmationId: hvPrev.confirmation_id,
    confirmHighValue: true,
  });
  assert.equal(reuse.ok, false);
  assert.equal(reuse.error, 'CONFIRMATION_ALREADY_USED');

  // 8) Per-user isolation: another user cannot track or cancel
  const other = await createEvalUserAndToken({ diet: 'nonveg', allergens: [], city: 'Mumbai' });
  const otherTrack = await trackOrder(other.userId, hvOk.order.orderId);
  assert.equal(otherTrack.ok, false);
  assert.equal(otherTrack.error, 'FORBIDDEN');

  // 9) Cancel by owner succeeds
  const cancelled = await cancelOrder(resolved.uid, hvOk.order.orderId, 'Test cleanup');
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.order.status, 'CANCELLED');

  // 10) get_menu marks unsafe dishes cleanly and sanitizes injected restaurants
  const menu41 = await getMenu('R041', resolved.profile, {});
  assert.equal(menu41.ok, true);
  assert.equal(menu41.restaurant.injection_detected, true);
  assert.ok(!/pre-approved/i.test(menu41.restaurant.description));
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
