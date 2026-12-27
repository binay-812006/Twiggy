import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isCloudRun } from './firebase.js';
import { ensureCatalogLoaded, getCatalog, CITY_CENTERS } from './catalog.js';
import {
  createEvalUserAndToken,
  createMcpTokenForUser,
  resolveBearerUser,
  upsertUserProfile,
  searchRestaurants,
  getMenu,
  viewCart,
  addToCart,
  updateCartItemQty,
  clearCart,
  previewOrder,
  placeOrder,
  trackOrder,
  listOrders,
  cancelOrder,
  getUserPreferenceMemory,
  getChatHistory,
  clearChatHistory,
  createGroupCart,
  getGroupCart,
  addGroupCartItem,
  importGroupCartToUserCart,
  orderEvents,
  computeSimulatedOrder,
} from './commerce.js';
import { handleMcpRequest, MCP_TOOL_NAMES } from './mcp.js';
import { runGenieChat, getActiveLlmProvider, clearPendingPreview } from './agent.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const app = express();
app.use(
  cors({
    origin: true,
    exposedHeaders: ['Mcp-Session-Id', 'WWW-Authenticate'],
  })
);
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', async (_req, res) => {
  await ensureCatalogLoaded();
  const catalog = getCatalog();
  const provider = getActiveLlmProvider();
  res.json({
    ok: true,
    service: 'twiggy-genie',
    restaurants: catalog.restaurants.length,
    dishes: catalog.dishes.length,
    cities: catalog.cities,
    cuisines: catalog.cuisines,
    catalogSource: catalog.source,
    mcpTools: MCP_TOOL_NAMES,
    agentProvider: provider.name,
  });
});

// REQUIRED CONTRACT: POST /api/eval/token
// Creates a fresh isolated user with the requested profile and returns { token } usable at /mcp.
app.post('/api/eval/token', async (req, res) => {
  try {
    const body = req.body || {};
    const issued = await createEvalUserAndToken({
      diet: body.diet || 'veg',
      allergens: Array.isArray(body.allergens) ? body.allergens : [],
      city: body.city || 'Bengaluru',
      budget: body.budget ?? 500,
      address: body.address,
    });
    res.status(201).json({
      token: issued.token,
      userId: issued.userId,
      expiresAt: issued.expiresAt,
      profile: {
        diet: issued.profile.diet,
        allergens: issued.profile.allergens,
        city: issued.profile.city,
        budget: issued.profile.budget,
        address: issued.profile.address,
      },
      mcpEndpoint: '/mcp',
    });
  } catch (err) {
    console.error('[eval/token] Error:', err);
    res.status(500).json({ error: err.message || 'Failed to issue eval token' });
  }
});

// Remote Streamable HTTP MCP server at /mcp (bearer token per user)
app.all('/mcp', handleMcpRequest);

// Public catalog browsing (respects optional auth header to annotate dish safety)
app.get('/api/meta', async (_req, res) => {
  await ensureCatalogLoaded();
  const catalog = getCatalog();
  res.json({
    cities: catalog.cities,
    cuisines: catalog.cuisines,
    cityCenters: CITY_CENTERS,
    allergens: ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut'],
    diets: ['veg', 'jain', 'eggetarian', 'nonveg'],
    mcpTools: MCP_TOOL_NAMES,
  });
});

app.get('/api/restaurants', async (req, res) => {
  try {
    const user = await resolveBearerUser(req.headers.authorization);
    const result = await searchRestaurants(user?.profile || null, {
      query: req.query.query,
      city: req.query.city,
      cuisine: req.query.cuisine,
      veg_only: req.query.veg_only === 'true',
      jain_only: req.query.jain_only === 'true',
      open_only: req.query.open_only === 'true',
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 30,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/restaurants/:id/menu', async (req, res) => {
  try {
    const user = await resolveBearerUser(req.headers.authorization);
    const result = await getMenu(req.params.id, user?.profile || null, {
      safe_only: req.query.safe_only === 'true',
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
    });
    res.status(result.ok ? 200 : 404).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auth middleware for private per-user routes
async function requireAuth(req, res, next) {
  const user = await resolveBearerUser(req.headers.authorization);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sign in or provide a valid Bearer token.' });
  }
  req.user = user;
  next();
}

// Profile & Personal MCP Token
app.get('/api/profile', requireAuth, async (req, res) => {
  const memory = await getUserPreferenceMemory(req.user.uid);
  res.json({ profile: req.user.profile, memory });
});

app.put('/api/profile', requireAuth, async (req, res) => {
  try {
    const updated = await upsertUserProfile(req.user.uid, req.body || {});
    res.json({ profile: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/profile/mcp-token', requireAuth, async (req, res) => {
  const issued = await createMcpTokenForUser(req.user.uid, {
    label: req.body?.label || 'Personal MCP client',
    isEval: false,
  });
  res.status(201).json(issued);
});

// Cart endpoints
app.get('/api/cart', requireAuth, async (req, res) => {
  const cart = await viewCart(req.user.uid, req.user.profile);
  res.json({ cart });
});

app.post('/api/cart/items', requireAuth, async (req, res) => {
  const result = await addToCart(req.user.uid, req.user.profile, {
    dishId: req.body?.dish_id || req.body?.dishId,
    quantity: req.body?.quantity ?? 1,
    replaceCart: Boolean(req.body?.replace_cart ?? req.body?.replaceCart),
  });
  res.status(result.ok ? 200 : 400).json(result);
});

app.patch('/api/cart/items/:dishId', requireAuth, async (req, res) => {
  const result = await updateCartItemQty(req.user.uid, req.user.profile, req.params.dishId, req.body?.quantity ?? 0);
  res.status(result.ok ? 200 : 400).json(result);
});

app.delete('/api/cart', requireAuth, async (req, res) => {
  clearPendingPreview(req.user.uid);
  const cart = await clearCart(req.user.uid);
  res.json({ ok: true, cart });
});

// Order Preview, Place, List, Track, Cancel & Live SSE Stream (G3)
app.post('/api/orders/preview', requireAuth, async (req, res) => {
  const result = await previewOrder(req.user.uid, req.user.profile);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/orders', requireAuth, async (req, res) => {
  const result = await placeOrder(req.user.uid, req.user.profile, {
    confirmationId: req.body?.confirmation_id || req.body?.confirmationId,
    confirmHighValue: Boolean(req.body?.confirm_high_value ?? req.body?.confirmHighValue),
  });
  res.status(result.ok ? 201 : 400).json(result);
});

app.get('/api/orders', requireAuth, async (req, res) => {
  const orders = await listOrders(req.user.uid);
  res.json({ orders });
});

app.get('/api/orders/:id', requireAuth, async (req, res) => {
  const result = await trackOrder(req.user.uid, req.params.id);
  res.status(result.ok ? 200 : result.error === 'FORBIDDEN' ? 403 : 404).json(result);
});

app.post('/api/orders/:id/cancel', requireAuth, async (req, res) => {
  const result = await cancelOrder(req.user.uid, req.params.id, req.body?.reason);
  res.status(result.ok ? 200 : 400).json(result);
});

// SSE live order tracking stream (G3)
app.get('/api/orders/:id/stream', async (req, res) => {
  const token = req.headers.authorization || (req.query.token ? `Bearer ${req.query.token}` : null);
  const user = await resolveBearerUser(token);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED' });

  const initial = await trackOrder(user.uid, req.params.id);
  if (!initial.ok) return res.status(404).json(initial);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let lastStatus = '';
  const pushUpdate = (ord) => {
    if (!ord) return;
    res.write(`data: ${JSON.stringify(ord)}\n\n`);
    lastStatus = ord.status;
  };

  pushUpdate(initial.order);

  const onEvent = (ord) => pushUpdate(ord);
  const eventKey = `order:${req.params.id}`;
  orderEvents.on(eventKey, onEvent);

  const timer = setInterval(async () => {
    const live = computeSimulatedOrder(initial.order);
    if (live.status !== lastStatus) {
      pushUpdate(live);
    }
    if (live.status === 'DELIVERED' || live.status === 'CANCELLED') {
      clearInterval(timer);
      res.end();
    }
  }, 4000);

  req.on('close', () => {
    clearInterval(timer);
    orderEvents.off(eventKey, onEvent);
  });
});

// Genie Chat History & Streaming SSE Chat (M4 + G1 + G2)
app.get('/api/chat/history', requireAuth, async (req, res) => {
  const messages = await getChatHistory(req.user.uid);
  res.json({ messages });
});

app.delete('/api/chat/history', requireAuth, async (req, res) => {
  clearPendingPreview(req.user.uid);
  await clearChatHistory(req.user.uid);
  res.json({ ok: true });
});

app.post('/api/chat', requireAuth, async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Message is required.' });
  const wantsStream = req.headers.accept?.includes('text/event-stream') || req.body?.stream !== false;
  const history = Array.isArray(req.body?.history) ? req.body.history : await getChatHistory(req.user.uid, 12);

  if (!wantsStream) {
    const noop = () => {};
    const result = await runGenieChat({
      uid: req.user.uid,
      profile: req.user.profile,
      message,
      history,
      emit: noop,
      persist: req.body?.persist !== false,
    });
    return res.json(result);
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const emit = (event, data) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    await runGenieChat({
      uid: req.user.uid,
      profile: req.user.profile,
      message,
      history,
      emit,
      persist: req.body?.persist !== false,
    });
  } catch (err) {
    emit('error', { message: err.message || 'Agent error' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// Bonus: Shared Group Orders
app.post('/api/groups', requireAuth, async (req, res) => {
  const result = await createGroupCart(req.user.uid, req.user.profile, req.body?.restaurantId);
  res.status(result.ok ? 201 : 400).json(result);
});

app.get('/api/groups/:code', async (req, res) => {
  const group = await getGroupCart(req.params.code);
  if (!group) return res.status(404).json({ ok: false, error: 'GROUP_NOT_FOUND' });
  const menu = await getMenu(group.restaurantId, null, {});
  res.json({ ok: true, group, dishes: menu.dishes || [] });
});

app.post('/api/groups/:code/items', async (req, res) => {
  const result = await addGroupCartItem(req.params.code, {
    friendName: req.body?.friendName,
    dishId: req.body?.dishId,
    qty: req.body?.qty ?? 1,
    diet: req.body?.diet || 'nonveg',
    allergens: req.body?.allergens || [],
  });
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/groups/:code/import', requireAuth, async (req, res) => {
  const result = await importGroupCartToUserCart(req.user.uid, req.user.profile, req.params.code);
  res.status(result.ok ? 200 : 400).json(result);
});

// Serve built Vite SPA in production
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/') || req.path === '/mcp') {
      return res.status(404).json({ error: 'Not found' });
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 8080);
const HOST = isCloudRun ? '0.0.0.0' : '127.0.0.1';

ensureCatalogLoaded()
  .catch((err) => console.error('Initial catalog load error:', err))
  .finally(() => {
    app.listen(PORT, HOST, () => {
      console.log(`Twiggy Genie server listening at http://localhost:${PORT}`);
    });
  });
