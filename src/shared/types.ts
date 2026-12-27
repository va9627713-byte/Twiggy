export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type VegType = "veg" | "egg" | "nonveg";

export type CityName =
  | "Bengaluru"
  | "Mumbai"
  | "Delhi"
  | "Hyderabad"
  | "Chennai"
  | "Pune";

export interface Restaurant {
  id: string;
  name: string;
  city: CityName | string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface SanitizedRestaurant extends Omit<Restaurant, "description"> {
  description: string;
  raw_description_flagged: boolean;
  injection_flags?: string[];
  distance_km: number;
  avg_prep_minutes: number;
  eta_minutes: number;
  min_dish_price: number;
  matching_dish_count: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DecoratedDish extends Dish {
  restaurant_name: string;
  eta_minutes: number;
  is_safe_for_user: boolean;
  blocked_reason: string | null;
  blocked_code: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  created_at: string;
  is_eval?: boolean;
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price: number;
  quantity: number;
  prep_minutes: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
}

export interface CartView {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  exceeds_high_value_threshold: boolean;
  exceeds_user_budget: boolean;
  user_budget: number;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  budget_warning: string | null;
  guardrail_summary: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  status: OrderStatus;
  confirmation_id: string;
  note?: string;
  timeline: OrderTimelineEvent[];
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  status: "ok" | "blocked" | "error";
  latency_ms: number;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  tool_calls?: ToolTraceEntry[];
  preview?: OrderPreview | null;
  error?: string;
}

export interface GroupOrderItem {
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
  added_by: string;
  veg_type: VegType;
  added_at: string;
}

export interface GroupOrder {
  code: string;
  host_user_id: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  items: GroupOrderItem[];
  total: number;
  created_at: string;
}

export interface UsualSuggestion {
  restaurant_id: string;
  restaurant_name: string;
  dish_id: string;
  dish_name: string;
  price: number;
  count: number;
  last_ordered_at: string;
}

export interface ContextualSuggestion {
  greeting: string;
  time_slot: string;
  weather_label: string;
  temp_c: number;
  prompt: string;
  reason: string;
}

export interface EvalIntentResult {
  id: number;
  city: string;
  diet: string;
  allergens: string[];
  text: string;
  passed: boolean;
  constraint_violations: string[];
  tool_calls: number;
  latency_ms: number;
  estimated_cost_usd: number;
  summary: string;
  mode: "guardrail_mcp" | "agent_llm";
}

export interface EvalRunSummary {
  mode: "guardrail_mcp" | "agent_llm";
  ran_at: string;
  total_intents: number;
  passed_count: number;
  task_success_rate: number;
  constraint_violation_count: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  total_estimated_cost_usd: number;
  results: EvalIntentResult[];
}
