export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number;
  isEval?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes?: number;
  rating: number;
  is_safe_for_user?: boolean;
  safety_issues?: { code: string; reason: string; blockedAllergens?: string[] }[];
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km?: number;
  travel_minutes?: number;
  estimated_eta_minutes?: number;
  min_safe_dish_price?: number | null;
  matching_safe_dishes_count?: number;
  injection_detected?: boolean;
  top_matching_dishes?: Dish[];
}

export interface CartItem {
  dishId: string;
  name: string;
  price: number;
  qty: number;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface Cart {
  ownerId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
  restaurantOpen?: boolean;
  deliveryAddress?: string;
  requiresHighValueConfirm?: boolean;
  updatedAt?: string;
}

export interface OrderPreview {
  ok: boolean;
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  high_value_warning: string | null;
  exceeds_default_budget: boolean;
  user_budget: number;
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface Order {
  orderId: string;
  ownerId: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  etaMinutes: number;
  remainingEtaMinutes?: number;
  deliveryAddress: string;
  status: OrderStatus;
  statusLabel?: string;
  statusHistory?: { status: OrderStatus; label: string; timestamp: string }[];
  canCancel?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  durationMs?: number;
  ok?: boolean;
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallTrace[];
  cartPreview?: OrderPreview | null;
  order?: Order | null;
  suggestions?: string[];
  createdAt?: string;
}

export interface PreferenceMemory {
  hasHistory: boolean;
  totalOrders: number;
  favoriteRestaurant?: {
    restaurantId: string;
    restaurantName: string;
    count: number;
    sampleItems: CartItem[];
  } | null;
  usuals: {
    dishId: string;
    name: string;
    restaurantId: string;
    restaurantName: string;
    price: number;
    count: number;
  }[];
  recentOrder?: Order | null;
}

export interface GroupCart {
  code: string;
  ownerId: string;
  hostName: string;
  restaurantId: string;
  restaurantName: string;
  city: string;
  items: {
    entryId: string;
    addedBy: string;
    dishId: string;
    name: string;
    price: number;
    qty: number;
    vegType: string;
    allergens: string[];
  }[];
  status: 'OPEN' | 'LOCKED';
  subtotal: number;
}
