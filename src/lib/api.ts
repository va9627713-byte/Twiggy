import type {
  CartView,
  ChatMessage,
  ContextualSuggestion,
  DietType,
  EvalRunSummary,
  GroupOrder,
  Order,
  OrderPreview,
  SanitizedRestaurant,
  DecoratedDish,
  UserProfile,
  UsualSuggestion,
} from "../shared/types";

export const HERO_IMAGE = "/src/assets/images/hero_indian_feast_1798306892035.jpg";

export function getCuisineImage(cuisine: string): string {
  const c = cuisine.toLowerCase();
  if (c.includes("south") || c.includes("healthy")) {
    return "/src/assets/images/cuisine_south_indian_1798306894188.jpg";
  }
  if (c.includes("biryani") || c.includes("seafood")) {
    return "/src/assets/images/cuisine_biryani_1798306894036.jpg";
  }
  if (c.includes("chinese") || c.includes("street")) {
    return "/src/assets/images/cuisine_asian_street_1798306893615.jpg";
  }
  return "/src/assets/images/cuisine_north_indian_1798306893308.jpg";
}

export class ApiError extends Error {
  code: string;
  status: number;
  data: Record<string, unknown>;

  constructor(code: string, message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  const res = await fetch(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      String(data.error ?? "REQUEST_FAILED"),
      String(data.message ?? `Request failed (${res.status})`),
      res.status,
      data
    );
  }
  return data as T;
}

export const api = {
  meta: () =>
    request<{
      cities: string[];
      cuisines: string[];
      allergens: string[];
      diets: DietType[];
      total_restaurants: number;
      total_dishes: number;
    }>("/api/meta"),

  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }) => request<{ token: string; user: UserProfile }>("/api/auth/signup", { method: "POST", body: payload }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
    }),

  createEvalToken: (profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
  }) =>
    request<{ token: string; user: UserProfile }>("/api/eval/token", {
      method: "POST",
      body: profile,
    }),

  logout: (token: string) => request<{ ok: boolean }>("/api/auth/logout", { method: "POST", token }),

  getProfile: (token: string) =>
    request<{ user: UserProfile; usuals: UsualSuggestion[]; suggestion: ContextualSuggestion }>(
      "/api/profile",
      { token }
    ),

  updateProfile: (
    token: string,
    patch: Partial<Pick<UserProfile, "name" | "city" | "address" | "diet" | "allergens" | "budget">>
  ) =>
    request<{ user: UserProfile; suggestion: ContextualSuggestion }>("/api/profile", {
      method: "PUT",
      token,
      body: patch,
    }),

  searchRestaurants: (
    params: Record<string, string | number | boolean | undefined>,
    token?: string | null
  ) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "" && v !== false) qs.set(k, String(v));
    }
    return request<{ city: string; total_matches: number; restaurants: SanitizedRestaurant[] }>(
      `/api/restaurants?${qs.toString()}`,
      { token }
    );
  },

  getMenu: (restaurantId: string, token?: string | null) =>
    request<{
      restaurant: SanitizedRestaurant;
      dishes: DecoratedDish[];
      safe_dish_count: number;
      blocked_dish_count: number;
      closed_warning: string | null;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, { token }),

  getCart: (token: string) => request<CartView>("/api/cart", { token }),

  addToCart: (token: string, dishId: string, quantity = 1, replaceCart = false) =>
    request<{ cart: CartView }>("/api/cart/items", {
      method: "POST",
      token,
      body: { dish_id: dishId, quantity, replace_cart: replaceCart },
    }),

  updateCartQty: (token: string, dishId: string, quantity: number) =>
    request<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "PATCH",
      token,
      body: { quantity },
    }),

  clearCart: (token: string) => request<CartView>("/api/cart", { method: "DELETE", token }),

  previewOrder: (token: string) =>
    request<OrderPreview>("/api/cart/preview", { method: "POST", token }),

  placeOrder: (token: string, confirmationId: string, highValueConfirmed = false, note?: string) =>
    request<Order>("/api/orders", {
      method: "POST",
      token,
      body: { confirmation_id: confirmationId, high_value_confirmed: highValueConfirmed, note },
    }),

  getOrders: (token: string) =>
    request<{ orders: Order[]; usuals: UsualSuggestion[] }>("/api/orders", { token }),

  cancelOrder: (token: string, orderId: string, reason?: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      token,
      body: { reason },
    }),

  advanceOrder: (token: string, orderId: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
      method: "POST",
      token,
    }),

  getChatHistory: (token: string) =>
    request<{ messages: ChatMessage[] }>("/api/chat/history", { token }),

  clearChatHistory: (token: string) =>
    request<{ ok: boolean }>("/api/chat/history", { method: "DELETE", token }),

  createGroupOrder: (token: string, restaurantId: string) =>
    request<GroupOrder>("/api/group-orders", {
      method: "POST",
      token,
      body: { restaurant_id: restaurantId },
    }),

  getGroupOrder: (code: string) =>
    request<{ group: GroupOrder; menu: DecoratedDish[] }>(
      `/api/group-orders/${encodeURIComponent(code)}`
    ),

  addGroupItem: (code: string, dishId: string, quantity: number, addedBy: string) =>
    request<GroupOrder>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: "POST",
      body: { dish_id: dishId, quantity, added_by: addedBy },
    }),

  importGroupOrder: (token: string, code: string) =>
    request<CartView>(`/api/group-orders/${encodeURIComponent(code)}/import`, {
      method: "POST",
      token,
    }),

  runEval: (mode: "guardrail_mcp" | "agent_llm", count: number) =>
    request<EvalRunSummary>("/api/eval/run", {
      method: "POST",
      body: { mode, count },
    }),

  callMcpRaw: async (token: string, method: string, params: Record<string, unknown> = {}) => {
    const rpcBody = {
      jsonrpc: "2.0",
      id: Date.now(),
      method,
      params,
    };
    const res = await fetch("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(rpcBody),
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text if SSE
    }
    return { status: res.status, request: rpcBody, response: parsed };
  },
};

export async function streamChat(
  token: string,
  message: string,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message }),
    signal,
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(String((data as Record<string, unknown>).message ?? "Chat stream failed"));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      let event = "message";
      let dataStr = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        onEvent(event, JSON.parse(dataStr));
      } catch {
        onEvent(event, dataStr);
      }
    }
  }
}

export async function subscribeOrderStream(
  token: string,
  onOrderUpdate: (order: Order) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch("/api/orders/stream", {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!res.ok || !res.body) return;

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      let event = "";
      let dataStr = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (event === "order_update" && dataStr) {
        try {
          onOrderUpdate(JSON.parse(dataStr) as Order);
        } catch {
          // ignore malformed event
        }
      }
    }
  }
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function formatDietLabel(diet: string): string {
  if (diet === "jain") return "Jain";
  if (diet === "veg") return "Vegetarian";
  if (diet === "eggetarian") return "Eggetarian";
  return "Non-Veg";
}

export function formatAllergenLabel(a: string): string {
  return a.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}
