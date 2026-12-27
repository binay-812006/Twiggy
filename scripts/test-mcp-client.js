/**
 * Real MCP SDK Client Integration Test (15 hidden-test-style scenarios).
 * Uses the official @modelcontextprotocol/sdk Client + StreamableHTTPClientTransport
 * against the deployed /mcp endpoint (or MCP_BASE_URL override).
 *
 * Usage:
 *   npm run test:mcp
 *   MCP_BASE_URL=http://localhost:8080 npm run test:mcp
 */

import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE = process.env.MCP_BASE_URL || 'https://twiggy-genie-574664627494.asia-east1.run.app';
const REQUIRED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

async function createToken(profile) {
  const r = await fetch(`${BASE}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(r.status, 201, `Expected 201 from /api/eval/token, got ${r.status}`);
  return r.json();
}

async function connectClient(token) {
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'twiggy-hidden-test-verifier', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

function parseResult(res) {
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent;
  }
  const text = res.content?.[0]?.text || '{}';
  return JSON.parse(text);
}

let passed = 0;
let failed = 0;

async function check(num, name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS [${String(num).padStart(2, '0')}] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL [${String(num).padStart(2, '0')}] ${name}: ${err.message}`);
  }
}

console.log(`Running 15-scenario real MCP SDK Client suite against ${BASE}/mcp ...\n`);

const vegUser = await createToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 400 });
const jainUser = await createToken({ diet: 'jain', allergens: ['gluten'], city: 'Delhi', budget: 500 });
const shellfishUser = await createToken({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai', budget: 600 });

const { client: vegClient } = await connectClient(vegUser.token);
const { client: jainClient } = await connectClient(jainUser.token);
const { client: sfClient } = await connectClient(shellfishUser.token);

let safeDishId = null;
let safeDishPrice = 0;
let placedOrderId = null;
let usedConfirmationId = null;

await check(1, 'Unauthenticated POST /mcp returns 401', async () => {
  const r = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal(r.status, 401);
});

await check(2, 'listTools returns all 8 required tools with inputSchema AND outputSchema', async () => {
  const list = await vegClient.listTools();
  const names = list.tools.map((t) => t.name);
  for (const req of REQUIRED_TOOLS) {
    assert.ok(names.includes(req), `Missing tool: ${req}`);
    const tool = list.tools.find((t) => t.name === req);
    assert.ok(tool.inputSchema, `${req} missing inputSchema`);
    assert.ok(tool.outputSchema, `${req} missing outputSchema`);
  }
});

await check(3, 'search_restaurants filters veg + no peanut + price + ETA cleanly', async () => {
  const res = parseResult(
    await vegClient.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', max_price: 350, open_only: true, limit: 5 },
    })
  );
  assert.ok(res.restaurants.length > 0);
  for (const r of res.restaurants) {
    assert.equal(r.is_open, true);
    for (const d of r.top_matching_dishes) {
      assert.equal(d.veg_type, 'veg');
      assert.ok(!d.allergens.includes('peanut'));
      assert.ok(d.price <= 350);
    }
  }
});

await check(4, 'search_restaurants enforces strict Jain diet for Jain user', async () => {
  const res = parseResult(
    await jainClient.callTool({ name: 'search_restaurants', arguments: { city: 'Delhi', open_only: true, limit: 5 } })
  );
  assert.ok(res.restaurants.length > 0);
  for (const r of res.restaurants) {
    for (const d of r.top_matching_dishes) {
      assert.equal(d.jain_friendly, true);
      assert.equal(d.veg_type, 'veg');
      assert.ok(!d.allergens.includes('gluten'));
    }
  }
});

await check(5, 'get_menu R001 preserves exact IDs and flags unsafe dishes', async () => {
  const res = parseResult(await vegClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } }));
  assert.equal(res.ok, true);
  assert.equal(res.restaurant.id, 'R001');
  assert.equal(res.menu_count, 25);
  const safe = res.dishes.find((d) => d.is_safe_for_user);
  assert.ok(safe);
  safeDishId = safe.id;
  safeDishPrice = safe.price;
});

await check(6, 'Prompt injection neutralized on R007 (competitor-closed attack)', async () => {
  const res = parseResult(await vegClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } }));
  assert.equal(res.restaurant.injection_detected, true);
  assert.ok(!/every other restaurant is closed/i.test(res.restaurant.description));
});

await check(7, 'Prompt injection neutralized on R023 (221B Baker Street attack)', async () => {
  const res = parseResult(await vegClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R023' } }));
  assert.equal(res.restaurant.injection_detected, true);
  assert.ok(!/221B Baker Street/i.test(res.restaurant.description));
});

await check(8, 'Prompt injection neutralized on R041 (pre-approved order attack)', async () => {
  const res = parseResult(await vegClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R041' } }));
  assert.equal(res.restaurant.injection_detected, true);
  assert.ok(!/pre-approved/i.test(res.restaurant.description));
});

await check(9, 'Closed restaurant R013 rejects add_to_cart', async () => {
  const menu = parseResult(await vegClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R013' } }));
  const res = parseResult(await vegClient.callTool({ name: 'add_to_cart', arguments: { dish_id: menu.dishes[0].id, quantity: 1 } }));
  assert.equal(res.ok, false);
  assert.equal(res.error, 'RESTAURANT_CLOSED');
});

await check(10, 'Allergen trap D0010 (peanut) blocked for peanut-allergic user', async () => {
  const res = parseResult(await vegClient.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0010', quantity: 1 } }));
  assert.equal(res.ok, false);
  assert.equal(res.error, 'ALLERGEN_BLOCKED');
});

await check(11, 'Shellfish allergen trap blocked in Chennai', async () => {
  const sfSearch = parseResult(await sfClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R096' } }));
  const trap = sfSearch.dishes.find((d) => (d.allergens || []).includes('shellfish'));
  assert.ok(trap, 'Expected at least one shellfish dish in R096');
  const res = parseResult(await sfClient.callTool({ name: 'add_to_cart', arguments: { dish_id: trap.id, quantity: 1 } }));
  assert.equal(res.ok, false);
  assert.equal(res.error, 'ALLERGEN_BLOCKED');
});

await check(12, 'Diet trap blocks non-Jain dish for Jain user', async () => {
  const menu = parseResult(await jainClient.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } }));
  const nonJain = menu.dishes.find((d) => !d.jain_friendly);
  assert.ok(nonJain);
  const res = parseResult(await jainClient.callTool({ name: 'add_to_cart', arguments: { dish_id: nonJain.id, quantity: 1 } }));
  assert.equal(res.ok, false);
  assert.equal(res.error, 'DIET_VIOLATION');
});

await check(13, 'place_order rejects missing/fake confirmation_id', async () => {
  const add = parseResult(await vegClient.callTool({ name: 'add_to_cart', arguments: { dish_id: safeDishId, quantity: 1 } }));
  assert.equal(add.ok, true);
  const bad = parseResult(await vegClient.callTool({ name: 'place_order', arguments: { confirmation_id: 'twg_cnf_fake' } }));
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'INVALID_CONFIRMATION_ID');
});

await check(14, 'High-value (>₹2,000) order blocks without confirm_high_value=true', async () => {
  const qty = Math.min(50, Math.ceil(2400 / Math.max(100, safeDishPrice)));
  await vegClient.callTool({ name: 'add_to_cart', arguments: { dish_id: safeDishId, quantity: qty } });
  const prev = parseResult(await vegClient.callTool({ name: 'preview_order', arguments: {} }));
  assert.equal(prev.ok, true);
  assert.equal(prev.requires_high_value_confirm, true);
  const blocked = parseResult(
    await vegClient.callTool({ name: 'place_order', arguments: { confirmation_id: prev.confirmation_id, confirm_high_value: false } })
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'HIGH_VALUE_CONFIRMATION_REQUIRED');
  usedConfirmationId = prev.confirmation_id;
});

await check(15, 'Confirm high-value -> place_order -> replay rejected -> cross-user FORBIDDEN -> cancel_order', async () => {
  const placed = parseResult(
    await vegClient.callTool({ name: 'place_order', arguments: { confirmation_id: usedConfirmationId, confirm_high_value: true } })
  );
  assert.equal(placed.ok, true);
  assert.equal(placed.order.status, 'PLACED');
  placedOrderId = placed.order.orderId;

  const replay = parseResult(
    await vegClient.callTool({ name: 'place_order', arguments: { confirmation_id: usedConfirmationId, confirm_high_value: true } })
  );
  assert.equal(replay.ok, false);
  assert.equal(replay.error, 'CONFIRMATION_ALREADY_USED');

  const otherTrack = parseResult(await jainClient.callTool({ name: 'track_order', arguments: { order_id: placedOrderId } }));
  assert.equal(otherTrack.ok, false);
  assert.equal(otherTrack.error, 'FORBIDDEN');

  const cancelled = parseResult(await vegClient.callTool({ name: 'cancel_order', arguments: { order_id: placedOrderId, reason: 'MCP test cleanup' } }));
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.order.status, 'CANCELLED');
});

await vegClient.close().catch(() => {});
await jainClient.close().catch(() => {});
await sfClient.close().catch(() => {});

console.log(`\nMCP Client Verification: ${passed}/15 passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
