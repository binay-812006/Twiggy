import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Sparkles,
  Store,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  auth,
  isEmbeddedPreview,
  normalizeLocalhostForAuth,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { apiFetch, streamChat, subscribeOrderStream } from './api';
import { GenieChat } from './components/GenieChat';
import { BrowsePanel } from './components/BrowsePanel';
import { OrdersPanel } from './components/OrdersPanel';
import { CartPanel } from './components/CartPanel';
import { ProfileModal } from './components/ProfileModal';
import { GroupOrderModal } from './components/GroupOrderModal';
import type {
  Cart,
  ChatMessage,
  Dish,
  Order,
  OrderPreview,
  PreferenceMemory,
  Restaurant,
  ToolCallTrace,
  UserProfile,
} from './types';

type Tab = 'chat' | 'browse' | 'orders';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserFallback, setShowBrowserFallback] = useState(false);

  const [tab, setTab] = useState<Tab>('chat');
  const [city, setCity] = useState('Bengaluru');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memory, setMemory] = useState<PreferenceMemory | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [cartLoading, setCartLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveToolCalls, setLiveToolCalls] = useState<ToolCallTrace[]>([]);

  const [showProfile, setShowProfile] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [groupCode, setGroupCode] = useState<string | null>(null);
  const orderStreamCleanupRef = useRef<(() => void) | null>(null);

  const showToast = (text: string, kind: 'error' | 'ok' = 'ok') => {
    setToast({ text, kind });
    setTimeout(() => setToast(null), 3500);
  };

  // Detect ?group=CODE share link on load + normalize 127.0.0.1
  useEffect(() => {
    if (normalizeLocalhostForAuth()) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('group');
    if (code) setGroupCode(code.toUpperCase());
    if (isEmbeddedPreview()) setShowBrowserFallback(true);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setProfile(null);
        setCart(null);
        setPreview(null);
        setOrders([]);
        setMessages([]);
        setMemory(null);
        setActiveOrder(null);
        orderStreamCleanupRef.current?.();
        return;
      }
      await loadUserData();
    });
    return () => {
      unsub();
      orderStreamCleanupRef.current?.();
    };
  }, []);

  const loadUserData = async () => {
    try {
      const [profRes, cartRes, ordRes, histRes] = await Promise.all([
        apiFetch<{ profile: UserProfile; memory: PreferenceMemory }>('/api/profile'),
        apiFetch<{ cart: Cart }>('/api/cart'),
        apiFetch<{ orders: Order[] }>('/api/orders'),
        apiFetch<{ messages: ChatMessage[] }>('/api/chat/history'),
      ]);
      setProfile(profRes.profile);
      setCity(profRes.profile.city || 'Bengaluru');
      setMemory(profRes.memory);
      setCart(cartRes.cart);
      setOrders(ordRes.orders || []);
      setMessages(histRes.messages || []);

      const running = (ordRes.orders || []).find(
        (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
      );
      if (running) attachLiveOrderStream(running);
    } catch (err) {
      console.warn('Initial load error:', err);
    }
  };

  const attachLiveOrderStream = async (ord: Order) => {
    setActiveOrder(ord);
    orderStreamCleanupRef.current?.();
    const cleanup = await subscribeOrderStream(ord.orderId, (updated) => {
      const next = updated as Order;
      setActiveOrder(next);
      setOrders((prev) => {
        const exists = prev.some((o) => o.orderId === next.orderId);
        return exists
          ? prev.map((o) => (o.orderId === next.orderId ? next : o))
          : [next, ...prev];
      });
    });
    orderStreamCleanupRef.current = cleanup;
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserFallback(true);
      }
      setAuthError((err as Error).message || 'Could not complete Google Sign-In.');
    }
  };

  const handleSendChat = async (text: string) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const optimisticUser: ChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: text,
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setIsStreaming(true);
    setStreamingText('');
    setLiveToolCalls([]);

    const traceAcc: ToolCallTrace[] = [];

    try {
      await streamChat(text, {
        onToolStart: (data) => {
          traceAcc.push({ ...data, ok: true });
          setLiveToolCalls([...traceAcc]);
        },
        onToolResult: (data) => {
          const idx = traceAcc.findIndex((t) => t.id === data.id);
          if (idx >= 0) traceAcc[idx] = data;
          else traceAcc.push(data);
          setLiveToolCalls([...traceAcc]);
        },
        onToken: (chunk) => setStreamingText((prev) => prev + chunk),
        onCartUpdated: (nextCart) => {
          setCart(nextCart as Cart);
          setPreview(null);
          setHighValueAck(false);
        },
        onOrderPreview: (prev) => {
          setPreview(prev as OrderPreview);
          setHighValueAck(false);
        },
        onOrderPlaced: (ord) => {
          const placed = ord as Order;
          setPreview(null);
          setHighValueAck(false);
          attachLiveOrderStream(placed);
          showToast(`Order ${placed.orderId} placed!`);
        },
        onDone: (payload) => {
          const p = payload as {
            id?: string;
            reply: string;
            toolCalls: ToolCallTrace[];
            cartPreview?: OrderPreview | null;
            order?: Order | null;
            cart?: Cart;
          };
          if (p.cart) setCart(p.cart);
          setMessages((prev) => [
            ...prev,
            {
              id: p.id || `ast_${Date.now()}`,
              role: 'assistant',
              content: p.reply,
              toolCalls: p.toolCalls || traceAcc,
              cartPreview: p.cartPreview || null,
              order: p.order || null,
            },
          ]);
          if (p.order && p.order.status !== 'CANCELLED' && p.order.status !== 'DELIVERED') {
            attachLiveOrderStream(p.order);
          }
          setStreamingText('');
          setLiveToolCalls([]);
          setIsStreaming(false);
        },
        onError: (msg) => {
          showToast(msg, 'error');
          setIsStreaming(false);
        },
      });
    } catch (err) {
      showToast((err as Error).message, 'error');
      setIsStreaming(false);
    }
  };

  const handleResetChat = async () => {
    if (!user) return;
    await apiFetch('/api/chat/history', { method: 'DELETE' });
    setMessages([]);
    setPreview(null);
    setHighValueAck(false);
    showToast('Conversation cleared');
  };

  const handleAddDish = async (dish: Dish, restaurant: Restaurant) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setCartLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; cart: Cart }>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dish_id: dish.id, quantity: 1 }),
      });
      setCart(res.cart);
      setPreview(null);
      setHighValueAck(false);
      showToast(`Added ${dish.name} from ${restaurant.name}`);
    } catch (err) {
      const payload = (err as { payload?: { error?: string } }).payload;
      if (payload?.error === 'DIFFERENT_RESTAURANT') {
        if (window.confirm(`${(err as Error).message}\n\nReplace your current cart?`)) {
          const res = await apiFetch<{ cart: Cart }>('/api/cart/items', {
            method: 'POST',
            body: JSON.stringify({ dish_id: dish.id, quantity: 1, replace_cart: true }),
          });
          setCart(res.cart);
          setPreview(null);
          showToast(`Started new cart at ${restaurant.name}`);
        }
      } else {
        showToast((err as Error).message, 'error');
      }
    } finally {
      setCartLoading(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setCartLoading(true);
    try {
      const res = await apiFetch<{ cart: Cart }>(`/api/cart/items/${dishId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: qty }),
      });
      setCart(res.cart);
      setPreview(null);
      setHighValueAck(false);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setCartLoading(false);
    }
  };

  const handleClearCart = async () => {
    const res = await apiFetch<{ cart: Cart }>('/api/cart', { method: 'DELETE' });
    setCart(res.cart);
    setPreview(null);
    setHighValueAck(false);
  };

  const handlePreviewOrder = async () => {
    setCartLoading(true);
    try {
      const res = await apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' });
      setPreview(res);
      setHighValueAck(false);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setCartLoading(false);
    }
  };

  const handleConfirmPlace = async (confirmationId: string, confirmHighValue: boolean) => {
    setCartLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          confirmation_id: confirmationId,
          confirm_high_value: confirmHighValue,
        }),
      });
      setPreview(null);
      setHighValueAck(false);
      setCart((await apiFetch<{ cart: Cart }>('/api/cart')).cart);
      setOrders((prev) => [res.order, ...prev]);
      attachLiveOrderStream(res.order);
      showToast(`Order ${res.order.orderId} placed!`);
      setTab('orders');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setCartLoading(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by user' }),
      });
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      if (activeOrder?.orderId === orderId) setActiveOrder(res.order);
      showToast(`Order ${orderId} cancelled`);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleReorder = async (order: Order) => {
    try {
      let replace = true;
      for (const it of order.items) {
        const res = await apiFetch<{ cart: Cart }>('/api/cart/items', {
          method: 'POST',
          body: JSON.stringify({ dish_id: it.dishId, quantity: it.qty, replace_cart: replace }),
        });
        setCart(res.cart);
        replace = false;
      }
      setPreview(null);
      showToast(`Loaded items from ${order.restaurantName}`);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleSaveProfile = async (updates: Partial<UserProfile>) => {
    const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    setProfile(res.profile);
    setCity(res.profile.city);
    setPreview(null);
    showToast('Profile & safety guardrails saved');
  };

  const handleStartGroupOrder = async (restaurantId?: string) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const targetId = restaurantId || cart?.restaurantId;
    if (!targetId) {
      showToast('Pick a restaurant or add a dish first to start a group order.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ group: { code: string } }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ restaurantId: targetId }),
      });
      setGroupCode(res.group.code);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleImportGroup = async (code: string) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const res = await apiFetch<{ addedCount: number; skipped: { name: string }[]; cart: Cart }>(
      `/api/groups/${code}/import`,
      { method: 'POST' }
    );
    setCart(res.cart);
    setGroupCode(null);
    showToast(
      `Imported ${res.addedCount} item(s)${res.skipped.length ? ` (${res.skipped.length} blocked by your safety rules)` : ''}`
    );
  };

  const refreshOrders = async () => {
    if (!user) return;
    setOrdersLoading(true);
    try {
      const res = await apiFetch<{ orders: Order[] }>('/api/orders');
      setOrders(res.orders || []);
    } finally {
      setOrdersLoading(false);
    }
  };

  const itemCount = (cart?.items || []).reduce((s, i) => s + i.qty, 0);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF8F5]">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#E8E1D7] bg-white px-4 sm:px-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setTab('chat')}
            className="flex items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#E8590C] to-[#F76707] text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <span className="font-display text-base font-extrabold tracking-tight text-[#1C1917]">
                Twiggy <span className="text-[#E8590C]">Genie</span>
              </span>
            </div>
          </button>

          {/* Nav tabs */}
          <nav className="ml-4 hidden items-center gap-1 sm:flex">
            {[
              { id: 'chat' as Tab, label: 'Genie', icon: Sparkles },
              { id: 'browse' as Tab, label: 'Menus', icon: Store },
              { id: 'orders' as Tab, label: 'Orders', icon: Receipt },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    if (item.id === 'orders') refreshOrders();
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#FFF4ED] text-[#E8590C]'
                      : 'text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {/* City selector */}
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="City"
            className="hidden h-8 rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#44403C] focus:border-[#E8590C] focus:outline-none md:block"
          >
            {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {/* Safety profile badge / Sign in */}
          {authReady && user ? (
            <button
              onClick={() => setShowProfile(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[#E8E1D7] bg-white px-2.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#E8590C]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              <span className="hidden capitalize sm:inline">{profile?.diet || 'Profile'}</span>
              <UserIcon className="h-3.5 w-3.5 text-[#78716C]" />
            </button>
          ) : (
            <button
              onClick={handleSignIn}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 text-xs font-semibold text-white transition hover:bg-[#E8590C]"
            >
              Sign in with Google
            </button>
          )}

          {/* Mobile cart toggle */}
          <button
            onClick={() => setMobileCartOpen((v) => !v)}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E1D7] bg-white text-[#1C1917] lg:hidden"
            aria-label="Toggle cart"
          >
            <ShoppingBag className="h-4 w-4" />
            {itemCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#E8590C] text-[10px] font-bold text-white">
                {itemCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Auth error banner */}
      {authError && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
          <span>{authError}</span>
          {showBrowserFallback && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              Open in Browser to Sign In <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {tab === 'chat' && (
            <GenieChat
              messages={messages}
              isStreaming={isStreaming}
              liveToolCalls={liveToolCalls}
              streamingText={streamingText}
              profile={profile}
              memory={memory}
              isSignedIn={Boolean(user)}
              activeOrder={activeOrder}
              onSend={handleSendChat}
              onResetChat={handleResetChat}
              onConfirmPreview={(p) =>
                handleSendChat(p.requires_high_value_confirm ? 'yes' : 'yes, confirm')
              }
              onSignInPrompt={handleSignIn}
            />
          )}
          {tab === 'browse' && (
            <BrowsePanel
              city={city}
              profile={profile}
              onAddDish={handleAddDish}
              onStartGroupOrder={handleStartGroupOrder}
            />
          )}
          {tab === 'orders' && (
            <OrdersPanel
              orders={orders}
              loading={ordersLoading}
              onCancel={handleCancelOrder}
              onReorder={handleReorder}
              onRefresh={refreshOrders}
            />
          )}
        </main>

        {/* Desktop live cart */}
        <div className="hidden h-full lg:flex">
          <CartPanel
            cart={cart}
            profile={profile}
            preview={preview}
            loading={cartLoading}
            onUpdateQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onPreviewOrder={handlePreviewOrder}
            onConfirmPlace={handleConfirmPlace}
            onStartGroupOrder={() => handleStartGroupOrder()}
            highValueAcknowledged={highValueAck}
            onAcknowledgeHighValue={() => setHighValueAck(true)}
          />
        </div>
      </div>

      {/* Mobile bottom nav */}
      <nav className="flex h-12 shrink-0 items-center justify-around border-t border-[#E8E1D7] bg-white sm:hidden">
        {[
          { id: 'chat' as Tab, label: 'Genie', icon: Sparkles },
          { id: 'browse' as Tab, label: 'Menus', icon: Store },
          { id: 'orders' as Tab, label: 'Orders', icon: Receipt },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                active ? 'text-[#E8590C]' : 'text-[#78716C]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40 lg:hidden">
          <div className="relative flex h-full w-full max-w-xs flex-col bg-white shadow-xl">
            <button
              onClick={() => setMobileCartOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF8F5]"
            >
              <X className="h-4 w-4" />
            </button>
            <CartPanel
              cart={cart}
              profile={profile}
              preview={preview}
              loading={cartLoading}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreviewOrder={handlePreviewOrder}
              onConfirmPlace={handleConfirmPlace}
              onStartGroupOrder={() => {
                setMobileCartOpen(false);
                handleStartGroupOrder();
              }}
              highValueAcknowledged={highValueAck}
              onAcknowledgeHighValue={() => setHighValueAck(true)}
            />
          </div>
        </div>
      )}

      {/* Profile & MCP token modal */}
      {showProfile && profile && (
        <ProfileModal
          profile={profile}
          onSave={handleSaveProfile}
          onClose={() => setShowProfile(false)}
          onSignOut={async () => {
            await signOutUser();
            setShowProfile(false);
          }}
        />
      )}

      {/* Group Order modal */}
      {groupCode && (
        <GroupOrderModal
          code={groupCode}
          isHost={Boolean(user)}
          onClose={() => {
            setGroupCode(null);
            if (window.location.search.includes('group=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          onImport={handleImportGroup}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg sm:bottom-5 ${
            toast.kind === 'error' ? 'bg-red-700' : 'bg-[#1C1917]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
