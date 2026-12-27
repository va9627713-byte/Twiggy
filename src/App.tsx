import { useEffect, useState } from "react";
import { AuthProfileModal } from "./components/AuthProfileModal";
import { GenieChatView } from "./components/GenieChatView";
import { GroupOrderView } from "./components/GroupOrderView";
import { McpEvalsView } from "./components/McpEvalsView";
import { OrdersView } from "./components/OrdersView";
import { RestaurantsView } from "./components/RestaurantsView";
import { api, subscribeOrderStream } from "./lib/api";
import type {
  CartView,
  ChatMessage,
  ContextualSuggestion,
  Order,
  UserProfile,
  UsualSuggestion,
} from "./shared/types";

type ActiveTab = "chat" | "restaurants" | "orders" | "mcp";

function parseGroupHash(): string | null {
  if (typeof window === "undefined") return null;
  const match = window.location.hash.match(/^#group=([A-Za-z0-9_-]+)$/);
  return match ? match[1].toUpperCase() : null;
}

export default function App() {
  const [tab, setTab] = useState<ActiveTab>("chat");
  const [groupCode, setGroupCode] = useState<string | null>(() => parseGroupHash());

  // Auth token held strictly in React memory (never persisted in web storage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [usuals, setUsuals] = useState<UsualSuggestion[]>([]);
  const [suggestion, setSuggestion] = useState<ContextualSuggestion | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "error" } | null>(null);

  const notify = (msg: string, tone: "ok" | "error" = "ok") => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    const onHash = () => setGroupCode(parseGroupHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Hydrate authenticated user state (cart, orders, usuals, suggestion, chat history)
  const loadUserWorkspace = async (activeToken: string) => {
    try {
      const [profileRes, cartRes, ordersRes, chatRes] = await Promise.all([
        api.getProfile(activeToken),
        api.getCart(activeToken),
        api.getOrders(activeToken),
        api.getChatHistory(activeToken),
      ]);
      setUser(profileRes.user);
      setUsuals(profileRes.usuals);
      setSuggestion(profileRes.suggestion);
      setCart(cartRes);
      setOrders(ordersRes.orders);
      setMessages(chatRes.messages);
    } catch {
      // Token invalid or expired
      setToken(null);
      setUser(null);
    }
  };

  useEffect(() => {
    if (!token) return;
    const ctrl = new AbortController();
    void subscribeOrderStream(
      token,
      (updatedOrder) => {
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updatedOrder.id);
          return exists
            ? prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
            : [updatedOrder, ...prev];
        });
      },
      ctrl.signal
    );
    return () => ctrl.abort();
  }, [token]);

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    setToken(newToken);
    setUser(newUser);
    void loadUserWorkspace(newToken);
    notify(`Signed in as ${newUser.name} (${newUser.city}).`);
  };

  const handleProfileUpdated = (updated: UserProfile) => {
    setUser(updated);
    if (token) void loadUserWorkspace(token);
    notify("Safety profile updated.");
  };

  const handleLogout = () => {
    if (token) void api.logout(token).catch(() => {});
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setUsuals([]);
    setMessages([]);
    setSuggestion(null);
    notify("Signed out.");
  };

  const handleOrderPlaced = (order: Order) => {
    setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
    if (token) {
      void api.getProfile(token).then((p) => setUsuals(p.usuals)).catch(() => {});
    }
  };

  const handleOrderUpdated = (order: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
  };

  const openGroup = (code: string) => {
    window.location.hash = `group=${code}`;
    setGroupCode(code);
  };

  const exitGroup = () => {
    window.location.hash = "";
    setGroupCode(null);
  };

  const activeOrder =
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ?? orders[0] ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-[#111315]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 flex h-[61px] items-center justify-between gap-8 border-b border-[#E4E7EB] bg-white px-6">
        <button
          type="button"
          onClick={() => {
            exitGroup();
            setTab("chat");
          }}
          className="font-display text-lg font-bold tracking-tight text-[#111315] whitespace-nowrap shrink-0"
        >
          Twiggy Genie
        </button>

        <nav className="hidden items-center gap-6 text-sm font-medium text-[#555D66] md:flex">
          {(
            [
              { id: "chat", label: "Genie Chat" },
              { id: "restaurants", label: "Restaurants" },
              { id: "orders", label: "Orders" },
              { id: "mcp", label: "MCP & Evals" },
            ] as const
          ).map((item) => {
            const active = !groupCode && tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  exitGroup();
                  setTab(item.id);
                }}
                className={`relative py-4 transition-colors whitespace-nowrap shrink-0 ${
                  active ? "text-[#111315]" : "hover:text-[#111315]"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#D9480F]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="rounded-lg bg-[#D9480F] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#B43B0B] whitespace-nowrap shrink-0"
          >
            {user ? user.name.split(" ")[0] : "Sign In"}
          </button>
        </div>
      </header>

      {/* Mobile navigation strip */}
      {!groupCode && (
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-[#E4E7EB] bg-white px-4 py-1.5 md:hidden">
          {(
            [
              { id: "chat", label: "Chat" },
              { id: "restaurants", label: "Restaurants" },
              { id: "orders", label: "Orders" },
              { id: "mcp", label: "MCP" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === item.id ? "bg-[#111315] text-white" : "text-[#555D66]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}

      {/* Main Content */}
      <main className="flex flex-1 flex-col">
        {groupCode ? (
          <GroupOrderView
            code={groupCode}
            token={token}
            user={user}
            onExit={exitGroup}
            onImported={() => {
              if (token) void api.getCart(token).then(setCart).catch(() => {});
              exitGroup();
              setTab("chat");
            }}
            onNotify={notify}
          />
        ) : tab === "chat" ? (
          <GenieChatView
            token={token}
            user={user}
            cart={cart}
            activeOrder={activeOrder}
            usuals={usuals}
            suggestion={suggestion}
            messages={messages}
            onMessagesChange={setMessages}
            onCartChange={setCart}
            onOrderPlaced={handleOrderPlaced}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenGroup={openGroup}
            onNotify={notify}
          />
        ) : tab === "restaurants" ? (
          <RestaurantsView
            token={token}
            user={user}
            onCartChange={(c) => setCart(c)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenGroup={openGroup}
            onNotify={notify}
          />
        ) : tab === "orders" ? (
          <OrdersView
            token={token}
            user={user}
            orders={orders}
            onOrderUpdated={handleOrderUpdated}
            onRefresh={() => {
              if (token) {
                void api
                  .getOrders(token)
                  .then((res) => {
                    setOrders(res.orders);
                    setUsuals(res.usuals);
                  })
                  .catch(() => {});
              }
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onNotify={notify}
          />
        ) : (
          <McpEvalsView token={token} onNotify={notify} />
        )}
      </main>

      {/* Subtle inline toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 px-4">
          <div
            role="status"
            className={`rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
              toast.tone === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-[#111315] bg-[#111315] text-white"
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}

      <AuthProfileModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        token={token}
        onAuthenticated={handleAuthenticated}
        onProfileUpdated={handleProfileUpdated}
        onLogout={handleLogout}
      />
    </div>
  );
}
