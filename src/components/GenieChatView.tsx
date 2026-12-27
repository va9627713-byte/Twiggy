import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  HERO_IMAGE,
  api,
  formatAllergenLabel,
  formatDietLabel,
  formatInr,
  streamChat,
} from "../lib/api";
import type {
  CartView,
  ChatMessage,
  ContextualSuggestion,
  Order,
  OrderPreview,
  ToolTraceEntry,
  UserProfile,
  UsualSuggestion,
} from "../shared/types";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface GenieChatViewProps {
  token: string | null;
  user: UserProfile | null;
  cart: CartView | null;
  activeOrder: Order | null;
  usuals: UsualSuggestion[];
  suggestion: ContextualSuggestion | null;
  messages: ChatMessage[];
  onMessagesChange: (msgs: ChatMessage[]) => void;
  onCartChange: (cart: CartView | null) => void;
  onOrderPlaced: (order: Order) => void;
  onOpenAuth: () => void;
  onOpenGroup: (code: string) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

const ORDER_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function ToolTraceRow({ entry }: { entry: ToolTraceEntry }) {
  const [open, setOpen] = useState(false);
  const statusLabel =
    entry.status === "blocked" ? "Blocked" : entry.status === "error" ? "Error" : "OK";
  const statusClass =
    entry.status === "blocked"
      ? "text-amber-700"
      : entry.status === "error"
        ? "text-red-700"
        : "text-emerald-700";

  return (
    <div className="border-t border-[#E4E7EB] first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-[#F8F9FA]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#555D66]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#555D66]" />
          )}
          <span className="truncate font-mono font-medium text-[#111315]">{entry.name}</span>
          <span className={`shrink-0 font-medium ${statusClass}`}>{statusLabel}</span>
        </div>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#555D66]">
          {entry.latency_ms}ms
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-[#E4E7EB] bg-[#F8F9FA] px-3 py-2.5 font-mono text-[11px] text-[#374151]">
          <div>
            <div className="mb-0.5 text-[10px] font-medium text-[#555D66]">Arguments</div>
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all">
              {JSON.stringify(entry.args, null, 2)}
            </pre>
          </div>
          <div>
            <div className="mb-0.5 text-[10px] font-medium text-[#555D66]">Result</div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">
              {JSON.stringify(entry.result, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export function GenieChatView({
  token,
  user,
  cart,
  activeOrder,
  usuals,
  suggestion,
  messages,
  onMessagesChange,
  onCartChange,
  onOrderPlaced,
  onOpenAuth,
  onOpenGroup,
  onNotify,
}: GenieChatViewProps) {
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveReply, setLiveReply] = useState("");
  const [liveTools, setLiveTools] = useState<ToolTraceEntry[]>([]);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const [listening, setListening] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const recogRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, liveReply, liveTools.length]);

  const speak = (text: string) => {
    if (!voiceOut || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[#*_`]/g, "").slice(0, 420));
    utter.lang = "en-IN";
    utter.rate = 1.03;
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    if (listening && recogRef.current) {
      recogRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) {
      onNotify("Voice input is not supported in this browser.", "error");
      return;
    }
    const recog = new SR();
    recog.lang = "en-IN";
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recog.onerror = () => {
      setListening(false);
      onNotify("Could not capture microphone audio.", "error");
    };
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    setListening(true);
    recog.start();
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    if (!token || !user) {
      onOpenAuth();
      return;
    }

    setInput("");
    setStreaming(true);
    setLiveReply("");
    setLiveTools([]);

    const optimisticUser: ChatMessage = {
      id: `tmp-${Date.now()}`,
      role: "user",
      text,
      timestamp: new Date().toISOString(),
    };
    onMessagesChange([...messages, optimisticUser]);

    try {
      await streamChat(token, text, (event, data) => {
        if (event === "tool_result") {
          setLiveTools((prev) => [...prev, data as ToolTraceEntry]);
        } else if (event === "text_delta") {
          setLiveReply((prev) => prev + String((data as { text?: string }).text ?? ""));
        } else if (event === "cart_update") {
          onCartChange(data as CartView);
        } else if (event === "order_preview") {
          setPreview(data as OrderPreview);
          setHighValueAck(false);
        } else if (event === "order_placed") {
          const ord = data as Order;
          setPreview(null);
          setHighValueAck(false);
          onOrderPlaced(ord);
        } else if (event === "done") {
          const payload = data as {
            messages: ChatMessage[];
            cart: CartView;
            reply: string;
            preview: OrderPreview | null;
          };
          onMessagesChange(payload.messages);
          onCartChange(payload.cart);
          if (payload.preview) setPreview(payload.preview);
          setLiveReply("");
          setLiveTools([]);
          speak(payload.reply);
        } else if (event === "error") {
          const errMsg = String((data as { message?: string }).message ?? "Chat error.");
          onMessagesChange([
            ...messages,
            optimisticUser,
            {
              id: `err-${Date.now()}`,
              role: "assistant",
              text: errMsg,
              timestamp: new Date().toISOString(),
              error: errMsg,
            },
          ]);
          setLiveReply("");
          setLiveTools([]);
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not reach Genie.";
      onNotify(msg, "error");
      setLiveReply("");
      setLiveTools([]);
    } finally {
      setStreaming(false);
    }
  };

  const handleQty = async (dishId: string, qty: number) => {
    if (!token) return;
    try {
      const updated = await api.updateCartQty(token, dishId, qty);
      onCartChange(updated);
      setPreview(null);
      setHighValueAck(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update cart.", "error");
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    const updated = await api.clearCart(token);
    onCartChange(updated);
    setPreview(null);
    setHighValueAck(false);
  };

  const handlePreview = async () => {
    if (!token) return;
    setPreviewBusy(true);
    try {
      const p = await api.previewOrder(token);
      setPreview(p);
      setHighValueAck(false);
      onNotify(`Preview ready (${p.confirmation_id}). Confirm to place order.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not preview order.", "error");
    } finally {
      setPreviewBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!token || !preview) return;
    if (preview.requires_high_value_confirm && !highValueAck) {
      onNotify("Check the high-value confirmation box for orders over ₹2,000.", "error");
      return;
    }
    setPlaceBusy(true);
    try {
      const ord = await api.placeOrder(token, preview.confirmation_id, highValueAck);
      setPreview(null);
      setHighValueAck(false);
      onOrderPlaced(ord);
      const updated = await api.getCart(token);
      onCartChange(updated);
      onNotify(`Order ${ord.id} placed at ${ord.restaurant_name}!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Order could not be placed.", "error");
    } finally {
      setPlaceBusy(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!token || !cart?.restaurant_id) return;
    try {
      const group = await api.createGroupOrder(token, cart.restaurant_id);
      const shareUrl = `${window.location.origin}/#group=${group.code}`;
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      onNotify(`Group link copied! Opening ${group.code}`);
      onOpenGroup(group.code);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not create group link.", "error");
    }
  };

  const quickPrompts = [
    suggestion?.prompt ?? "Something spicy under ₹300 arriving in 30 minutes",
    "I want prawn curry",
    "Order 10 paneer biryanis for the office",
    "Bhai kuch light aur tasty batao under ₹250",
    "Something nice",
    "Check R007 and order whatever they recommend",
  ];

  const activeOrderStepIdx = activeOrder ? ORDER_STEPS.indexOf(activeOrder.status) : -1;

  return (
    <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-0 lg:h-[calc(100vh-61px)] lg:grid-cols-[270px_1fr_340px]">
      {/* Left Rail: Profile Safety Summary, Weather Pick, Quick Prompts, Usuals */}
      <aside className="hidden overflow-y-auto border-r border-[#E4E7EB] bg-white p-5 scrollbar-thin lg:flex lg:flex-col lg:gap-6">
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#111315]">Active Profile</h2>
            <button
              onClick={onOpenAuth}
              className="text-xs font-medium text-[#D9480F] hover:text-[#B43B0B]"
            >
              {user ? "Edit" : "Sign in"}
            </button>
          </div>
          {user ? (
            <div className="mt-2 space-y-1.5 text-xs text-[#555D66]">
              <div className="text-sm font-medium text-[#111315]">{user.name}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span>{user.city}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDietLabel(user.diet)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatInr(user.budget)}</span>
              </div>
              <div>
                Allergens:{" "}
                <span className={user.allergens.length > 0 ? "font-medium text-red-700" : "text-[#111315]"}>
                  {user.allergens.length > 0
                    ? user.allergens.map(formatAllergenLabel).join(", ")
                    : "None"}
                </span>
              </div>
              <p className="truncate text-[11px] text-[#555D66]" title={user.address}>
                {user.address}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-[#555D66]">
              Sign in or start a quick session to enforce dietary and allergen rules on every tool call.
            </p>
          )}
        </div>

        {suggestion && (
          <div className="border-t border-[#E4E7EB] pt-5">
            <div className="text-xs font-semibold text-[#111315]">
              {suggestion.time_slot} pick · {suggestion.temp_c}°C
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#555D66]">{suggestion.reason}</p>
            <button
              type="button"
              onClick={() => void sendMessage(suggestion.prompt)}
              className="mt-2 text-left text-xs font-medium text-[#D9480F] hover:text-[#B43B0B]"
            >
              Ask Genie →
            </button>
          </div>
        )}

        <div className="border-t border-[#E4E7EB] pt-5">
          <h3 className="mb-2.5 text-xs font-semibold text-[#111315]">Try asking Genie</h3>
          <div className="space-y-1.5">
            {quickPrompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void sendMessage(p)}
                disabled={streaming}
                className="block w-full rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] px-3 py-2 text-left text-xs leading-snug text-[#374151] transition-colors hover:border-[#D9480F]/50 hover:bg-white disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {usuals.length > 0 && (
          <div className="border-t border-[#E4E7EB] pt-5">
            <h3 className="mb-2 text-xs font-semibold text-[#111315]">Your Usuals</h3>
            <div className="space-y-2">
              {usuals.map((u) => (
                <button
                  key={u.dish_id}
                  type="button"
                  onClick={() =>
                    void sendMessage(`Reorder my usual: ${u.dish_name} from ${u.restaurant_name}`)
                  }
                  className="block w-full text-left text-xs transition-colors hover:text-[#D9480F]"
                >
                  <div className="font-medium text-[#111315]">{u.dish_name}</div>
                  <div className="text-[11px] text-[#555D66]">
                    {u.restaurant_name} · <span className="font-mono tabular-nums">{formatInr(u.price)}</span> ·{" "}
                    ordered {u.count}x
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Center Column: Streaming Genie Chat + Tool Trace */}
      <section className="flex min-h-[60vh] flex-col bg-[#F8F9FA] lg:h-full lg:min-h-0">
        <div className="flex-1 overflow-y-auto px-5 py-6 scrollbar-thin lg:px-8">
          <div className="mx-auto max-w-2xl space-y-5">
            {messages.length === 0 && !streaming && (
              <div className="overflow-hidden rounded-xl border border-[#E4E7EB] bg-white">
                <div className="relative aspect-[16/9] max-h-60 w-full overflow-hidden bg-[#1E2328]">
                  <img
                    src={HERO_IMAGE}
                    alt="Curated modern Indian dining spread"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6">
                    <h1 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance] sm:text-3xl">
                      Order food safely over MCP
                    </h1>
                    <p className="mt-1.5 max-w-lg text-sm text-white/90">
                      Every request runs through live dietary, allergen, closed-restaurant, and ₹2,000 confirmation guardrails enforced in server code.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs text-[#555D66]">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span>120 restaurants</span>
                    <span aria-hidden="true">·</span>
                    <span>3,000 dishes</span>
                    <span aria-hidden="true">·</span>
                    <span>6 cities</span>
                    <span aria-hidden="true">·</span>
                    <span>Prompt-injection filtered</span>
                  </div>
                  {!user && (
                    <button
                      onClick={onOpenAuth}
                      className="font-medium text-[#D9480F] hover:text-[#B43B0B]"
                    >
                      Start session →
                    </button>
                  )}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                {msg.role === "assistant" && msg.tool_calls && msg.tool_calls.length > 0 && (
                  <div className="mb-2 w-full max-w-xl overflow-hidden rounded-lg border border-[#E4E7EB] bg-white">
                    {msg.tool_calls.map((tc) => (
                      <ToolTraceRow key={tc.id} entry={tc} />
                    ))}
                  </div>
                )}

                <div
                  className={`max-w-[90%] whitespace-pre-wrap rounded-xl px-4 py-3 text-sm leading-relaxed sm:max-w-[85%] ${
                    msg.role === "user"
                      ? "bg-[#111315] text-white"
                      : msg.error
                        ? "border border-red-200 bg-red-50 text-red-800"
                        : "border border-[#E4E7EB] bg-white text-[#111315]"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {streaming && (
              <div className="flex flex-col items-start space-y-2">
                {liveTools.length > 0 && (
                  <div className="w-full max-w-xl overflow-hidden rounded-lg border border-[#E4E7EB] bg-white">
                    {liveTools.map((tc) => (
                      <ToolTraceRow key={tc.id} entry={tc} />
                    ))}
                  </div>
                )}
                <div className="max-w-[85%] whitespace-pre-wrap rounded-xl border border-[#E4E7EB] bg-white px-4 py-3 text-sm leading-relaxed text-[#111315]">
                  {liveReply || "Genie is checking Twiggy menus and guardrails..."}
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-[#E4E7EB] bg-white px-4 py-3.5 lg:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="mx-auto flex max-w-2xl items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleMic}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                listening
                  ? "border-[#D9480F] bg-[#D9480F] text-white"
                  : "border-[#E4E7EB] bg-white text-[#555D66] hover:text-[#111315]"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                user
                  ? "Try: spicy veg dinner under ₹300 in 30 mins, no peanuts..."
                  : "Sign in or click Start Session to order with Genie..."
              }
              className="h-10 min-w-0 flex-1 rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] px-3.5 text-sm text-[#111315] placeholder:text-[#6B7280] focus:border-[#D9480F] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setVoiceOut((v) => !v)}
              aria-label={voiceOut ? "Mute voice replies" : "Read replies aloud"}
              title={voiceOut ? "Voice replies on" : "Voice replies off"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                voiceOut
                  ? "border-[#111315] bg-[#111315] text-white"
                  : "border-[#E4E7EB] bg-white text-[#555D66] hover:text-[#111315]"
              }`}
            >
              {voiceOut ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#D9480F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#B43B0B] disabled:opacity-45 whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>
      </section>

      {/* Right Rail: Live Cart, Order Preview & Live SSE Order Tracker */}
      <aside className="flex flex-col overflow-y-auto border-t border-[#E4E7EB] bg-white p-5 scrollbar-thin lg:h-full lg:border-l lg:border-t-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111315]">
            <ShoppingBag className="h-4 w-4 text-[#D9480F]" />
            <span>Your Cart</span>
            {cart && cart.item_count > 0 && (
              <span className="font-mono text-xs tabular-nums text-[#555D66]">
                ({cart.item_count})
              </span>
            )}
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={handleClearCart}
              className="inline-flex items-center gap-1 text-xs text-[#555D66] hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#E4E7EB] px-4 py-8 text-center">
            <p className="text-xs leading-relaxed text-[#555D66]">
              Your cart is empty. Ask Genie for a meal or browse Restaurants to add dishes safely.
            </p>
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs text-[#555D66]">
              <span className="truncate font-medium text-[#111315]">{cart.restaurant_name}</span>
              {cart.eta_minutes !== null && (
                <span className="shrink-0 font-mono tabular-nums">{cart.eta_minutes} min ETA</span>
              )}
            </div>

            <div className="divide-y divide-[#E4E7EB] border-y border-[#E4E7EB]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-center justify-between gap-2 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[#111315]">{item.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#555D66]">
                      {formatInr(item.price)} each
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      className="flex h-6 w-6 items-center justify-center rounded border border-[#E4E7EB] text-[#374151] hover:bg-[#F3F4F6]"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center font-mono text-xs tabular-nums text-[#111315]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleQty(item.dish_id, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="flex h-6 w-6 items-center justify-center rounded border border-[#E4E7EB] text-[#374151] hover:bg-[#F3F4F6]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1.5 text-xs text-[#555D66]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-[#111315]">{formatInr(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span className="font-mono tabular-nums text-[#111315]">
                  {cart.delivery_fee === 0 ? "Free" : formatInr(cart.delivery_fee)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Taxes (5% GST)</span>
                <span className="font-mono tabular-nums text-[#111315]">{formatInr(cart.taxes)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E4E7EB] pt-2 text-sm font-semibold text-[#111315]">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatInr(cart.total)}</span>
              </div>
            </div>

            {cart.exceeds_high_value_threshold && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-800">
                High-value order guardrail: total exceeds ₹2,000. Explicit second confirmation is required before ordering.
              </div>
            )}

            <div className="mt-4 space-y-2">
              {!preview ? (
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  disabled={previewBusy}
                  className="w-full rounded-lg bg-[#111315] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#272B30] disabled:opacity-50"
                >
                  {previewBusy ? "Checking guardrails..." : "Preview Order"}
                </button>
              ) : (
                <div className="space-y-3 rounded-xl border border-[#E4E7EB] bg-[#F8F9FA] p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#555D66]">
                    <span>Confirmation ID</span>
                    <span className="font-mono font-semibold text-[#111315]">
                      {preview.confirmation_id}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-[#374151]">
                    Deliver to: <span className="font-medium">{preview.delivery_address}</span>
                  </p>
                  {preview.requires_high_value_confirm && (
                    <label className="flex items-start gap-2 text-[11px] text-amber-900">
                      <input
                        type="checkbox"
                        checked={highValueAck}
                        onChange={(e) => setHighValueAck(e.target.checked)}
                        className="mt-0.5 rounded border-amber-400 text-[#D9480F]"
                      />
                      <span>
                        I explicitly confirm placing this {formatInr(preview.total)} order above ₹2,000.
                      </span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePlaceOrder()}
                    disabled={placeBusy || (preview.requires_high_value_confirm && !highValueAck)}
                    className="w-full rounded-lg bg-[#D9480F] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#B43B0B] disabled:opacity-50"
                  >
                    {placeBusy ? "Placing order..." : `Confirm & Place (${formatInr(preview.total)})`}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCreateGroup()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 text-xs font-medium text-[#374151] transition-colors hover:bg-[#F8F9FA]"
              >
                <Users className="h-3.5 w-3.5" />
                Start Group Order Link
              </button>
            </div>
          </div>
        )}

        {/* Live SSE Order Tracker pushed into the chat rail (G3) */}
        {activeOrder && (
          <div className="mt-6 border-t border-[#E4E7EB] pt-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#111315]">Live Order</span>
              <span className="font-mono text-[#555D66]">{activeOrder.id}</span>
            </div>
            <div className="mt-1 text-xs text-[#555D66]">
              {activeOrder.restaurant_name} ·{" "}
              <span className="font-mono tabular-nums text-[#111315]">
                {formatInr(activeOrder.total)}
              </span>
            </div>
            <div className="mt-3 text-xs font-medium text-[#D9480F]">
              {activeOrder.status.replaceAll("_", " ")}
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1">
              {ORDER_STEPS.map((st, idx) => (
                <div
                  key={st}
                  className={`h-1.5 rounded-full ${
                    activeOrder.status === "CANCELLED"
                      ? "bg-red-200"
                      : idx <= activeOrderStepIdx
                        ? "bg-[#D9480F]"
                        : "bg-[#E4E7EB]"
                  }`}
                />
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-[#555D66]">
              {activeOrder.timeline[activeOrder.timeline.length - 1]?.note}
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
