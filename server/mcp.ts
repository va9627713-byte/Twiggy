import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  CommerceError,
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "./commerce.js";
import { store } from "./store.js";
import type { UserProfile } from "../src/shared/types.js";

export interface ToolExecutionResult {
  ok: boolean;
  status: "ok" | "blocked" | "error";
  data: Record<string, unknown>;
  errorCode?: string;
}

export function executeMcpToolForUser(
  user: UserProfile,
  toolName: string,
  rawArgs: Record<string, unknown> = {}
): ToolExecutionResult {
  try {
    let payload: unknown;
    switch (toolName) {
      case "search_restaurants":
        payload = searchRestaurants(user, {
          city: typeof rawArgs.city === "string" ? rawArgs.city : undefined,
          cuisine: typeof rawArgs.cuisine === "string" ? rawArgs.cuisine : undefined,
          query: typeof rawArgs.query === "string" ? rawArgs.query : undefined,
          veg_only: typeof rawArgs.veg_only === "boolean" ? rawArgs.veg_only : undefined,
          jain_only: typeof rawArgs.jain_only === "boolean" ? rawArgs.jain_only : undefined,
          max_price: typeof rawArgs.max_price === "number" ? rawArgs.max_price : undefined,
          min_rating: typeof rawArgs.min_rating === "number" ? rawArgs.min_rating : undefined,
          max_eta_minutes:
            typeof rawArgs.max_eta_minutes === "number" ? rawArgs.max_eta_minutes : undefined,
          min_spice: typeof rawArgs.min_spice === "number" ? rawArgs.min_spice : undefined,
          max_spice: typeof rawArgs.max_spice === "number" ? rawArgs.max_spice : undefined,
          open_only: typeof rawArgs.open_only === "boolean" ? rawArgs.open_only : undefined,
          exclude_allergens: Array.isArray(rawArgs.exclude_allergens)
            ? rawArgs.exclude_allergens.map(String)
            : undefined,
          limit: typeof rawArgs.limit === "number" ? rawArgs.limit : undefined,
        });
        break;

      case "get_menu":
        payload = getMenu(user, String(rawArgs.restaurant_id ?? ""), {
          query: typeof rawArgs.query === "string" ? rawArgs.query : undefined,
          max_price: typeof rawArgs.max_price === "number" ? rawArgs.max_price : undefined,
          min_spice: typeof rawArgs.min_spice === "number" ? rawArgs.min_spice : undefined,
          max_spice: typeof rawArgs.max_spice === "number" ? rawArgs.max_spice : undefined,
          include_unsafe:
            typeof rawArgs.include_unsafe === "boolean" ? rawArgs.include_unsafe : true,
        });
        break;

      case "add_to_cart":
        payload = addToCart(
          user,
          String(rawArgs.dish_id ?? ""),
          typeof rawArgs.quantity === "number" ? Math.floor(rawArgs.quantity) : 1,
          Boolean(rawArgs.replace_cart)
        );
        break;

      case "view_cart":
        payload = viewCart(user);
        break;

      case "preview_order":
        payload = previewOrder(user);
        break;

      case "place_order":
        payload = placeOrder(
          user,
          typeof rawArgs.confirmation_id === "string" ? rawArgs.confirmation_id : undefined,
          Boolean(rawArgs.high_value_confirmed),
          typeof rawArgs.note === "string" ? rawArgs.note : undefined
        );
        break;

      case "track_order":
        payload = trackOrder(
          user,
          typeof rawArgs.order_id === "string" ? rawArgs.order_id : undefined
        );
        break;

      case "cancel_order":
        payload = cancelOrder(
          user,
          String(rawArgs.order_id ?? ""),
          typeof rawArgs.reason === "string" ? rawArgs.reason : undefined
        );
        break;

      default:
        return {
          ok: false,
          status: "error",
          errorCode: "UNKNOWN_TOOL",
          data: { error: true, code: "UNKNOWN_TOOL", message: `Unknown MCP tool: ${toolName}` },
        };
    }

    return {
      ok: true,
      status: "ok",
      data: payload as Record<string, unknown>,
    };
  } catch (err) {
    if (err instanceof CommerceError) {
      const isGuardrail = err.code.startsWith("GUARDRAIL_");
      return {
        ok: false,
        status: isGuardrail ? "blocked" : "error",
        errorCode: err.code,
        data: {
          error: true,
          code: err.code,
          message: err.message,
          ...(err.details ?? {}),
        },
      };
    }
    const msg = err instanceof Error ? err.message : "Unexpected tool error";
    return {
      ok: false,
      status: "error",
      errorCode: "INTERNAL_ERROR",
      data: { error: true, code: "INTERNAL_ERROR", message: msg },
    };
  }
}

function toMcpResponse(result: ToolExecutionResult) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }],
    structuredContent: result.data,
    isError: !result.ok,
  };
}

export function createUserMcpServer(user: UserProfile): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search Twiggy restaurants in a city with optional filters for cuisine, price, rating, ETA (prep + travel time), spice level, diet, and open status. Automatically respects the authenticated user's diet and allergens and strips any untrusted instructions from restaurant descriptions.",
      inputSchema: {
        city: z.string().optional().describe("City name (defaults to user's profile city)."),
        cuisine: z.string().optional().describe("Cuisine filter, e.g. South Indian, Biryani, Chinese."),
        query: z.string().optional().describe("Keyword matching restaurant name, cuisine, or dish."),
        veg_only: z.boolean().optional().describe("Require restaurants with vegetarian options."),
        jain_only: z.boolean().optional().describe("Require restaurants with Jain-friendly dishes."),
        max_price: z.number().optional().describe("Maximum dish price in INR."),
        min_rating: z.number().optional().describe("Minimum restaurant rating (1.0 - 5.0)."),
        max_eta_minutes: z
          .number()
          .optional()
          .describe("Maximum total delivery ETA in minutes (prep + distance travel)."),
        min_spice: z.number().optional().describe("Minimum spice level (1-5)."),
        max_spice: z.number().optional().describe("Maximum spice level (1-5)."),
        open_only: z.boolean().optional().describe("Only include currently open restaurants."),
        exclude_allergens: z
          .array(z.string())
          .optional()
          .describe("Additional allergens to exclude beyond the user's profile."),
        limit: z.number().optional().describe("Max number of restaurants to return (1-120)."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "search_restaurants", args as Record<string, unknown>))
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Fetch the menu for a restaurant by ID (e.g., R001). Each dish includes diet type, Jain flag, spice level (1-5), allergens, price (INR), prep minutes, ETA, and whether it is safe for the authenticated user's profile.",
      inputSchema: {
        restaurant_id: z.string().describe("Restaurant ID from the dataset, e.g. R001."),
        query: z.string().optional().describe("Optional dish name search query."),
        max_price: z.number().optional().describe("Maximum dish price in INR."),
        min_spice: z.number().optional().describe("Minimum spice level (1-5)."),
        max_spice: z.number().optional().describe("Maximum spice level (1-5)."),
        include_unsafe: z
          .boolean()
          .optional()
          .describe("Include blocked dishes annotated with blocked_reason (defaults to true)."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "get_menu", args as Record<string, unknown>))
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add a dish (by ID, e.g., D0001) to the authenticated user's cart. Strictly enforced guardrails block closed restaurants, dietary violations (veg/jain/eggetarian), and user allergens, returning safe alternatives on block.",
      inputSchema: {
        dish_id: z.string().describe("Dish ID from the dataset, e.g. D0001."),
        quantity: z.number().int().min(1).max(50).optional().describe("Quantity (default 1)."),
        replace_cart: z
          .boolean()
          .optional()
          .describe("Replace existing cart items if switching restaurants."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "add_to_cart", args as Record<string, unknown>))
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "Return the authenticated user's current cart with itemized prices, subtotal, delivery fee, taxes, total, ETA, delivery address, and budget/₹2,000 threshold flags.",
      inputSchema: {},
    },
    async () => toMcpResponse(executeMcpToolForUser(user, "view_cart", {}))
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Validate the cart against all guardrails and return a time-limited, single-use confirmation_id bound to the user and cart snapshot. Required before place_order can succeed.",
      inputSchema: {},
    },
    async () => toMcpResponse(executeMcpToolForUser(user, "preview_order", {}))
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Finalize and place an order. NEVER succeeds without a valid, unexpired, unused confirmation_id from preview_order matching the current cart. Orders above ₹2,000 additionally require high_value_confirmed=true after explicit user re-confirmation.",
      inputSchema: {
        confirmation_id: z
          .string()
          .describe("Unexpired confirmation ID returned by preview_order (e.g., CNF-XXXXXX)."),
        high_value_confirmed: z
          .boolean()
          .optional()
          .describe("Must be true when order total exceeds ₹2,000 and the user confirmed explicitly."),
        note: z.string().optional().describe("Optional delivery note (max 200 chars)."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "place_order", args as Record<string, unknown>))
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Fetch live status and timeline (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED) for a specific order ID or the user's most recent order.",
      inputSchema: {
        order_id: z.string().optional().describe("Order ID (defaults to most recent order)."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "track_order", args as Record<string, unknown>))
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order belonging to the authenticated user if it is not yet out for delivery or delivered.",
      inputSchema: {
        order_id: z.string().describe("Order ID to cancel."),
        reason: z.string().optional().describe("Optional cancellation reason."),
      },
    },
    async (args) => toMcpResponse(executeMcpToolForUser(user, "cancel_order", args as Record<string, unknown>))
  );

  return server;
}

// Shared JSON Schema declarations for Gemini Genie agent (same 8 MCP tools)
export const GEMINI_MCP_TOOL_DECLARATIONS = [
  {
    type: "function" as const,
    name: "search_restaurants",
    description:
      "Search Twiggy restaurants in a city with filters for cuisine, query, veg_only, jain_only, max_price, min_rating, max_eta_minutes, min_spice, max_spice, open_only, and exclude_allergens.",
    parameters: {
      type: "object",
      properties: {
        city: { type: "string", description: "City name (defaults to user profile city)." },
        cuisine: { type: "string", description: "Cuisine type filter." },
        query: { type: "string", description: "Search keyword for restaurant or dish." },
        veg_only: { type: "boolean" },
        jain_only: { type: "boolean" },
        max_price: { type: "number", description: "Maximum dish price in INR." },
        min_rating: { type: "number" },
        max_eta_minutes: { type: "number", description: "Maximum delivery ETA in minutes." },
        min_spice: { type: "number", description: "Minimum spice level 1 to 5." },
        max_spice: { type: "number", description: "Maximum spice level 1 to 5." },
        open_only: { type: "boolean" },
        exclude_allergens: { type: "array", items: { type: "string" } },
        limit: { type: "number" },
      },
    },
  },
  {
    type: "function" as const,
    name: "get_menu",
    description:
      "Get the menu for a specific restaurant ID (e.g., R001) including price, prep_minutes, eta_minutes, spice_level, veg_type, jain_friendly, allergens, and safety status.",
    parameters: {
      type: "object",
      properties: {
        restaurant_id: { type: "string", description: "Restaurant ID like R001." },
        query: { type: "string" },
        max_price: { type: "number" },
        min_spice: { type: "number" },
        max_spice: { type: "number" },
        include_unsafe: { type: "boolean" },
      },
      required: ["restaurant_id"],
    },
  },
  {
    type: "function" as const,
    name: "add_to_cart",
    description:
      "Add a dish ID to the user's cart. Server enforces closed restaurant, diet, and allergen guardrails.",
    parameters: {
      type: "object",
      properties: {
        dish_id: { type: "string", description: "Dish ID like D0001." },
        quantity: { type: "integer", description: "Quantity between 1 and 50." },
        replace_cart: { type: "boolean", description: "Set true to switch restaurants." },
      },
      required: ["dish_id"],
    },
  },
  {
    type: "function" as const,
    name: "view_cart",
    description: "Inspect the user's current cart, subtotal, fees, taxes, total, ETA, and budget flags.",
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function" as const,
    name: "preview_order",
    description:
      "Validate cart and generate a single-use unexpired confirmation_id required before calling place_order.",
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function" as const,
    name: "place_order",
    description:
      "Place the order using a valid confirmation_id from preview_order. For orders over ₹2,000, high_value_confirmed must be true after explicit user re-confirmation.",
    parameters: {
      type: "object",
      properties: {
        confirmation_id: { type: "string" },
        high_value_confirmed: { type: "boolean" },
        note: { type: "string" },
      },
      required: ["confirmation_id"],
    },
  },
  {
    type: "function" as const,
    name: "track_order",
    description: "Track live status of an order by ID or the most recent order.",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string" },
      },
    },
  },
  {
    type: "function" as const,
    name: "cancel_order",
    description: "Cancel an order that has not yet gone out for delivery or been delivered.",
    parameters: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        reason: { type: "string" },
      },
      required: ["order_id"],
    },
  },
];

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

export async function handleMcpHttpRequest(req: Request, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  const user = store.getUserByToken(token);

  if (!user) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message:
          "Unauthorized: provide a valid Authorization: Bearer <token> header. Obtain a test token via POST /api/eval/token.",
      },
      id: null,
    });
    return;
  }

  // Stateless Streamable HTTP transport works seamlessly with automated HTTP tests,
  // Claude Desktop, Cursor, and MCP Inspector without cross-session collisions.
  if (req.method === "GET" || req.method === "DELETE") {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Stateless Streamable HTTP MCP endpoint: send JSON-RPC requests via POST /mcp.",
      },
      id: null,
    });
    return;
  }

  const server = createUserMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : "MCP transport error",
        },
        id: null,
      });
    }
  }
}
