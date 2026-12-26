import { auth } from './firebase';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`);
    (err as Error & { payload?: unknown; status?: number }).payload = data;
    (err as Error & { payload?: unknown; status?: number }).status = res.status;
    throw err;
  }
  return data as T;
}

export async function streamChat(
  message: string,
  handlers: {
    onToolStart?: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
    onToolResult?: (data: {
      id: string;
      name: string;
      args: Record<string, unknown>;
      durationMs?: number;
      ok?: boolean;
      summary?: string;
    }) => void;
    onToken?: (text: string) => void;
    onCartUpdated?: (cart: unknown) => void;
    onOrderPreview?: (preview: unknown) => void;
    onOrderPlaced?: (order: unknown) => void;
    onProfileUpdated?: (profile: unknown) => void;
    onDone?: (payload: unknown) => void;
    onError?: (err: string) => void;
  }
) {
  const authHeaders = await getAuthHeaders();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...authHeaders,
    },
    body: JSON.stringify({ message, stream: true }),
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || data.error || `Chat failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (event === 'tool_start') handlers.onToolStart?.(parsed);
        else if (event === 'tool_result') handlers.onToolResult?.(parsed);
        else if (event === 'token') handlers.onToken?.(parsed.text || '');
        else if (event === 'cart_updated') handlers.onCartUpdated?.(parsed);
        else if (event === 'order_preview') handlers.onOrderPreview?.(parsed);
        else if (event === 'order_placed') handlers.onOrderPlaced?.(parsed);
        else if (event === 'profile_updated') handlers.onProfileUpdated?.(parsed);
        else if (event === 'done') handlers.onDone?.(parsed);
        else if (event === 'error') handlers.onError?.(parsed.message || 'Error');
      } catch {
        // Ignore malformed frame
      }
    }
  }
}

export async function subscribeOrderStream(
  orderId: string,
  onUpdate: (order: unknown) => void
): Promise<() => void> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : '';
  const es = new EventSource(`/api/orders/${orderId}/stream?token=${encodeURIComponent(token)}`);
  es.onmessage = (evt) => {
    try {
      const ord = JSON.parse(evt.data);
      onUpdate(ord);
      if (ord.status === 'DELIVERED' || ord.status === 'CANCELLED') {
        es.close();
      }
    } catch {
      // ignore
    }
  };
  es.onerror = () => {
    es.close();
  };
  return () => es.close();
}
