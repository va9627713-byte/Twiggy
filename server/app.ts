import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { persistChatTurn, runGenieAgentTurn } from "./agent.js";
import {
  CommerceError,
  addGroupOrderItem,
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  createGroupOrder,
  getMenu,
  getUserUsuals,
  importGroupOrderIntoHostCart,
  orderEvents,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from "./commerce.js";
import { CITY_DIRECTORY, KNOWN_ALLERGENS, getContextualSuggestion } from "./config.js";
import { runEvalSuite } from "./evals.js";
import { extractBearerToken, handleMcpHttpRequest } from "./mcp.js";
import { store } from "./store.js";
import type { DietType, Order, UserProfile } from "../src/shared/types.js";

export const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));

interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = store.getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({
      error: "UNAUTHORIZED",
      message: "Sign in or provide a valid Authorization: Bearer <token> header.",
    });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      ...(err.details ?? {}),
    });
    return;
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({ error: "INTERNAL_ERROR", message });
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "twiggy-genie",
    restaurants: store.restaurants.length,
    dishes: store.dishes.length,
    intents: store.intents.length,
    mcp_endpoint: "/mcp",
  });
});

// Public metadata (cities, cuisines, allergens)
app.get("/api/meta", (_req, res) => {
  const cuisines = Array.from(new Set(store.restaurants.map((r) => r.cuisine))).sort();
  res.json({
    cities: Object.values(CITY_DIRECTORY).map((c) => c.name),
    cuisines,
    allergens: KNOWN_ALLERGENS,
    diets: ["veg", "jain", "eggetarian", "nonveg"],
    total_restaurants: store.restaurants.length,
    total_dishes: store.dishes.length,
  });
});

// REQUIRED GRADING CONTRACT: POST /api/eval/token
// Creates a fresh isolated user with the requested profile and returns { token, user }
app.post("/api/eval/token", (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const validDiets: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
    const diet = validDiets.includes(body.diet as DietType)
      ? (body.diet as DietType)
      : "veg";
    const allergens = Array.isArray(body.allergens)
      ? body.allergens.map(String)
      : [];
    const city = typeof body.city === "string" && body.city.trim() ? body.city : "Bengaluru";
    const budget =
      typeof body.budget === "number" && Number.isFinite(body.budget) && body.budget > 0
        ? Math.round(body.budget)
        : 500;
    const address = typeof body.address === "string" ? body.address : undefined;
    const name = typeof body.name === "string" ? body.name : undefined;

    const { user, token } = store.createEvalUser({
      diet,
      allergens,
      city,
      budget,
      address,
      name,
    });

    res.status(201).json({ token, user });
  } catch (err) {
    handleError(res, err);
  }
});

// Remote MCP server endpoint (Streamable HTTP) with per-user Bearer token auth
app.all("/mcp", (req, res) => {
  void handleMcpHttpRequest(req, res);
});

// M1 Auth routes
app.post("/api/auth/signup", (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    const name = String(body.name ?? "").trim() || "Twiggy Diner";

    if (!email.includes("@") || email.length < 5) {
      res.status(400).json({ error: "INVALID_EMAIL", message: "Please provide a valid email address." });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "WEAK_PASSWORD", message: "Password must be at least 6 characters." });
      return;
    }

    const validDiets: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
    const diet = validDiets.includes(body.diet as DietType) ? (body.diet as DietType) : "veg";
    const allergens = Array.isArray(body.allergens) ? body.allergens.map(String) : [];
    const city = typeof body.city === "string" ? body.city : "Bengaluru";
    const address = typeof body.address === "string" ? body.address : undefined;
    const budget = typeof body.budget === "number" ? body.budget : 500;

    const { user, token } = store.createUser({
      email,
      password,
      name,
      city,
      address,
      diet,
      allergens,
      budget,
    });
    res.status(201).json({ token, user: store.publicProfile(user) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not create account.";
    res.status(409).json({ error: "SIGNUP_FAILED", message: msg });
  }
});

app.post("/api/auth/login", (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = String(body.email ?? "");
  const password = String(body.password ?? "");
  const session = store.login(email, password);
  if (!session) {
    res.status(401).json({ error: "INVALID_CREDENTIALS", message: "Incorrect email or password." });
    return;
  }
  res.json(session);
});

app.post("/api/auth/logout", requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authToken) {
    store.revokeToken(req.authToken);
  }
  res.json({ ok: true });
});

app.get("/api/profile", requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.json({
    user,
    usuals: getUserUsuals(user),
    suggestion: getContextualSuggestion(user.city),
  });
});

app.put("/api/profile", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const user = req.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = store.updateUserProfile(user.id, {
      name: typeof body.name === "string" ? body.name : undefined,
      city: typeof body.city === "string" ? body.city : undefined,
      address: typeof body.address === "string" ? body.address : undefined,
      diet: typeof body.diet === "string" ? (body.diet as DietType) : undefined,
      allergens: Array.isArray(body.allergens) ? body.allergens.map(String) : undefined,
      budget: typeof body.budget === "number" ? body.budget : undefined,
    });
    res.json({
      user: updated,
      suggestion: getContextualSuggestion(updated.city),
    });
  } catch (err) {
    handleError(res, err);
  }
});

// M2 Commerce API (also works with public catalog browsing when unauthenticated using default Bengaluru viewer)
function getEffectiveViewer(req: Request): UserProfile {
  const token = extractBearerToken(req);
  const authed = store.getUserByToken(token);
  if (authed) return authed;
  return {
    id: "guest",
    email: "guest@twiggy.local",
    name: "Guest",
    city: "Bengaluru",
    address: CITY_DIRECTORY.Bengaluru.defaultAddress,
    lat: CITY_DIRECTORY.Bengaluru.lat,
    lng: CITY_DIRECTORY.Bengaluru.lng,
    diet: "nonveg",
    allergens: [],
    budget: 500,
    created_at: new Date().toISOString(),
  };
}

app.get("/api/restaurants", (req, res) => {
  try {
    const viewer = getEffectiveViewer(req);
    const result = searchRestaurants(viewer, {
      city: typeof req.query.city === "string" ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === "string" ? req.query.cuisine : undefined,
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      veg_only: req.query.veg_only === "true",
      jain_only: req.query.jain_only === "true",
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
      open_only: req.query.open_only === "true",
      limit: req.query.limit ? Number(req.query.limit) : 120,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.get("/api/restaurants/:id/menu", (req, res) => {
  try {
    const viewer = getEffectiveViewer(req);
    const result = getMenu(viewer, req.params.id, {
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
      include_unsafe: req.query.include_unsafe !== "false",
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

// Cart routes (per-user isolated)
app.get("/api/cart", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(viewCart(req.user!));
});

app.post("/api/cart/items", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const dishId = String(body.dish_id ?? "");
    const quantity = typeof body.quantity === "number" ? Math.floor(body.quantity) : 1;
    const replaceCart = Boolean(body.replace_cart);
    const result = addToCart(req.user!, dishId, quantity, replaceCart);
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

app.patch("/api/cart/items/:dishId", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const quantity = typeof body.quantity === "number" ? Math.floor(body.quantity) : 0;
    const cart = updateCartItemQuantity(req.user!, req.params.dishId, quantity);
    res.json(cart);
  } catch (err) {
    handleError(res, err);
  }
});

app.delete("/api/cart", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(clearCart(req.user!));
});

app.post("/api/cart/preview", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(previewOrder(req.user!));
  } catch (err) {
    handleError(res, err);
  }
});

// Order routes
app.post("/api/orders", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const confirmationId =
      typeof body.confirmation_id === "string" ? body.confirmation_id : undefined;
    const highValueConfirmed = Boolean(body.high_value_confirmed);
    const note = typeof body.note === "string" ? body.note : undefined;
    const order = placeOrder(req.user!, confirmationId, highValueConfirmed, note);
    res.status(201).json(order);
  } catch (err) {
    handleError(res, err);
  }
});

app.get("/api/orders", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    orders: store.getOrdersForUser(req.user!.id),
    usuals: getUserUsuals(req.user!),
  });
});

// G3: Live order tracking pushed via SSE (authenticated by Bearer header in fetch stream)
app.get("/api/orders/stream", requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const onOrderUpdate = (order: Order) => {
    if (order.user_id !== userId) return;
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  orderEvents.on("order_update", onOrderUpdate);
  const heartbeat = setInterval(() => {
    res.write(": keepalive\n\n");
  }, 20_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    orderEvents.off("order_update", onOrderUpdate);
  });
});

app.get("/api/orders/:id", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(trackOrder(req.user!, req.params.id));
  } catch (err) {
    handleError(res, err);
  }
});

app.post("/api/orders/:id/cancel", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const reason = typeof body.reason === "string" ? body.reason : undefined;
    res.json(cancelOrder(req.user!, req.params.id, reason));
  } catch (err) {
    handleError(res, err);
  }
});

app.post("/api/orders/:id/advance", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(advanceOrderStatus(req.params.id, req.user!.id));
  } catch (err) {
    handleError(res, err);
  }
});

// Bonus: Group orders with shareable link
app.post("/api/group-orders", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const restaurantId = String(body.restaurant_id ?? "");
    const group = createGroupOrder(req.user!, restaurantId);
    res.status(201).json(group);
  } catch (err) {
    handleError(res, err);
  }
});

app.get("/api/group-orders/:code", (req, res) => {
  const group = store.getGroupOrder(req.params.code);
  if (!group) {
    res.status(404).json({ error: "GROUP_NOT_FOUND", message: "Group order link not found." });
    return;
  }
  const dishes = store.dishesByRestaurant.get(group.restaurant_id) ?? [];
  res.json({ group, menu: dishes });
});

app.post("/api/group-orders/:code/items", (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const dishId = String(body.dish_id ?? "");
    const quantity = typeof body.quantity === "number" ? body.quantity : 1;
    const addedBy = String(body.added_by ?? "Friend");
    res.status(201).json(addGroupOrderItem(req.params.code, dishId, quantity, addedBy));
  } catch (err) {
    handleError(res, err);
  }
});

app.post("/api/group-orders/:code/import", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(importGroupOrderIntoHostCart(req.user!, req.params.code));
  } catch (err) {
    handleError(res, err);
  }
});

// M4 + G1: Genie Agent streaming SSE chat
app.get("/api/chat/history", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ messages: store.getChatHistory(req.user!.id) });
});

app.delete("/api/chat/history", requireAuth, (req: AuthenticatedRequest, res) => {
  store.setChatHistory(req.user!.id, []);
  res.json({ ok: true });
});

app.post("/api/chat", requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const message = String(body.message ?? "").trim();

  if (!message) {
    res.status(400).json({ error: "EMPTY_MESSAGE", message: "Please enter a message." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const history = store.getChatHistory(user.id);
    const result = await runGenieAgentTurn(user, message, history, {
      onEvent: (event, data) => sendEvent(event, data),
    });
    const updatedHistory = persistChatTurn(user, message, result);
    sendEvent("done", {
      reply: result.reply,
      tool_calls: result.tool_calls,
      preview: result.preview,
      placed_order: result.placed_order,
      cart: result.cart,
      latency_ms: result.latency_ms,
      messages: updatedHistory,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Genie encountered an error.";
    sendEvent("error", { message: msg });
  } finally {
    res.end();
  }
});

// M6 Evals endpoint
app.get("/api/eval/intents", (_req, res) => {
  res.json({ intents: store.intents });
});

app.post("/api/eval/run", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const mode = body.mode === "agent_llm" ? "agent_llm" : "guardrail_mcp";
    const count =
      typeof body.count === "number" && body.count > 0
        ? Math.min(40, Math.floor(body.count))
        : mode === "guardrail_mcp"
          ? 40
          : 25;
    const summary = await runEvalSuite({ mode, count });
    res.json(summary);
  } catch (err) {
    handleError(res, err);
  }
});
