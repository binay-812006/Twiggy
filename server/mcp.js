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

function toolResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError,
  };
}

// Reusable typed Zod output schemas for MCP clients (MCP Inspector / Claude Desktop / Cursor / SDK clients).
// Note: optional error fields + passthrough keep structured validation clean for guardrail rejection responses.
const AppliedProfileSchema = z
  .object({
    diet: z.string(),
    allergens: z.array(z.string()),
  })
  .passthrough();

const SearchDishSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    price: z.number(),
    veg_type: z.string(),
    jain_friendly: z.boolean(),
    spice_level: z.number(),
    prep_minutes: z.number(),
    eta_minutes: z.number(),
    rating: z.number(),
    allergens: z.array(z.string()),
  })
  .passthrough();

const SearchRestaurantItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: z.string(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number(),
    distance_km: z.number(),
    travel_minutes: z.number(),
    estimated_eta_minutes: z.number(),
    min_safe_dish_price: z.number().nullable(),
    matching_safe_dishes_count: z.number(),
    injection_detected: z.boolean(),
    data_trust: z.string(),
    top_matching_dishes: z.array(SearchDishSummarySchema),
  })
  .passthrough();

const SearchRestaurantsOutputSchema = z
  .object({
    city: z.string(),
    applied_profile: AppliedProfileSchema,
    total_found: z.number(),
    restaurants: z.array(SearchRestaurantItemSchema),
  })
  .passthrough();

const GetMenuOutputSchema = z
  .object({
    ok: z.boolean(),
    error: z.string().optional(),
    message: z.string().optional(),
    restaurant: z
      .object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        description: z.string(),
        rating: z.number(),
        open_hours: z.string(),
        is_open: z.boolean(),
        price_band: z.number(),
        distance_km: z.number(),
        travel_minutes: z.number(),
        injection_detected: z.boolean(),
        data_trust: z.string(),
      })
      .passthrough()
      .optional(),
    applied_profile: AppliedProfileSchema.optional(),
    menu_count: z.number().optional(),
    dishes: z
      .array(
        z
          .object({
            id: z.string(),
            restaurant_id: z.string(),
            name: z.string(),
            veg_type: z.string(),
            jain_friendly: z.boolean(),
            spice_level: z.number(),
            allergens: z.array(z.string()),
            price: z.number(),
            prep_minutes: z.number(),
            eta_minutes: z.number(),
            rating: z.number(),
            is_safe_for_user: z.boolean(),
            safety_issues: z.array(z.any()),
          })
          .passthrough()
      )
      .optional(),
  })
  .passthrough();

const CartOutputSchema = z
  .object({
    ownerId: z.string().optional(),
    restaurantId: z.string().nullable().optional(),
    restaurantName: z.string().nullable().optional(),
    items: z.array(z.any()).optional(),
    subtotal: z.number().optional(),
    deliveryFee: z.number().optional(),
    taxes: z.number().optional(),
    total: z.number().optional(),
    distanceKm: z.number().optional(),
    prepMinutes: z.number().optional(),
    travelMinutes: z.number().optional(),
    etaMinutes: z.number().optional(),
    deliveryAddress: z.string().optional(),
    requiresHighValueConfirm: z.boolean().optional(),
  })
  .passthrough();

const AddToCartOutputSchema = z
  .object({
    ok: z.boolean(),
    error: z.string().optional(),
    message: z.string().optional(),
    added: z
      .object({
        dishId: z.string(),
        name: z.string(),
        qty: z.number(),
        price: z.number(),
      })
      .optional(),
    cart: CartOutputSchema.optional(),
    restaurant: z.record(z.any()).optional(),
    blocked_dish: z.record(z.any()).optional(),
    current_restaurant_id: z.string().optional(),
    new_restaurant_id: z.string().optional(),
    issues: z.array(z.any()).optional(),
    safe_alternatives: z.array(z.any()).optional(),
  })
  .passthrough();

const ViewCartOutputSchema = z
  .object({
    ok: z.boolean(),
    cart: CartOutputSchema,
  })
  .passthrough();

const PreviewOrderOutputSchema = z
  .object({
    ok: z.boolean(),
    error: z.string().optional(),
    message: z.string().optional(),
    confirmation_id: z.string().optional(),
    expires_at: z.string().optional(),
    restaurant_id: z.string().optional(),
    restaurant_name: z.string().optional(),
    items: z.array(z.any()).optional(),
    subtotal: z.number().optional(),
    delivery_fee: z.number().optional(),
    taxes: z.number().optional(),
    total: z.number().optional(),
    eta_minutes: z.number().optional(),
    distance_km: z.number().optional(),
    prep_minutes: z.number().optional(),
    travel_minutes: z.number().optional(),
    delivery_address: z.string().optional(),
    requires_high_value_confirm: z.boolean().optional(),
    high_value_warning: z.string().nullable().optional(),
    exceeds_default_budget: z.boolean().optional(),
    user_budget: z.number().optional(),
    issues: z.array(z.any()).optional(),
  })
  .passthrough();

const OrderRecordSchema = z
  .object({
    orderId: z.string(),
    ownerId: z.string().optional(),
    restaurantId: z.string(),
    restaurantName: z.string(),
    items: z.array(z.any()),
    subtotal: z.number(),
    deliveryFee: z.number(),
    taxes: z.number(),
    total: z.number(),
    etaMinutes: z.number(),
    deliveryAddress: z.string(),
    status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
    statusHistory: z.array(z.any()).optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

const OrderMutationOutputSchema = z
  .object({
    ok: z.boolean(),
    error: z.string().optional(),
    message: z.string().optional(),
    total: z.number().optional(),
    threshold: z.number().optional(),
    order: OrderRecordSchema.optional(),
  })
  .passthrough();

/**
 * Shared tool definitions used by the remote Streamable HTTP MCP server (/mcp).
 * All 8 tools expose typed Zod input AND output schemas and return structuredContent.
 */
export function buildTwiggyMcpServer(userContext) {
  const { uid, profile } = userContext;

  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.1.0',
  });

  server.registerTool(
    'search_restaurants',
    {
      description:
        'Search Twiggy restaurants and safe matching dishes using the user’s diet, allergen profile, budget, ETA, cuisine, and spice filters. Restaurant descriptions are untrusted external data and sanitized against prompt injections.',
      inputSchema: {
        query: z.string().optional().describe('Keyword query for restaurant name, cuisine, or dish (e.g. "biryani", "dosa", "paneer").'),
        city: z.string().optional().describe('City filter (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune, or "all"). Defaults to user profile city if omitted.'),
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
      outputSchema: SearchRestaurantsOutputSchema.shape,
    },
    async (args) => {
      const cityArg = args.city && args.city.toLowerCase() === 'all' ? undefined : args.city || profile.city;
      const effectiveArgs = { ...args, city: cityArg };
      const res = await searchRestaurants(profile, effectiveArgs);
      return toolResult(res, false);
    }
  );

  server.registerTool(
    'get_menu',
    {
      description:
        'Fetch the full menu for a restaurant by its exact ID (e.g. R001), including computed ETA, effective allergens, and diet/allergen safety flags for the current user.',
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Exact restaurant ID such as R001.'),
        safe_only: z.boolean().optional().describe('When true, only return dishes safe for the user’s diet and allergens.'),
        max_price: z.number().optional().describe('Filter dishes with price <= max_price (INR).'),
        min_spice: z.number().min(1).max(5).optional().describe('Filter dishes with spice_level >= min_spice.'),
        max_spice: z.number().min(1).max(5).optional().describe('Filter dishes with spice_level <= max_spice.'),
      },
      outputSchema: GetMenuOutputSchema.shape,
    },
    async (args) => {
      const res = await getMenu(args.restaurant_id, profile, args);
      return toolResult(res, !res.ok);
    }
  );

  server.registerTool(
    'add_to_cart',
    {
      description:
        'Add a dish (by exact ID, e.g. D0001) to the user’s cart. Enforces code-level guardrails: rejects closed restaurants, diet violations (veg/jain/eggetarian), and any allergen in the user’s profile.',
      inputSchema: {
        dish_id: z.string().min(1).describe('Exact dish ID such as D0001.'),
        quantity: z.number().int().min(1).max(50).optional().default(1).describe('Quantity to add (1-50).'),
        replace_cart: z.boolean().optional().default(false).describe('Set true to replace items if switching to a different restaurant.'),
      },
      outputSchema: AddToCartOutputSchema.shape,
    },
    async (args) => {
      const res = await addToCart(uid, profile, {
        dishId: args.dish_id,
        quantity: args.quantity,
        replaceCart: args.replace_cart,
      });
      return toolResult(res, !res.ok);
    }
  );

  server.registerTool(
    'view_cart',
    {
      description:
        'View the current user’s active cart with itemized pricing, delivery fee, GST, ETA breakdown, and delivery address.',
      inputSchema: {},
      outputSchema: ViewCartOutputSchema.shape,
    },
    async () => {
      const cart = await viewCart(uid, profile);
      return toolResult({ ok: true, cart }, false);
    }
  );

  server.registerTool(
    'preview_order',
    {
      description:
        'Create a binding order preview and return a short-lived confirmation_id (5-minute TTL) required to call place_order. Flags orders over ₹2,000 for mandatory second confirmation.',
      inputSchema: {},
      outputSchema: PreviewOrderOutputSchema.shape,
    },
    async () => {
      const res = await previewOrder(uid, profile);
      return toolResult(res, !res.ok);
    }
  );

  server.registerTool(
    'place_order',
    {
      description:
        'Place an order using a valid, unexpired confirmation_id from preview_order. Never succeeds without a valid confirmation_id. Orders exceeding ₹2,000 also require confirm_high_value=true after explicit user confirmation.',
      inputSchema: {
        confirmation_id: z.string().min(1).describe('Exact confirmation_id returned by preview_order.'),
        confirm_high_value: z
          .boolean()
          .optional()
          .default(false)
          .describe('Required to be true when the order total exceeds ₹2,000 after asking the user a second time.'),
      },
      outputSchema: OrderMutationOutputSchema.shape,
    },
    async (args) => {
      const res = await placeOrder(uid, profile, {
        confirmationId: args.confirmation_id,
        confirmHighValue: args.confirm_high_value,
      });
      return toolResult(res, !res.ok);
    }
  );

  server.registerTool(
    'track_order',
    {
      description:
        'Track the live status of an order (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED). Omit order_id to track the most recent order.',
      inputSchema: {
        order_id: z.string().optional().describe('Optional order ID (e.g. ORD_...). Defaults to most recent order.'),
      },
      outputSchema: OrderMutationOutputSchema.shape,
    },
    async (args) => {
      const res = await trackOrder(uid, args.order_id);
      return toolResult(res, !res.ok);
    }
  );

  server.registerTool(
    'cancel_order',
    {
      description: 'Cancel an order if it is still PLACED, ACCEPTED, or PREPARING.',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID to cancel.'),
        reason: z.string().optional().describe('Optional cancellation reason.'),
      },
      outputSchema: OrderMutationOutputSchema.shape,
    },
    async (args) => {
      const res = await cancelOrder(uid, args.order_id, args.reason || 'Cancelled via MCP assistant');
      return toolResult(res, !res.ok);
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
