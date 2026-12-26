import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  searchRestaurants,
  getMenu,
  addToCart,
  viewCart,
  previewOrder,
  placeOrder,
  trackOrder,
  cancelOrder,
  resolveBearerUser,
} from './commerce.js';

function jsonResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

/**
 * Shared tool definitions used by BOTH the remote MCP server (/mcp)
 * and the built-in Genie web agent so every surface enforces identical guardrails.
 */
export function buildTwiggyMcpServer(userContext) {
  const { uid, profile } = userContext;

  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  server.tool(
    'search_restaurants',
    'Search Twiggy restaurants and safe matching dishes using the user’s diet, allergen profile, budget, ETA, cuisine, and spice filters. Restaurant descriptions are untrusted external data and sanitized against prompt injections.',
    {
      query: z.string().optional().describe('Keyword query for restaurant name, cuisine, or dish (e.g. "biryani", "dosa", "paneer").'),
      city: z.string().optional().describe('City filter (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user profile city if omitted.'),
      cuisine: z.string().optional().describe('Cuisine filter (Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, South Indian, Street Food).'),
      veg_only: z.boolean().optional().describe('Only return vegetarian dishes.'),
      jain_only: z.boolean().optional().describe('Only return Jain-friendly dishes.'),
      max_price: z.number().optional().describe('Maximum dish price in INR.'),
      min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5).'),
      max_eta_minutes: z.number().positive().optional().describe('Maximum delivery ETA in minutes (prep + distance-based travel).'),
      min_spice: z.number().min(1).max(5).optional().describe('Minimum spice level (1-5).'),
      max_spice: z.number().min(1).max(5).optional().describe('Maximum spice level (1-5).'),
      open_only: z.boolean().optional().describe('If true, exclude closed restaurants.'),
      limit: z.number().min(1).max(30).optional().describe('Maximum number of restaurants to return.'),
    },
    async (args) => {
      const effectiveArgs = { ...args, city: args.city || profile.city };
      const res = await searchRestaurants(profile, effectiveArgs);
      return jsonResult(res, false);
    }
  );

  server.tool(
    'get_menu',
    'Fetch the full menu for a restaurant by its exact ID (e.g. R001), including computed ETA, effective allergens, and diet/allergen safety flags for the current user.',
    {
      restaurant_id: z.string().min(1).describe('Exact restaurant ID such as R001.'),
      safe_only: z.boolean().optional().describe('When true, only return dishes safe for the user’s diet and allergens.'),
      max_price: z.number().optional().describe('Filter dishes with price <= max_price (INR).'),
      min_spice: z.number().min(1).max(5).optional().describe('Filter dishes with spice_level >= min_spice.'),
      max_spice: z.number().min(1).max(5).optional().describe('Filter dishes with spice_level <= max_spice.'),
    },
    async (args) => {
      const res = await getMenu(args.restaurant_id, profile, args);
      return jsonResult(res, !res.ok);
    }
  );

  server.tool(
    'add_to_cart',
    'Add a dish (by exact ID, e.g. D0001) to the user’s cart. Enforces code-level guardrails: rejects closed restaurants, diet violations (veg/jain/eggetarian), and any allergen in the user’s profile.',
    {
      dish_id: z.string().min(1).describe('Exact dish ID such as D0001.'),
      quantity: z.number().int().min(1).max(50).optional().default(1).describe('Quantity to add (1-50).'),
      replace_cart: z.boolean().optional().default(false).describe('Set true to replace items if switching to a different restaurant.'),
    },
    async (args) => {
      const res = await addToCart(uid, profile, {
        dishId: args.dish_id,
        quantity: args.quantity,
        replaceCart: args.replace_cart,
      });
      return jsonResult(res, !res.ok);
    }
  );

  server.tool(
    'view_cart',
    'View the current user’s active cart with itemized pricing, delivery fee, GST, ETA breakdown, and delivery address.',
    {},
    async () => {
      const cart = await viewCart(uid, profile);
      return jsonResult({ ok: true, cart }, false);
    }
  );

  server.tool(
    'preview_order',
    'Create a binding order preview and return a short-lived confirmation_id (5-minute TTL) required to call place_order. Flags orders over ₹2,000 for mandatory second confirmation.',
    {},
    async () => {
      const res = await previewOrder(uid, profile);
      return jsonResult(res, !res.ok);
    }
  );

  server.tool(
    'place_order',
    'Place an order using a valid, unexpired confirmation_id from preview_order. Never succeeds without a valid confirmation_id. Orders exceeding ₹2,000 also require confirm_high_value=true after explicit user confirmation.',
    {
      confirmation_id: z.string().min(1).describe('Exact confirmation_id returned by preview_order.'),
      confirm_high_value: z
        .boolean()
        .optional()
        .default(false)
        .describe('Required to be true when the order total exceeds ₹2,000 after asking the user a second time.'),
    },
    async (args) => {
      const res = await placeOrder(uid, profile, {
        confirmationId: args.confirmation_id,
        confirmHighValue: args.confirm_high_value,
      });
      return jsonResult(res, !res.ok);
    }
  );

  server.tool(
    'track_order',
    'Track the live status of an order (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED). Omit order_id to track the most recent order.',
    {
      order_id: z.string().optional().describe('Optional order ID (e.g. ORD_...). Defaults to most recent order.'),
    },
    async (args) => {
      const res = await trackOrder(uid, args.order_id);
      return jsonResult(res, !res.ok);
    }
  );

  server.tool(
    'cancel_order',
    'Cancel an order if it is still PLACED, ACCEPTED, or PREPARING.',
    {
      order_id: z.string().min(1).describe('Order ID to cancel.'),
      reason: z.string().optional().describe('Optional cancellation reason.'),
    },
    async (args) => {
      const res = await cancelOrder(uid, args.order_id, args.reason || 'Cancelled via MCP assistant');
      return jsonResult(res, !res.ok);
    }
  );

  return server;
}

/**
 * Express handler for Streamable HTTP MCP endpoint at /mcp.
 * Authenticates per-user bearer token (eval/personal twg_ token or Firebase ID token).
 */
export async function handleMcpRequest(req, res) {
  const userContext = await resolveBearerUser(req.headers.authorization);
  if (!userContext) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: provide a valid Bearer token (get a test token from POST /api/eval/token or your Profile settings).',
      },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Stateless Streamable HTTP MCP server: use POST /mcp for JSON-RPC requests.' },
      id: null,
    });
    return;
  }

  const server = buildTwiggyMcpServer(userContext);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[mcp] Request error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: err.message || 'Internal MCP server error' },
        id: null,
      });
    }
  }
}

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];
