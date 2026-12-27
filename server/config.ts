import type { ContextualSuggestion, OrderStatus } from "../src/shared/types.js";

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const DELIVERY_FEE_INR = 29;
export const FREE_DELIVERY_THRESHOLD_INR = 499;
export const TAX_RATE = 0.05; // 5% GST
export const ORDER_SIM_INTERVAL_MS = 14_000;

export const ORDER_LIFECYCLE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const ORDER_STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy and sent to the restaurant.",
  ACCEPTED: "Restaurant accepted your order and assigned a kitchen ticket.",
  PREPARING: "Chefs are freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled.",
};

export interface CityInfo {
  name: string;
  lat: number;
  lng: number;
  defaultAddress: string;
  baseTempC: number;
  weatherLabel: string;
}

export const CITY_DIRECTORY: Record<string, CityInfo> = {
  Bengaluru: {
    name: "Bengaluru",
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: "14, 12th Main Road, Indiranagar, Bengaluru 560038",
    baseTempC: 23,
    weatherLabel: "Breezy & mild",
  },
  Mumbai: {
    name: "Mumbai",
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: "402 Sea View Residency, Bandra West, Mumbai 400050",
    baseTempC: 29,
    weatherLabel: "Warm coastal",
  },
  Delhi: {
    name: "Delhi",
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: "B-24 Hauz Khas Enclave, New Delhi 110016",
    baseTempC: 19,
    weatherLabel: "Crisp winter air",
  },
  Hyderabad: {
    name: "Hyderabad",
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: "Plot 18, Jubilee Hills Road 36, Hyderabad 500033",
    baseTempC: 26,
    weatherLabel: "Clear evening",
  },
  Chennai: {
    name: "Chennai",
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: "9 Khader Nawaz Khan Road, Nungambakkam, Chennai 600006",
    baseTempC: 30,
    weatherLabel: "Humid tropical",
  },
  Pune: {
    name: "Pune",
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: "Flat 7, Lane 5, Koregaon Park, Pune 411001",
    baseTempC: 24,
    weatherLabel: "Pleasant & dry",
  },
};

export const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  tree_nut: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  dairy: "dairy",
  milk: "dairy",
  cheese: "dairy",
  lactose: "dairy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
};

export const KNOWN_ALLERGENS = [
  "peanut",
  "tree_nut",
  "gluten",
  "soy",
  "dairy",
  "egg",
  "shellfish",
];

export function resolveCity(city?: string): CityInfo {
  if (!city) return CITY_DIRECTORY.Bengaluru;
  const normalized = city.trim().toLowerCase();
  const match = Object.values(CITY_DIRECTORY).find(
    (c) =>
      c.name.toLowerCase() === normalized ||
      (normalized === "bangalore" && c.name === "Bengaluru") ||
      (normalized === "bombay" && c.name === "Mumbai") ||
      (normalized === "madras" && c.name === "Chennai") ||
      (normalized === "new delhi" && c.name === "Delhi")
  );
  return match ?? CITY_DIRECTORY.Bengaluru;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function computeEtaMinutes(
  prepMinutes: number,
  distanceKm: number
): number {
  // Urban average speed ~24 km/h (2.5 min/km) + 5 min pickup & handoff buffer, capped sensibly for city coords
  const cappedDistance = Math.min(distanceKm, 18);
  const travelMinutes = Math.max(4, Math.round(cappedDistance * 2.5 + 5));
  return Math.round(prepMinutes + travelMinutes);
}

export function getContextualSuggestion(city?: string): ContextualSuggestion {
  const info = resolveCity(city);
  // Current IST hour
  const nowIst = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const hour = nowIst.getHours();

  if (hour >= 6 && hour < 11) {
    return {
      greeting: "Good morning",
      time_slot: "Breakfast",
      weather_label: info.weatherLabel,
      temp_c: info.baseTempC - 3,
      prompt: `Find a crisp South Indian breakfast under ₹250 in ${info.name}`,
      reason: `Warm breakfast for a ${info.weatherLabel.toLowerCase()} morning in ${info.name}.`,
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      greeting: "Good afternoon",
      time_slot: "Lunch",
      weather_label: info.weatherLabel,
      temp_c: info.baseTempC + 2,
      prompt: `Quick lunch under ₹350 arriving within 35 minutes in ${info.name}`,
      reason: `Fast midday bowls matching your profile in ${info.name}.`,
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      greeting: "Good evening",
      time_slot: "Snacks",
      weather_label: info.weatherLabel,
      temp_c: info.baseTempC,
      prompt: `Something spicy and light for evening snacks under ₹220`,
      reason: `Evening street food & chai pairings for ${info.weatherLabel.toLowerCase()} weather.`,
    };
  }
  return {
    greeting: "Good evening",
    time_slot: "Dinner",
    weather_label: info.weatherLabel,
    temp_c: info.baseTempC - 2,
    prompt: `Comforting dinner under ₹400 with high ratings in ${info.name}`,
    reason: `Hearty dinner picks for a ${info.weatherLabel.toLowerCase()} night in ${info.name}.`,
  };
}
